/** FASE 190 — prontidão de piloto (regras puras de domínio). */
import { describe, expect, it } from 'vitest';

import {
  ADMIN_CERTIFICATES_PAGE_SIZE,
  buildCertificateAdminHref,
  computeCertificatePagination,
  parseCertificateAdminPage,
} from '@/domain/certificates/certificate-admin-filter-rules';
import { renderEmail } from '@/domain/communication/email-templates';
import {
  IDENTITY_AUDIT_EVENT_LABELS,
  IDENTITY_AUDIT_EVENT_TONES,
  isIdentityAuditEvent,
} from '@/domain/identity/identity-audit-rules';
import {
  evaluateTwoFactorResetEligibility,
  validateTwoFactorResetInput,
} from '@/domain/identity/two-factor-recovery-rules';
import {
  isSameOriginRequest,
  resolveMetadataBase,
  safeTenantReturnPath,
} from '@/domain/shared/site-url-rules';

describe('F190 · regras puras de prontidão de piloto', () => {
  it('resolveMetadataBase aceita URL pública válida e cai seguro para localhost sem lançar', () => {
    expect(resolveMetadataBase('https://eventos.ufba.br/').toString()).toBe('https://eventos.ufba.br/');
    expect(resolveMetadataBase('  https://app.koveno.com.br  ').origin).toBe('https://app.koveno.com.br');
    expect(resolveMetadataBase('').toString()).toBe('http://localhost:3000/');
    expect(resolveMetadataBase('nao-e-url').toString()).toBe('http://localhost:3000/');
    expect(resolveMetadataBase('javascript:alert(1)').toString()).toBe('http://localhost:3000/');
  });

  it('safeTenantReturnPath e isSameOriginRequest bloqueiam open redirect e POST cross-site', () => {
    expect(
      safeTenantReturnPath('ufba', '/t/ufba/credenciamento?evento=1', '/t/ufba/credenciamento'),
    ).toBe('/t/ufba/credenciamento?evento=1');
    expect(safeTenantReturnPath('ufba', '//evil.test/x', '/t/ufba/credenciamento')).toBe(
      '/t/ufba/credenciamento',
    );
    expect(safeTenantReturnPath('ufba', '/t/outro/painel', '/t/ufba/credenciamento')).toBe(
      '/t/ufba/credenciamento',
    );
    expect(safeTenantReturnPath('ufba', 'https://evil.test', '/t/ufba/credenciamento')).toBe(
      '/t/ufba/credenciamento',
    );

    expect(
      isSameOriginRequest({ origin: 'https://koveno.com.br', host: 'koveno.com.br' }),
    ).toBe(true);
    expect(
      isSameOriginRequest({ origin: 'https://atacante.test', host: 'koveno.com.br' }),
    ).toBe(false);
    expect(
      isSameOriginRequest({ origin: null, host: 'koveno.com.br', secFetchSite: 'cross-site' }),
    ).toBe(false);
    expect(
      isSameOriginRequest({ origin: null, host: 'koveno.com.br', secFetchSite: 'same-origin' }),
    ).toBe(true);
  });

  it('valida entrada e elegibilidade de resgate de 2FA sem permitir auto-reset', () => {
    const badEmail = validateTwoFactorResetInput({ email: 'invalido', reason: 'Perdeu celular e códigos' });
    expect(badEmail.ok).toBe(false);

    const shortReason = validateTwoFactorResetInput({ email: 'ana@ufba.br', reason: 'curto' });
    expect(shortReason.ok).toBe(false);

    const okInput = validateTwoFactorResetInput({
      email: '  ANA@ufba.br ',
      reason: '  Titular confirmou identidade no balcão da pró-reitoria  ',
    });
    expect(okInput).toEqual({
      ok: true,
      email: 'ana@ufba.br',
      reason: 'Titular confirmou identidade no balcão da pró-reitoria',
    });

    expect(
      evaluateTwoFactorResetEligibility({
        targetUserId: 'u-1',
        actorUserId: 'u-1',
        twoFactorEnabled: true,
        hasTwoFactorRecord: true,
      }),
    ).toMatchObject({ ok: false, code: 'SELF_RESET_FORBIDDEN' });

    expect(
      evaluateTwoFactorResetEligibility({
        targetUserId: 'u-2',
        actorUserId: 'u-1',
        twoFactorEnabled: false,
        hasTwoFactorRecord: false,
      }),
    ).toMatchObject({ ok: false, code: 'NOT_ENABLED' });

    expect(
      evaluateTwoFactorResetEligibility({
        targetUserId: 'u-2',
        actorUserId: 'u-1',
        twoFactorEnabled: true,
        hasTwoFactorRecord: true,
      }),
    ).toEqual({ ok: true });

    expect(isIdentityAuditEvent('TWO_FACTOR_RESET_BY_SUPPORT')).toBe(true);
    expect(IDENTITY_AUDIT_EVENT_LABELS.TWO_FACTOR_RESET_BY_SUPPORT).toContain('suporte');
    expect(IDENTITY_AUDIT_EVENT_TONES.TWO_FACTOR_RESET_BY_SUPPORT).toBe('CRITICAL');
  });

  it('calcula paginação de certificados com clamp seguro e preserva filtros na URL', () => {
    expect(parseCertificateAdminPage(undefined)).toBe(1);
    expect(parseCertificateAdminPage('0')).toBe(1);
    expect(parseCertificateAdminPage('-3')).toBe(1);
    expect(parseCertificateAdminPage('abc')).toBe(1);
    expect(parseCertificateAdminPage('4')).toBe(4);

    const page2 = computeCertificatePagination({
      total: 120,
      page: 2,
      pageSize: ADMIN_CERTIFICATES_PAGE_SIZE,
    });
    expect(page2).toEqual({
      page: 2,
      pageSize: 50,
      total: 120,
      totalPages: 3,
      skip: 50,
      startItem: 51,
      endItem: 100,
      hasPrev: true,
      hasNext: true,
    });

    const clamped = computeCertificatePagination({ total: 5, page: 99, pageSize: 50 });
    expect(clamped.page).toBe(1);
    expect(clamped.startItem).toBe(1);
    expect(clamped.endItem).toBe(5);
    expect(clamped.hasNext).toBe(false);

    expect(
      buildCertificateAdminHref('/t/ufba/administracao/certificados', {
        situacao: 'FAILED',
        evento: 'ev-1',
        q: 'maria',
        pagina: 2,
      }),
    ).toBe('/t/ufba/administracao/certificados?situacao=FAILED&evento=ev-1&q=maria&pagina=2');

    expect(
      buildCertificateAdminHref('/t/ufba/administracao/certificados', {
        situacao: 'ALL',
        pagina: 1,
      }),
    ).toBe('/t/ufba/administracao/certificados');
  });

  it('renderiza aviso por e-mail de resgate de 2FA sem segredo algum', () => {
    const rendered = renderEmail(
      'TWO_FACTOR_RESET_BY_SUPPORT',
      {
        recipientName: 'Ana Souza',
        resetAtLabel: '08/12/2026 21:00',
        accountUrl: 'https://koveno.app/conta',
      },
      { brandName: 'Koveno' },
    );

    expect(rendered.subject).toContain('Segundo fator');
    expect(rendered.html).toContain('08/12/2026 21:00');
    expect(rendered.text).toContain('https://koveno.app/conta');
    expect(rendered.text).toContain('sessões abertas foram encerradas');
  });
});
