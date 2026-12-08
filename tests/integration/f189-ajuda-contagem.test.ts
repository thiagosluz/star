/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  INTEGRAÇÃO — "Isto ajudou?" só conta, e a role de runtime não alcança (FASE 189)
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { randomUUID } from 'node:crypto';

import { afterAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { listHelpFeedback, recordHelpFeedback, recordHelpReason } from '../../src/lib/platform/help-feedback-service';

const SLUG = `teste-f189-${randomUUID().slice(0, 8)}`;
const SEM_NAO = `teste-f189-sem-nao-${randomUUID().slice(0, 8)}`;

afterAll(async () => {
  await adminPrisma.helpFeedback.deleteMany({ where: { articleSlug: { in: [SLUG, SEM_NAO] } } });
});

describe('F189 · contagem do "Isto ajudou?"', () => {
  it('o primeiro voto cria a linha e os seguintes somam — sem perder voto simultâneo', async () => {
    expect(await recordHelpFeedback(SLUG, 'sim')).toBe(true);

    // Dez votos ao mesmo tempo: o incremento é do banco (ON CONFLICT DO UPDATE), não de
    // um "ler, somar, gravar" na aplicação, que perderia votos na corrida.
    await Promise.all([
      ...Array.from({ length: 6 }, () => recordHelpFeedback(SLUG, 'sim')),
      ...Array.from({ length: 4 }, () => recordHelpFeedback(SLUG, 'nao')),
    ]);

    const linha = (await listHelpFeedback()).find((row) => row.articleSlug === SLUG);
    expect(linha).toMatchObject({ helpful: 7, notHelpful: 4 });
  });

  it('a tabela guarda SÓ a contagem: nenhuma coluna identifica quem respondeu', async () => {
    const colunas = await adminPrisma.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'help_feedback' ORDER BY column_name`;
    expect(colunas.map((coluna) => coluna.column_name)).toEqual([
      'articleSlug',
      'helpful',
      'notHelpful',
      'reasonDidNotWork',
      'reasonMissingCase',
      'reasonNotFound',
      'updatedAt',
    ]);
  });

  it('o motivo do "Não" soma, mas nunca passa do número de "Não" — nem em corrida', async () => {
    // SLUG tem 4 "Não" (teste anterior). Seis motivos simultâneos: só 4 podem contar.
    const resultados = await Promise.all([
      recordHelpReason(SLUG, 'tela'),
      recordHelpReason(SLUG, 'caso'),
      recordHelpReason(SLUG, 'caso'),
      recordHelpReason(SLUG, 'diferente'),
      recordHelpReason(SLUG, 'tela'),
      recordHelpReason(SLUG, 'diferente'),
    ]);
    expect(resultados.filter(Boolean)).toHaveLength(4);

    const linha = (await listHelpFeedback()).find((row) => row.articleSlug === SLUG)!;
    expect(linha.reasonNotFound + linha.reasonMissingCase + linha.reasonDidNotWork).toBe(4);
    expect(linha.notHelpful).toBe(4);
  });

  it('motivo sem nenhum "Não" não conta (envio forjado), e o banco recusa forçar', async () => {
    expect(await recordHelpReason(SEM_NAO, 'caso')).toBe(false);
    expect(await recordHelpFeedback(SEM_NAO, 'sim')).toBe(true);
    expect(await recordHelpReason(SEM_NAO, 'caso')).toBe(false);
    expect((await listHelpFeedback()).find((row) => row.articleSlug === SEM_NAO)).toMatchObject({ reasonMissingCase: 0 });

    // O CHECK é a última linha: nem a conexão de plataforma grava motivo acima do "Não".
    await expect(
      adminPrisma.helpFeedback.update({ where: { articleSlug: SEM_NAO }, data: { reasonNotFound: 1 } }),
    ).rejects.toThrow(/help_feedback_reasons_check/);
  });

  it('a role de runtime não lê nem escreve a tabela (tabela de plataforma)', async () => {
    const tenant = await adminPrisma.tenant.findFirstOrThrow({ select: { id: true } });
    await expect(
      withTenant(tenant.id, (tx) => tx.$queryRawUnsafe('SELECT count(*) FROM help_feedback')),
    ).rejects.toThrow(/permission denied/i);
  });
});
