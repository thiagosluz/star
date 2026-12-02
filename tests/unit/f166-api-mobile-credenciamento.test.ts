/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  UNITÁRIO + CATRACA ESTRUTURAL — API Mobile v1 de Credenciamento (FASE 166)
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  MOBILE_SYNC_MAX_BATCH,
  mapCheckinServiceErrorToMobileCode,
  parseMobileCloseSessionsBody,
  parseMobileSingleScanBody,
  parseMobileSyncBatchBody,
} from '@/domain/mobile/mobile-checkin-rules';

const EVENT_UUID = '0195a3d4-7e12-7000-8000-000000000010';
const ACTIVITY_UUID = '0195a3d4-7e12-7000-8000-000000000020';

const CHECKIN_ROUTES = [
  'src/app/api/mobile/v1/t/[tenantSlug]/credenciamento/contexto/route.ts',
  'src/app/api/mobile/v1/t/[tenantSlug]/credenciamento/ler/route.ts',
  'src/app/api/mobile/v1/t/[tenantSlug]/credenciamento/sync/route.ts',
  'src/app/api/mobile/v1/t/[tenantSlug]/credenciamento/fechar-sessoes/route.ts',
] as const;

describe('FASE 166 — Regras puras de Credenciamento & Sync Mobile', () => {
  it('parseMobileSingleScanBody valida contexto EVENT vs ACTIVITY e datas ISO', () => {
    expect(parseMobileSingleScanBody(null).ok).toBe(false);
    expect(parseMobileSingleScanBody({ eventId: 'bad', code: 'ABC', contextKind: 'EVENT' }).ok).toBe(false);
    expect(
      parseMobileSingleScanBody({
        eventId: EVENT_UUID,
        code: 'KOV-1234',
        contextKind: 'ACTIVITY',
      }).ok,
    ).toBe(false);

    const parsed = parseMobileSingleScanBody({
      eventId: EVENT_UUID,
      code: '  KOV-9988  ',
      contextKind: 'ACTIVITY',
      activityId: ACTIVITY_UUID,
      mode: 'IN',
      readAt: '2026-12-02T14:00:00.000Z',
      idempotencyKey: 'offline-1',
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.code).toBe('KOV-9988');
      expect(parsed.data.mode).toBe('IN');
      expect(parsed.data.activityId).toBe(ACTIVITY_UUID);
      expect(parsed.data.readAt).toBeInstanceOf(Date);
    }
  });

  it('parseMobileSyncBatchBody ordena cronologicamente por readAt e aplica teto de lote', () => {
    const outFirst = parseMobileSyncBatchBody({
      eventId: EVENT_UUID,
      scans: [
        {
          id: 'scan-out',
          code: 'KOV-1111',
          contextKind: 'ACTIVITY',
          activityId: ACTIVITY_UUID,
          mode: 'OUT',
          readAt: '2026-12-02T14:30:00.000Z',
        },
        {
          id: 'scan-in',
          code: 'KOV-1111',
          contextKind: 'ACTIVITY',
          activityId: ACTIVITY_UUID,
          mode: 'IN',
          readAt: '2026-12-02T14:00:00.000Z',
        },
      ],
    });

    expect(outFirst.ok).toBe(true);
    if (outFirst.ok) {
      expect(outFirst.data.scans.map((s) => s.id)).toEqual(['scan-in', 'scan-out']);
      expect(outFirst.data.scans[0]?.idempotencyKey).toBe('scan-in');
    }

    const oversized = parseMobileSyncBatchBody({
      eventId: EVENT_UUID,
      scans: Array.from({ length: MOBILE_SYNC_MAX_BATCH + 1 }, (_, index) => ({
        id: `s-${index}`,
        code: 'KOV-1111',
        contextKind: 'EVENT',
        mode: 'IN',
        readAt: '2026-12-02T14:00:00.000Z',
      })),
    });
    expect(oversized.ok).toBe(false);
  });

  it('parseMobileCloseSessionsBody aceita portaria (null) ou atividade UUID e mapCheckinServiceErrorToMobileCode mapeia conflitos', () => {
    expect(parseMobileCloseSessionsBody({ eventId: EVENT_UUID })).toEqual({
      ok: true,
      data: { eventId: EVENT_UUID, activityId: null },
    });
    expect(parseMobileCloseSessionsBody({ eventId: EVENT_UUID, activityId: 'nao-uuid' }).ok).toBe(false);
    expect(parseMobileCloseSessionsBody({ eventId: EVENT_UUID, activityId: ACTIVITY_UUID })).toEqual({
      ok: true,
      data: { eventId: EVENT_UUID, activityId: ACTIVITY_UUID },
    });

    expect(mapCheckinServiceErrorToMobileCode('NOT_FOUND')).toBe('NOT_FOUND');
    expect(mapCheckinServiceErrorToMobileCode('INVALID_INPUT')).toBe('INVALID_INPUT');
    expect(mapCheckinServiceErrorToMobileCode('ALREADY_REVOKED')).toBe('CONFLICT');
    expect(mapCheckinServiceErrorToMobileCode('WINDOW_CLOSED')).toBe('CONFLICT');
    expect(mapCheckinServiceErrorToMobileCode('INTERNAL')).toBe('INTERNAL_ERROR');
  });
});

describe('FASE 166 — Catraca estrutural das 4 rotas REST de Credenciamento', () => {
  it.each(CHECKIN_ROUTES)(
    '%s usa force-dynamic e guardMobileTenantRoute com escopo TENANT + EVENT',
    (relativePath) => {
      const source = readFileSync(join(process.cwd(), relativePath), 'utf8');
      expect(source).toContain("export const dynamic = 'force-dynamic'");
      expect(source).toContain('guardMobileTenantRoute');
      expect(source).toContain('PERMISSIONS.REGISTRATION_CHECKIN');
      expect(source).toContain("allowedScopes: ['TENANT', 'EVENT']");
    },
  );
});
