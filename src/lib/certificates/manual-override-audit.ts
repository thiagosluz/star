/**
 * Validação e auditoria da liberação excepcional manual de certificado (separada
 * para manter `certificate-service.ts` enxuto abaixo da catraca de linhas).
 */
import { validateManualCertificateReason } from '@/domain/events/event-participants-rules';
import { recordAudit } from '@/lib/admin/audit';
import type { TxClient } from '@/lib/db/tenant-client';

export interface ManualCertificateOverrideInput {
  actorId: string;
  reason: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export function resolveManualOverrideReason(
  override?: ManualCertificateOverrideInput,
): { ok: true; reason: string | null } | { ok: false; message: string } {
  if (!override) return { ok: true, reason: null };
  const check = validateManualCertificateReason(override.reason);
  return check.ok ? { ok: true, reason: check.value } : { ok: false, message: check.message };
}

export async function maybeRecordManualCertificateOverride(
  tx: TxClient,
  input: {
    used: boolean;
    override?: ManualCertificateOverrideInput;
    reason: string | null;
    tenantId: string;
    certificateId: string;
    eventId: string;
    userId: string;
    kind: string;
    ineligibleReason: string;
    workloadMinutes: number;
  },
): Promise<void> {
  if (!input.used || !input.override || !input.reason) return;
  await recordAudit(
    {
      tenantId: input.tenantId,
      userId: input.override.actorId,
      action: 'CREATE',
      entityType: 'Certificate',
      entityId: input.certificateId,
      ipAddress: input.override.ipAddress ?? null,
      userAgent: input.override.userAgent ?? null,
      changes: {
        manualCertificateOverride: {
          from: { eligible: false, reason: input.ineligibleReason },
          to: {
            released: true,
            reason: input.reason,
            eventId: input.eventId,
            userId: input.userId,
            kind: input.kind,
            workloadMinutes: input.workloadMinutes,
          },
        },
      },
    },
    tx,
  );
}
