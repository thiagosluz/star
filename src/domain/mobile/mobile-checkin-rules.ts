/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Regras puras dos endpoints Mobile v1 de Credenciamento (FASE 166)
 *
 *  Validação de entrada para leitura pontual (`ler`), sincronização em lote
 *  offline-first (`sync`, ordenada cronologicamente) e fechamento em massa de
 *  sessões (`fechar-sessoes`), sem depender de Next.js nem Prisma.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import type { MobileApiErrorCode } from '@/domain/mobile/mobile-api-rules';
import { can, isAssignmentActive, type Principal } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { asRecordOrNull } from '@/domain/shared/json-record';
import { isUuid } from '@/domain/validation/id-rules';

export const MOBILE_SYNC_MAX_BATCH = 200;

export type MobileScanMode = 'IN' | 'OUT' | 'TOGGLE';
export type MobileContextKind = 'EVENT' | 'ACTIVITY';

export interface MobileSingleScanPayload {
  eventId: string;
  code: string;
  contextKind: MobileContextKind;
  activityId: string | null;
  mode: MobileScanMode;
  readAt: Date | null;
  idempotencyKey: string | null;
}

export interface MobileOfflineScanItem {
  id: string;
  code: string;
  contextKind: MobileContextKind;
  activityId: string | null;
  mode: MobileScanMode;
  readAt: Date;
  idempotencyKey: string;
}

export interface MobileSyncBatchPayload {
  eventId: string;
  scans: MobileOfflineScanItem[];
}

export interface MobileCloseSessionsPayload {
  eventId: string;
  activityId: string | null;
}

export type ParseResult<T> = { ok: true; data: T } | { ok: false; message: string };

function parseScanMode(raw: unknown, defaultMode: MobileScanMode): MobileScanMode | null {
  if (raw === undefined || raw === null || raw === '') return defaultMode;
  if (raw === 'IN' || raw === 'OUT' || raw === 'TOGGLE') return raw;
  return null;
}

function parseContextKind(
  rawKind: unknown,
  rawActivityId: unknown,
): { ok: true; contextKind: MobileContextKind; activityId: string | null } | { ok: false; message: string } {
  if (rawKind !== 'EVENT' && rawKind !== 'ACTIVITY') {
    return { ok: false, message: 'Informe o contexto da leitura (EVENT ou ACTIVITY).' };
  }
  if (rawKind === 'EVENT') {
    return { ok: true, contextKind: 'EVENT', activityId: null };
  }
  const activityId = typeof rawActivityId === 'string' ? rawActivityId.trim() : '';
  if (!isUuid(activityId)) {
    return { ok: false, message: 'Leitura em atividade exige activityId UUID válido.' };
  }
  return { ok: true, contextKind: 'ACTIVITY', activityId };
}

function parseOptionalIsoDate(raw: unknown): { ok: true; date: Date | null } | { ok: false; message: string } {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, date: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: 'Data/hora da leitura inválida.' };
  }
  const parsed = new Date(raw.trim());
  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, message: 'Data/hora da leitura inválida (use formato ISO-8601).' };
  }
  return { ok: true, date: parsed };
}

/**
 * Valida o payload de leitura individual (`POST .../credenciamento/ler`).
 */
export function parseMobileSingleScanBody(body: unknown): ParseResult<MobileSingleScanPayload> {
  const record = asRecordOrNull(body);
  if (!record) {
    return { ok: false, message: 'Corpo JSON inválido.' };
  }

  const eventId = typeof record.eventId === 'string' ? record.eventId.trim() : '';
  if (!isUuid(eventId)) {
    return { ok: false, message: 'Informe um eventId UUID válido.' };
  }

  const code = typeof record.code === 'string' ? record.code.trim() : '';
  if (!code || code.length > 128) {
    return { ok: false, message: 'Informe o código do crachá (até 128 caracteres).' };
  }

  const context = parseContextKind(record.contextKind, record.activityId);
  if (!context.ok) return context;

  const mode = parseScanMode(record.mode, 'TOGGLE');
  if (!mode) {
    return { ok: false, message: 'Modo de leitura inválido (use IN, OUT ou TOGGLE).' };
  }

  const parsedDate = parseOptionalIsoDate(record.readAt);
  if (!parsedDate.ok) return parsedDate;

  const rawKey = typeof record.idempotencyKey === 'string' ? record.idempotencyKey.trim() : '';
  if (rawKey.length > 120) {
    return { ok: false, message: 'Chave de idempotência excede 120 caracteres.' };
  }

  return {
    ok: true,
    data: {
      eventId,
      code,
      contextKind: context.contextKind,
      activityId: context.activityId,
      mode,
      readAt: parsedDate.date,
      idempotencyKey: rawKey || null,
    },
  };
}

/**
 * Valida o lote offline (`POST .../credenciamento/sync`) e ordena as leituras
 * cronologicamente pelo instante `readAt` para preservar sessões entrada → saída.
 */
export function parseMobileSyncBatchBody(body: unknown): ParseResult<MobileSyncBatchPayload> {
  const record = asRecordOrNull(body);
  if (!record) {
    return { ok: false, message: 'Corpo JSON inválido.' };
  }

  const eventId = typeof record.eventId === 'string' ? record.eventId.trim() : '';
  if (!isUuid(eventId)) {
    return { ok: false, message: 'Informe um eventId UUID válido.' };
  }

  if (!Array.isArray(record.scans) || record.scans.length === 0) {
    return { ok: false, message: 'Informe ao menos uma leitura em scans.' };
  }

  if (record.scans.length > MOBILE_SYNC_MAX_BATCH) {
    return {
      ok: false,
      message: `O lote excede o limite máximo de ${MOBILE_SYNC_MAX_BATCH} leituras por envio.`,
    };
  }

  const items: MobileOfflineScanItem[] = [];
  for (let idx = 0; idx < record.scans.length; idx += 1) {
    const item = asRecordOrNull(record.scans[idx]);
    if (!item) {
      return { ok: false, message: `Item #${idx + 1} inválido em scans.` };
    }

    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id || id.length > 120) {
      return { ok: false, message: `Item #${idx + 1} sem identificador local válido.` };
    }

    const code = typeof item.code === 'string' ? item.code.trim() : '';
    if (!code || code.length > 128) {
      return { ok: false, message: `Item ${id} sem código de crachá válido.` };
    }

    const context = parseContextKind(item.contextKind, item.activityId);
    if (!context.ok) {
      return { ok: false, message: `Item ${id}: ${context.message}` };
    }

    const mode = parseScanMode(item.mode, 'IN');
    if (!mode) {
      return { ok: false, message: `Item ${id}: modo inválido (use IN, OUT ou TOGGLE).` };
    }

    const parsedDate = parseOptionalIsoDate(item.readAt);
    if (!parsedDate.ok || !parsedDate.date) {
      return { ok: false, message: `Item ${id}: readAt ISO-8601 obrigatório no sync offline.` };
    }

    const rawKey = typeof item.idempotencyKey === 'string' ? item.idempotencyKey.trim() : '';
    if (rawKey.length > 120) {
      return { ok: false, message: `Item ${id}: idempotencyKey excede 120 caracteres.` };
    }

    items.push({
      id,
      code,
      contextKind: context.contextKind,
      activityId: context.activityId,
      mode,
      readAt: parsedDate.date,
      idempotencyKey: rawKey || id,
    });
  }

  items.sort((a, b) => a.readAt.getTime() - b.readAt.getTime() || a.id.localeCompare(b.id));

  return {
    ok: true,
    data: {
      eventId,
      scans: items,
    },
  };
}

/**
 * Valida o payload de encerramento em lote (`POST .../credenciamento/fechar-sessoes`).
 */
export function parseMobileCloseSessionsBody(body: unknown): ParseResult<MobileCloseSessionsPayload> {
  const record = asRecordOrNull(body);
  if (!record) {
    return { ok: false, message: 'Corpo JSON inválido.' };
  }

  const eventId = typeof record.eventId === 'string' ? record.eventId.trim() : '';
  if (!isUuid(eventId)) {
    return { ok: false, message: 'Informe um eventId UUID válido.' };
  }

  const rawActivity = record.activityId;
  if (rawActivity === undefined || rawActivity === null || rawActivity === '') {
    return { ok: true, data: { eventId, activityId: null } };
  }

  const activityId = typeof rawActivity === 'string' ? rawActivity.trim() : '';
  if (!isUuid(activityId)) {
    return { ok: false, message: 'Identificador de atividade inválido.' };
  }

  return { ok: true, data: { eventId, activityId } };
}

/**
 * Traduz códigos de erro de credenciamento/frequência para status HTTP padronizados da API v1.
 */
export function mapCheckinServiceErrorToMobileCode(code: string): MobileApiErrorCode {
  switch (code) {
    case 'NOT_FOUND':
      return 'NOT_FOUND';
    case 'INVALID_INPUT':
      return 'INVALID_INPUT';
    case 'ALREADY_REVOKED':
    case 'CHECKIN_DISABLED':
    case 'WINDOW_NOT_OPEN':
    case 'WINDOW_CLOSED':
    case 'ACTIVITY_CANCELED':
    case 'NOT_CONFIRMED':
      return 'CONFLICT';
    default:
      return 'INTERNAL_ERROR';
  }
}

/**
 * Valida o termo de busca `?q=` para localização de participantes no credenciamento mobile.
 */
export function parseMobileCheckinSearchQuery(
  raw: string | null | undefined,
): ParseResult<string> {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (trimmed.length < 2) {
    return {
      ok: false,
      message: 'Informe ao menos 2 caracteres para buscar por nome, e-mail ou código.',
    };
  }
  if (trimmed.length > 100) {
    return {
      ok: false,
      message: 'O termo de busca deve ter no máximo 100 caracteres.',
    };
  }
  return { ok: true, data: trimmed };
}

export type AuthorizedCheckinEventsScope =
  | { allEvents: true }
  | { allEvents: false; eventIds: readonly string[] };

/**
 * Indica se um código de falha por item no `/sync` é transitório (`retryable: true`)
 * ou definitivo (`false`, movido para revisão manual no app).
 */
export function isRetryableSyncErrorCode(code: string | undefined): boolean {
  return code === 'INTERNAL' || code === 'INTERNAL_ERROR' || code === 'DATABASE_ERROR';
}

/**
 * Resolve quais eventos da instituição o operador tem permissão para credenciar
 * (`registration:checkin` no escopo `TENANT` libera todos; no escopo `EVENT`
 * restringe aos eventos explicitamente atribuídos e ativos).
 */
export function resolveAuthorizedCheckinEventsScope(
  principal: Principal,
  now: Date = new Date(),
): AuthorizedCheckinEventsScope {
  if (can(principal, PERMISSIONS.REGISTRATION_CHECKIN, { scope: 'TENANT' }, undefined, now)) {
    return { allEvents: true };
  }

  const allowedEventIds = new Set<string>();
  for (const assignment of principal.assignments) {
    if (
      assignment.scope === 'EVENT' &&
      assignment.eventId &&
      isAssignmentActive(assignment, now) &&
      can(
        principal,
        PERMISSIONS.REGISTRATION_CHECKIN,
        { scope: 'EVENT', eventId: assignment.eventId },
        undefined,
        now,
      )
    ) {
      allowedEventIds.add(assignment.eventId);
    }
  }

  return { allEvents: false, eventIds: [...allowedEventIds] };
}

export type OfflineBadgeState = 'ACTIVE' | 'REVOKED' | 'NONE';

export interface OfflineRosterItem {
  userId: string;
  name: string;
  maskedEmail: string;
  badgeCode: string | null;
  badgeState: OfflineBadgeState;
  registeredEvent: boolean;
  /**
   * Status da inscrição no evento (sem atividade). `null` quando não há inscrição.
   * O `/ler` online NÃO registra presença de quem não está `CONFIRMED`/`ATTENDED`;
   * o app usa este campo para avisar o operador também offline.
   */
  eventRegistrationStatus: OfflineRegistrationStatus | null;
  activityIds: string[];
  /** Subconjunto de `activityIds` cuja inscrição ainda não está confirmada. */
  unconfirmedActivityIds: string[];
}

export type OfflineRegistrationStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'WAITLISTED'
  | 'ATTENDED'
  | 'NO_SHOW';

/** Inscrição que o `/ler` online aceita para registrar presença. */
export function isConfirmedRegistrationStatus(status: string | null | undefined): boolean {
  return status === 'CONFIRMED' || status === 'ATTENDED';
}

const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;
const SEVENTY_TWO_HOURS_MS = 72 * 60 * 60 * 1000;

/**
 * Calcula o instante de expiração do snapshot offline no aparelho
 * (`eventEndsAt + 48h` quando ainda no futuro; caso contrário `now + 72h`).
 */
export function computeOfflineRosterExpiresAt(
  eventEndsAt: Date | null | undefined,
  now: Date = new Date(),
): Date {
  if (eventEndsAt) {
    const candidate = new Date(eventEndsAt.getTime() + FORTY_EIGHT_HOURS_MS);
    if (candidate.getTime() > now.getTime()) {
      return candidate;
    }
  }
  return new Date(now.getTime() + SEVENTY_TWO_HOURS_MS);
}

/**
 * Monta o item mínimo de snapshot offline (sem PII sensível como e-mail completo, CPF ou telefone).
 */
export function buildOfflineRosterSnapshotItem(input: {
  userId: string;
  name: string | null | undefined;
  maskedEmail: string;
  badgeCode: string | null | undefined;
  badgeStatus: 'ACTIVE' | 'REVOKED' | null | undefined;
  registeredEvent: boolean;
  eventRegistrationStatus?: OfflineRegistrationStatus | null;
  activityIds: string[];
  unconfirmedActivityIds?: string[];
}): OfflineRosterItem {
  const badgeState: OfflineBadgeState =
    input.badgeStatus === 'ACTIVE'
      ? 'ACTIVE'
      : input.badgeStatus === 'REVOKED'
        ? 'REVOKED'
        : 'NONE';

  return {
    userId: input.userId,
    name: input.name?.trim() || 'Participante',
    maskedEmail: input.maskedEmail,
    badgeCode: input.badgeCode ?? null,
    badgeState,
    registeredEvent: input.registeredEvent,
    eventRegistrationStatus: input.registeredEvent
      ? (input.eventRegistrationStatus ?? null)
      : null,
    activityIds: [...new Set(input.activityIds)],
    unconfirmedActivityIds: [...new Set(input.unconfirmedActivityIds ?? [])],
  };
}
