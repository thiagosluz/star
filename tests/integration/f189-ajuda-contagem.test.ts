/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  INTEGRAÇÃO — "Isto ajudou?" só conta, e a role de runtime não alcança (FASE 189)
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { randomUUID } from 'node:crypto';

import { afterAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { listHelpFeedback, recordHelpFeedback } from '../../src/lib/platform/help-feedback-service';

const SLUG = `teste-f189-${randomUUID().slice(0, 8)}`;

afterAll(async () => {
  await adminPrisma.helpFeedback.deleteMany({ where: { articleSlug: SLUG } });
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
    expect(colunas.map((coluna) => coluna.column_name)).toEqual(['articleSlug', 'helpful', 'notHelpful', 'updatedAt']);
  });

  it('a role de runtime não lê nem escreve a tabela (tabela de plataforma)', async () => {
    const tenant = await adminPrisma.tenant.findFirstOrThrow({ select: { id: true } });
    await expect(
      withTenant(tenant.id, (tx) => tx.$queryRawUnsafe('SELECT count(*) FROM help_feedback')),
    ).rejects.toThrow(/permission denied/i);
  });
});
