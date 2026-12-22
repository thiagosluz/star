/**
 * FASE 198 — correções da auditoria: regras puras. As varreduras de código estão em `catracas-de-codigo`.
 */
import { describe, expect, it } from 'vitest';

import {
  backgroundUploadBodyVerdict,
  backgroundUploadNotice,
  MAX_BACKGROUND_UPLOAD_BODY_BYTES,
} from '../../src/domain/certificates/background-upload-rules';
import { MAX_BACKGROUND_BYTES } from '../../src/domain/certificates/certificate-layout-rules';
import { emailDeliveryLabel, isLoggedOnly } from '../../src/domain/communication/email-rules';
import { verificationOutcome } from '../../src/domain/platform/email-verification-rules';
import { safeDecodeURIComponent } from '../../src/domain/shared/safe-decode';
import { mediaKitPeriodIsStale } from '../../src/domain/sponsors/media-kit-rules';
import { accessDeniedMessage } from '../../src/domain/tenancy/entry-messages-rules';
import {
  inviteIssuedAtFrom,
  inviteMembershipDecision,
} from '../../src/domain/tenancy/invite-membership-rules';
import { inviteExpiryFrom } from '../../src/domain/tenancy/invite-token-rules';

describe('a arte do certificado tem limite próprio (ADR-712)', () => {
  it('o corpo é recusado pelo tamanho declarado, antes de ser lido', () => {
    expect(backgroundUploadBodyVerdict(null)).toBe('LENGTH_REQUIRED');
    expect(backgroundUploadBodyVerdict('abc')).toBe('LENGTH_REQUIRED');
    expect(backgroundUploadBodyVerdict(String(MAX_BACKGROUND_BYTES))).toBe('OK');
    expect(backgroundUploadBodyVerdict(String(MAX_BACKGROUND_UPLOAD_BODY_BYTES + 1))).toBe('TOO_LARGE');
  });

  it('o retorno sem JavaScript traduz o código', () => {
    expect(backgroundUploadNotice(undefined)).toBeNull();
    expect(backgroundUploadNotice('ok')?.ok).toBe(true);
    expect(backgroundUploadNotice('INVALID_BACKGROUND')?.message).toContain('RGB');
    expect(backgroundUploadNotice('PAYLOAD_TOO_LARGE')?.message).toContain('20 MB');
    expect(backgroundUploadNotice('<script>')?.message).toBe(
      'Não foi possível aplicar a arte. Escolha o arquivo e envie de novo.',
    );
  });
});

describe('o convite não desfaz suspensão nem remoção (ADR-711)', () => {
  const removido = new Date('2026-12-10T12:00:00Z');
  const antes = new Date('2026-12-01T12:00:00Z');
  const depois = new Date('2026-12-15T12:00:00Z');

  it('sem vínculo, cria; ativo, mantém', () => {
    expect(inviteMembershipDecision({ membership: null, inviteIssuedAt: null }).action).toBe('CREATE');
    expect(
      inviteMembershipDecision({
        membership: { kind: 'MEMBER', status: 'ACTIVE', deletedAt: null },
        inviteIssuedAt: antes,
      }).action,
    ).toBe('KEEP');
  });

  it('suspenso é sempre recusado, mesmo com convite novo', () => {
    expect(
      inviteMembershipDecision({
        membership: { kind: 'PARTICIPANT', status: 'SUSPENDED', deletedAt: null },
        inviteIssuedAt: depois,
      }).action,
    ).toBe('REFUSE');
  });

  it('removido só volta com convite emitido depois, e volta como participante', () => {
    const membership = { kind: 'MEMBER' as const, status: 'REMOVED', deletedAt: removido };
    expect(inviteMembershipDecision({ membership, inviteIssuedAt: antes }).action).toBe('REFUSE');
    expect(inviteMembershipDecision({ membership, inviteIssuedAt: null }).action).toBe('REFUSE');
    expect(inviteMembershipDecision({ membership, inviteIssuedAt: depois })).toEqual({
      action: 'ACTIVATE',
      kind: 'PARTICIPANT',
    });
  });

  it('a emissão sai da validade', () => {
    expect(inviteIssuedAtFrom(inviteExpiryFrom(antes))).toEqual(antes);
    expect(inviteIssuedAtFrom(null)).toBeNull();
  });
});

describe('a confirmação de e-mail afirma só o que sabe (ADR-710)', () => {
  it.each([
    [{ emailVerified: null }, 'UNKNOWN'],
    [{ emailVerified: null, confirmed: '1' }, 'CONFIRMED'],
    [{ emailVerified: null, confirmed: '1', error: 'TOKEN_EXPIRED' }, 'LINK_FAILED'],
    [{ emailVerified: false, confirmed: '1' }, 'PENDING'],
    [{ emailVerified: true }, 'CONFIRMED'],
    [{ emailVerified: true, error: 'INVALID_TOKEN' }, 'CONFIRMED'],
  ] as const)('%o → %s', (entrada, esperado) => {
    expect(verificationOutcome(entrada)).toBe(esperado);
  });
});

describe('textos que dizem o que aconteceu', () => {
  it('mensagem do modo de registro não é "Enviado"', () => {
    expect(emailDeliveryLabel('SENT', 'log')).toBe('Registrado, não enviado');
    expect(emailDeliveryLabel('SENT', 'resend')).toBe('Enviado');
    expect(isLoggedOnly('FAILED', 'log')).toBe(false);
  });

  it('a recusa só aparece com a marca exata', () => {
    expect(accessDeniedMessage('negado')?.title).toBe('Você não tem acesso a essa página');
    expect(accessDeniedMessage('outra')).toBeNull();
    expect(accessDeniedMessage(['negado', 'negado'])).toBeNull();
  });

  it('o período do kit avisa quando difere, e cala quando foi apagado', () => {
    expect(mediaKitPeriodIsStale('10 a 12 de outubro', '3 a 5 de novembro')).toBe(true);
    expect(mediaKitPeriodIsStale(' 3 a 5 de novembro ', '3 a 5 de novembro')).toBe(false);
    expect(mediaKitPeriodIsStale('', '3 a 5 de novembro')).toBe(false);
  });

  it('URL malformada não lança', () => {
    expect(safeDecodeURIComponent('%E0%A4%A')).toBeNull();
    expect(safeDecodeURIComponent('ABC%2D1')).toBe('ABC-1');
  });
});
