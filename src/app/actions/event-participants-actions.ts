'use server';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Server Actions — Gestão operacional de participantes de UM evento
 *
 *  Ações autorizadas no escopo de instituição (`TENANT`) ou evento (`EVENT`):
 *    1. Cancelar inscrição (recusa se houver frequência registrada no evento);
 *    2. Emitir certificado do participante (elegível ou liberação excepcional auditada);
 *    3. Confirmar vagas pendentes selecionadas em lote.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { guardAction, type ActionGuardState, guardEventAction } from '@/lib/auth/guard-action';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { withTenant } from '@/lib/db/tenant-client';
import { recordAudit } from '@/lib/admin/audit';
import { pluralPt } from '@/domain/shared/text-rules';
import { readRequestMeta } from '@/lib/http/request-meta';
import { cancelRegistration } from '@/lib/events/registration-service';
import { confirmRegistration } from '@/lib/events/confirmation-service';
import { issueCertificate } from '@/lib/certificates/certificate-service';
import {
  ADMIN_CANCEL_REASON_MAX,
  canAdminCancelEventRegistration,
  validateManualCertificateReason,
} from '@/domain/events/event-participants-rules';

export interface EventParticipantActionState extends ActionGuardState {
  validationCode?: string;
  certificateId?: string;
  confirmedCount?: number;
  skippedCount?: number;
}

const cancelInputSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  eventId: z.string().uuid(),
  registrationId: z.string().uuid(),
  targetUserId: z.string().uuid(),
  reason: z.string().trim().max(ADMIN_CANCEL_REASON_MAX).optional(),
});

export async function cancelEventRegistrationAdminAction(input: {
  tenantSlug: string;
  eventId: string;
  registrationId: string;
  targetUserId: string;
  reason?: string;
}): Promise<EventParticipantActionState> {
  const parsed = cancelInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Dados inválidos para cancelar a inscrição.' };
  }

  const auth = await guardAction<EventParticipantActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.REGISTRATION_UPDATE_ANY,
    allowedScopes: ['TENANT', 'EVENT'],
    eventId: parsed.data.eventId,
  });
  if (!auth.ok) return auth.state;

  const guard = await withTenant(auth.tenantId, async (tx) => {
    const [reg, attendanceCount] = await Promise.all([
      tx.registration.findFirst({
        where: {
          id: parsed.data.registrationId,
          tenantId: auth.tenantId,
          eventId: parsed.data.eventId,
          userId: parsed.data.targetUserId,
          deletedAt: null,
        },
        select: { id: true, status: true },
      }),
      tx.attendance.count({
        where: {
          tenantId: auth.tenantId,
          eventId: parsed.data.eventId,
          userId: parsed.data.targetUserId,
        },
      }),
    ]);
    return { reg, attendanceCount };
  });

  if (!guard.reg) {
    return { ok: false, code: 'NOT_FOUND', message: 'Inscrição não encontrada neste evento.' };
  }

  const cancelCheck = canAdminCancelEventRegistration({
    status: guard.reg.status,
    attendanceCount: guard.attendanceCount,
  });
  if (!cancelCheck.allowed) {
    return {
      ok: false,
      code: guard.attendanceCount > 0 ? 'HAS_ATTENDANCE' : 'INVALID_TRANSITION',
      message: cancelCheck.reason ?? 'Não é possível cancelar esta inscrição.',
    };
  }

  const outcome = await cancelRegistration({
    tenantId: auth.tenantId,
    registrationId: parsed.data.registrationId,
    userId: parsed.data.targetUserId,
    reason: parsed.data.reason || 'Cancelada pela organização do evento',
  });

  if (!outcome.ok) {
    return { ok: false, code: outcome.code, message: outcome.message };
  }

  const { ipAddress, userAgent } = await readRequestMeta();
  await recordAudit({
    tenantId: auth.tenantId,
    userId: auth.userId,
    action: 'UPDATE',
    entityType: 'Registration',
    entityId: parsed.data.registrationId,
    ipAddress,
    userAgent,
    changes: {
      adminRegistrationCancel: {
        from: guard.reg.status,
        to: {
          status: 'CANCELED',
          eventId: parsed.data.eventId,
          targetUserId: parsed.data.targetUserId,
          reason: parsed.data.reason ?? null,
        },
      },
    },
  });

  revalidatePath(tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}`));
  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/participantes`),
  );

  return {
    ok: true,
    message: 'Inscrição cancelada com sucesso.',
  };
}

const issueCertInputSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  eventId: z.string().uuid(),
  targetUserId: z.string().uuid(),
  manualOverride: z.boolean(),
  reason: z.string().optional(),
});

export async function issueEventParticipantCertificateAction(input: {
  tenantSlug: string;
  eventId: string;
  targetUserId: string;
  manualOverride: boolean;
  reason?: string;
}): Promise<EventParticipantActionState> {
  const parsed = issueCertInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Dados inválidos para emitir certificado.' };
  }

  const auth = await guardAction<EventParticipantActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.CERTIFICATE_ISSUE,
    allowedScopes: ['TENANT', 'EVENT'],
    eventId: parsed.data.eventId,
  });
  if (!auth.ok) return auth.state;

  let validatedReason: string | undefined;
  if (parsed.data.manualOverride) {
    const check = validateManualCertificateReason(parsed.data.reason);
    if (!check.ok) {
      return { ok: false, code: 'INVALID_INPUT', message: check.message };
    }
    validatedReason = check.value;
  }

  const { ipAddress, userAgent } = await readRequestMeta();
  const result = await issueCertificate({
    tenantId: auth.tenantId,
    eventId: parsed.data.eventId,
    userId: parsed.data.targetUserId,
    kind: 'PARTICIPATION',
    actorId: auth.userId,
    manualOverride:
      parsed.data.manualOverride && validatedReason
        ? {
            actorId: auth.userId,
            reason: validatedReason,
            ipAddress,
            userAgent,
          }
        : undefined,
  });

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/participantes`),
  );
  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/certificados`),
  );

  return {
    ok: true,
    certificateId: result.certificateId,
    validationCode: result.validationCode,
    message: result.existing
      ? `Certificado já emitido (${result.validationCode}).`
      : parsed.data.manualOverride
        ? `Certificado liberado excepcionalmente (${result.validationCode}) e registrado na auditoria.`
        : `Certificado emitido (${result.validationCode}).`,
  };
}

const bulkConfirmInputSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  eventId: z.string().uuid(),
  registrationIds: z.array(z.string().uuid()).min(1).max(100),
});

export async function confirmEventRegistrationsBulkAction(input: {
  tenantSlug: string;
  eventId: string;
  registrationIds: string[];
}): Promise<EventParticipantActionState> {
  const parsed = bulkConfirmInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Selecione ao menos uma vaga pendente válida.' };
  }

  const auth = await guardEventAction<EventParticipantActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.REGISTRATION_UPDATE_ANY,
    eventId: parsed.data.eventId,
    refs: { registration: parsed.data.registrationIds },
  });
  if (!auth.ok) return auth.state;

  const { ipAddress, userAgent } = await readRequestMeta();
  let confirmedCount = 0;
  let skippedCount = 0;

  for (const registrationId of parsed.data.registrationIds) {
    const res = await confirmRegistration({
      tenantId: auth.tenantId,
      registrationId,
      actorId: auth.userId,
      ipAddress,
      userAgent,
    });
    if (res.ok) {
      confirmedCount += 1;
    } else {
      skippedCount += 1;
    }
  }

  revalidatePath(tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}`));
  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/confirmacoes`),
  );
  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/participantes`),
  );

  if (confirmedCount === 0) {
    return {
      ok: false,
      code: 'NONE_CONFIRMED',
      confirmedCount: 0,
      skippedCount,
      message: 'Nenhuma vaga pendente pôde ser confirmada nesta seleção.',
    };
  }

  const confirmedLabel = pluralPt(confirmedCount, 'vaga confirmada', 'vagas confirmadas');
  const skippedSuffix =
    skippedCount > 0 ? ` (${pluralPt(skippedCount, 'ignorada', 'ignoradas')})` : '';

  return {
    ok: true,
    confirmedCount,
    skippedCount,
    message: `${confirmedLabel}${skippedSuffix}.`,
  };
}
