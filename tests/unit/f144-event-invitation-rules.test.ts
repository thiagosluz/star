/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  UNITÁRIOS — FASE 144: Convite direto por evento (scope = 'EVENT' · ADR-543)
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { describe, expect, it } from 'vitest';

import {
  evaluateAcceptance,
  invitableEventRoles,
  invitationConsequence,
  isInvitableEventRole,
} from '@/domain/communication/invitation-rules';
import { renderEmail } from '@/domain/communication/email-templates';

describe('FASE 144 — Convite direto por evento (ADR-543)', () => {
  it('invitableEventRoles expõe apenas os 5 papéis de evento e rejeita papéis de instituição/plataforma', () => {
    expect(invitableEventRoles()).toEqual(['STAFF', 'ORGANIZER', 'CHAIR', 'REVIEWER', 'FINANCE']);
    expect(isInvitableEventRole('STAFF')).toBe(true);
    expect(isInvitableEventRole('REVIEWER')).toBe(true);
    expect(isInvitableEventRole('OWNER')).toBe(false);
    expect(isInvitableEventRole('ADMIN')).toBe(false);
    expect(isInvitableEventRole('SUPERADMIN')).toBe(false);
    expect(isInvitableEventRole('PARTICIPANT')).toBe(false);
  });

  it('evaluateAcceptance permite que membro ativo aceite convite de EVENTO, mas recusa convite de INSTITUIÇÃO', () => {
    const now = new Date('2026-11-29T18:00:00.000Z');
    const expiresAt = new Date('2026-12-06T18:00:00.000Z');

    const eventVerdict = evaluateAcceptance({
      invitation: {
        email: 'voluntaria@exemplo.br',
        eventId: '01950000-0000-7000-8000-000000000001',
        status: 'PENDING',
        expiresAt,
        acceptedAt: null,
        revokedAt: null,
      },
      now,
      userEmail: 'voluntaria@exemplo.br',
      alreadyMember: true,
    });
    expect(eventVerdict).toEqual({ ok: true });

    const tenantVerdict = evaluateAcceptance({
      invitation: {
        email: 'voluntaria@exemplo.br',
        eventId: null,
        status: 'PENDING',
        expiresAt,
        acceptedAt: null,
        revokedAt: null,
      },
      now,
      userEmail: 'voluntaria@exemplo.br',
      alreadyMember: true,
    });
    expect(tenantVerdict.ok).toBe(false);
    if (!tenantVerdict.ok) expect(tenantVerdict.code).toBe('ALREADY_MEMBER');
  });

  it('evaluateAcceptance continua recusando e-mail diferente e convite vencido no escopo de evento', () => {
    const now = new Date('2026-11-29T18:00:00.000Z');

    const wrongEmail = evaluateAcceptance({
      invitation: {
        email: 'alvo@exemplo.br',
        eventId: '01950000-0000-7000-8000-000000000001',
        status: 'PENDING',
        expiresAt: new Date('2026-12-06T18:00:00.000Z'),
        acceptedAt: null,
        revokedAt: null,
      },
      now,
      userEmail: 'outra@exemplo.br',
      alreadyMember: false,
    });
    expect(wrongEmail.ok).toBe(false);
    if (!wrongEmail.ok) expect(wrongEmail.code).toBe('WRONG_EMAIL');

    const expired = evaluateAcceptance({
      invitation: {
        email: 'alvo@exemplo.br',
        eventId: '01950000-0000-7000-8000-000000000001',
        status: 'PENDING',
        expiresAt: new Date('2026-11-28T18:00:00.000Z'),
        acceptedAt: null,
        revokedAt: null,
      },
      now,
      userEmail: 'alvo@exemplo.br',
      alreadyMember: false,
    });
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.code).toBe('EXPIRED');
  });

  it('invitationConsequence e renderEmail destacam a restrição ao evento específico', () => {
    const consequence = invitationConsequence('STAFF', 'Congresso 2026');
    expect(consequence).toContain('credenciamento');
    expect(consequence).toContain('acesso restrito ao evento “Congresso 2026”');

    const email = renderEmail(
      'MEMBER_INVITATION',
      {
        recipientName: null,
        tenantName: 'UFBA Demo',
        roleLabel: 'Equipe de operação',
        eventTitle: 'Congresso 2026',
        inviterName: 'Maria',
        message: 'Obrigada por ajudar no credenciamento!',
        inviteUrl: 'https://koveno.test/t/ufba/convite?codigo=abc',
        expiresInDays: 7,
        isReminder: false,
      },
      { brandName: 'UFBA Demo' },
    );

    expect(email.subject).toContain('Congresso 2026');
    expect(email.html).toContain('Congresso 2026');
    expect(email.html).toContain('restrito a este evento');
    expect(email.text).toContain('Congresso 2026');
    expect(email.text).toContain('acesso restrito a este evento');
  });
});
