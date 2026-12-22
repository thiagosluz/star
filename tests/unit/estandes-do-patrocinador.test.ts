/**
 * A aba Estandes reorganizada: o passo de cada patrocinador (regra pura), o resumo
 * do topo, e o "Dar acesso" que decide sozinho entre vincular e convidar.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sponsorStandStatus, sponsorStandSummary } from '@/domain/events/sponsor-experience-rules';

const vincular = vi.fn();
const convidar = vi.fn();

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/guard-action', () => {
  /** A mesma resposta nas duas portas: a do evento só acrescenta o alvo (F199). */
  const mesmaGuarda = async () => ({ ok: true, tenantId: 't1', userId: 'u1' });

  return {
    guardAction: mesmaGuarda,
    guardEventAction: mesmaGuarda,
  };
});
vi.mock('@/lib/sponsors/sponsor-portal-service', () => ({
  linkSponsorUserByEmail: (input: unknown) => vincular(input),
  inviteSponsorUser: (input: unknown) => convidar(input),
  acceptSponsorInvite: vi.fn(),
  deleteSponsorQrCode: vi.fn(),
  removeSponsorUser: vi.fn(),
  revokeSponsorConsent: vi.fn(),
  scanSponsorQr: vi.fn(),
  setSponsorQrCodeActive: vi.fn(),
}));

const { grantSponsorAccessAction } = await import('@/app/actions/sponsor-portal-actions');

function formulario(email: string): FormData {
  const data = new FormData();
  data.set('tenantSlug', 'ufba');
  data.set('eventId', '7b0f5c1e-1d1a-4a8e-9a55-2f1d2c3b4a5e');
  data.set('sponsorId', '0d6b6f0e-8a7c-4b1d-9e2f-3c4d5e6f7a8b');
  data.set('email', email);
  return data;
}

describe('o passo de cada patrocinador', () => {
  const base = { activeQrCount: 0, activeAccessCount: 0, pendingInviteCount: 0, contactCount: 0 };

  it('sem QR ativo, o próximo passo é criar o QR — mesmo que já haja acesso', () => {
    expect(sponsorStandStatus({ ...base, activeAccessCount: 1 }).next).toBe('CREATE_QR');
  });

  it('com QR e sem acesso, é dar acesso; com convite pendente, é esperar o aceite', () => {
    expect(sponsorStandStatus({ ...base, activeQrCount: 1 }).next).toBe('GRANT_ACCESS');
    const pendente = sponsorStandStatus({ ...base, activeQrCount: 1, pendingInviteCount: 1 });
    expect(pendente.next).toBe('AWAIT_INVITE');
    expect(pendente.ready).toBe(false);
  });

  it('QR e acesso ativos é PRONTO, com ou sem contato — contato depende de quem visita', () => {
    const semContato = sponsorStandStatus({ ...base, activeQrCount: 1, activeAccessCount: 1 });
    expect(semContato).toMatchObject({ ready: true, next: 'AWAIT_VISITS', contactsDone: false });
    expect(sponsorStandStatus({ ...base, activeQrCount: 1, activeAccessCount: 1, contactCount: 3 }).next).toBe(
      'READY',
    );
  });

  it('o resumo conta prontos e diz o que falta nos outros', () => {
    const pronto = sponsorStandStatus({ ...base, activeQrCount: 1, activeAccessCount: 1 });
    const semQr = sponsorStandStatus(base);
    const semAcesso = sponsorStandStatus({ ...base, activeQrCount: 1 });
    expect(sponsorStandSummary([pronto, semQr, semQr, semAcesso])).toBe(
      '4 patrocinadores · 1 pronto · 2 sem QR · 1 sem acesso',
    );
    expect(sponsorStandSummary([pronto, pronto])).toBe('2 patrocinadores · todos prontos');
    expect(sponsorStandSummary([semQr])).toBe('1 patrocinador · 0 prontos · 1 sem QR');
  });
});

describe('Dar acesso: um campo, e o sistema escolhe o caminho', () => {
  beforeEach(() => {
    vincular.mockReset();
    convidar.mockReset();
  });

  it('quem já tem conta é vinculado na hora, sem convite', async () => {
    vincular.mockResolvedValue({ ok: true, name: 'Ana' });
    const resposta = await grantSponsorAccessAction(null, formulario('ana@exemplo.test'));
    expect(resposta).toMatchObject({ ok: true, message: 'Ana agora tem acesso a este patrocinador.' });
    expect(convidar).not.toHaveBeenCalled();
  });

  it('quem não tem conta recebe convite, e a resposta diz por quê', async () => {
    vincular.mockResolvedValue({ ok: false, code: 'NO_ACCOUNT', message: 'sem conta' });
    convidar.mockResolvedValue({ ok: true, token: 'tok', expiresAt: new Date(), email: 'novo@exemplo.test' });
    const resposta = await grantSponsorAccessAction(null, formulario('novo@exemplo.test'));
    expect(resposta.ok).toBe(true);
    expect(resposta.message).toMatch(/^Essa pessoa ainda não tem conta na instituição, então geramos um convite\. Convite gerado/);
    expect(convidar).toHaveBeenCalledTimes(1);
  });

  it('outra recusa do vínculo NÃO vira convite', async () => {
    vincular.mockResolvedValue({ ok: false, code: 'NOT_FOUND', message: 'Patrocinador não encontrado.' });
    const resposta = await grantSponsorAccessAction(null, formulario('ana@exemplo.test'));
    expect(resposta).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(convidar).not.toHaveBeenCalled();
  });
});
