/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Gestão de participantes DENTRO de um evento
 *
 *  Regras puras (sem Prisma nem Next.js) para filtros, ordenação, frequência,
 *  detecção de possíveis duplicados, bloqueio de cancelamento e liberação
 *  excepcional auditada de certificado na visão operacional do evento.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import type { RegistrationFormField } from '@/domain/events/registration-form-spec-rules';

export const EVENT_PARTICIPANTS_PAGE_SIZE = 25;
export const EVENT_PARTICIPANTS_EXPORT_MAX_ROWS = 5_000;
export const MANUAL_CERT_REASON_MIN = 5;
export const MANUAL_CERT_REASON_MAX = 300;
export const ADMIN_CANCEL_REASON_MAX = 300;

export const EVENT_PARTICIPANT_STATUS_FILTERS = [
  'ALL',
  'CONFIRMED',
  'ATTENDED',
  'PENDING',
  'WAITLISTED',
  'CANCELED',
] as const;

export type EventParticipantStatusFilter = (typeof EVENT_PARTICIPANT_STATUS_FILTERS)[number];

export const EVENT_PARTICIPANT_STATUS_LABELS: Readonly<
  Record<EventParticipantStatusFilter, string>
> = {
  ALL: 'Todos',
  CONFIRMED: 'Confirmados',
  ATTENDED: 'Presentes',
  PENDING: 'Retidas',
  WAITLISTED: 'Fila de espera',
  CANCELED: 'Cancelados',
};

export const EVENT_PARTICIPANT_CERT_FILTERS = [
  'ALL',
  'ISSUED',
  'ELIGIBLE',
  'NOT_ELIGIBLE',
] as const;

export type EventParticipantCertFilter = (typeof EVENT_PARTICIPANT_CERT_FILTERS)[number];

export const EVENT_PARTICIPANT_CERT_FILTER_LABELS: Readonly<
  Record<EventParticipantCertFilter, string>
> = {
  ALL: 'Todos',
  ISSUED: 'Emitido',
  ELIGIBLE: 'Elegível',
  NOT_ELIGIBLE: 'Não elegível',
};

export const EVENT_PARTICIPANT_SORTS = [
  'NAME_ASC',
  'NAME_DESC',
  'REGISTERED_DESC',
  'REGISTERED_ASC',
  'FREQ_DESC',
  'FREQ_ASC',
] as const;

export type EventParticipantSort = (typeof EVENT_PARTICIPANT_SORTS)[number];

export const EVENT_PARTICIPANT_SORT_LABELS: Readonly<Record<EventParticipantSort, string>> = {
  NAME_ASC: 'Nome (A–Z)',
  NAME_DESC: 'Nome (Z–A)',
  REGISTERED_DESC: 'Inscrição mais recente',
  REGISTERED_ASC: 'Inscrição mais antiga',
  FREQ_DESC: 'Maior frequência',
  FREQ_ASC: 'Menor frequência',
};

export function parseEventParticipantStatus(value: string | undefined): EventParticipantStatusFilter {
  if (value && (EVENT_PARTICIPANT_STATUS_FILTERS as readonly string[]).includes(value)) {
    return value as EventParticipantStatusFilter;
  }
  return 'ALL';
}

export function parseEventParticipantCertFilter(value: string | undefined): EventParticipantCertFilter {
  if (value && (EVENT_PARTICIPANT_CERT_FILTERS as readonly string[]).includes(value)) {
    return value as EventParticipantCertFilter;
  }
  return 'ALL';
}

export function parseEventParticipantSort(value: string | undefined): EventParticipantSort {
  if (value && (EVENT_PARTICIPANT_SORTS as readonly string[]).includes(value)) {
    return value as EventParticipantSort;
  }
  return 'NAME_ASC';
}

export function parseEventParticipantPage(value: string | undefined): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

export type FrequencyTone = 'success' | 'warning' | 'neutral';

export interface ParticipantFrequencySummary {
  percent: number | null;
  tone: FrequencyTone;
  meetsMinimum: boolean;
}

/**
 * Calcula percentual de frequência frente à carga esperada.
 * `expectedMinutes <= 0` devolve `percent: null` (ADR-157: null != 0).
 */
export function computeParticipantFrequency(input: {
  attendedMinutes: number;
  expectedMinutes: number;
  minAttendancePercent: number;
}): ParticipantFrequencySummary {
  const attended = Math.max(0, Math.round(input.attendedMinutes));
  const expected = Math.max(0, Math.round(input.expectedMinutes));
  const threshold = Math.max(0, Math.min(100, Math.round(input.minAttendancePercent)));

  if (expected <= 0) {
    return {
      percent: null,
      tone: 'neutral',
      meetsMinimum: attended > 0,
    };
  }

  const percent = Math.min(100, Math.round((attended / expected) * 100));
  const meetsMinimum = percent >= threshold;

  return {
    percent,
    tone: meetsMinimum ? 'success' : percent > 0 ? 'warning' : 'neutral',
    meetsMinimum,
  };
}

export interface AdminCancelGuardResult {
  allowed: boolean;
  reason: string | null;
}

/**
 * Garante que uma inscrição não seja cancelada quando há frequência registrada
 * no evento (protege histórico de crachá/certificado e explica na UI).
 */
export function canAdminCancelEventRegistration(input: {
  status: string;
  attendanceCount: number;
}): AdminCancelGuardResult {
  if (input.status === 'CANCELED') {
    return { allowed: false, reason: 'Esta inscrição já está cancelada.' };
  }
  if (input.attendanceCount > 0) {
    return {
      allowed: false,
      reason: 'Não é possível cancelar: há frequência registrada neste evento.',
    };
  }
  return { allowed: true, reason: null };
}

export type ManualReasonValidation =
  | { ok: true; value: string }
  | { ok: false; message: string };

/** Valida a justificativa obrigatória para liberação excepcional manual de certificado. */
export function validateManualCertificateReason(raw: string | undefined | null): ManualReasonValidation {
  const trimmed = (raw ?? '').trim().replace(/\s+/g, ' ');
  if (trimmed.length < MANUAL_CERT_REASON_MIN) {
    return {
      ok: false,
      message: `Informe uma justificativa com pelo menos ${MANUAL_CERT_REASON_MIN} caracteres para registrar na auditoria.`,
    };
  }
  if (trimmed.length > MANUAL_CERT_REASON_MAX) {
    return {
      ok: false,
      message: `A justificativa deve ter no máximo ${MANUAL_CERT_REASON_MAX} caracteres.`,
    };
  }
  return { ok: true, value: trimmed };
}

/** Normaliza o nome civil para comparação tolerante a acentos, caixa e espaços extras. */
export function normalizePersonName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

const IDENTITY_DOC_KEY_PATTERN = /(cpf|documento|matricula|siape|rg|\bra\b)/i;

function normalizeDocValue(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const cleaned = String(raw).toLowerCase().replace(/[^a-z0-9]/g, '');
  return cleaned.length >= 5 ? cleaned : null;
}

export interface DuplicateCandidateInput {
  userId: string;
  name: string;
  status: string;
  formResponses?: Record<string, unknown> | null;
}

export interface DuplicateDetectionResult {
  duplicateUserIds: ReadonlySet<string>;
  reasonsByUserId: ReadonlyMap<string, string>;
  duplicateCount: number;
}

/**
 * Identifica contas distintas inscritas no mesmo evento que compartilham o
 * mesmo nome completo normalizado ou mesmo documento/matrícula no formulário.
 */
export function detectPotentialDuplicates(
  entries: readonly DuplicateCandidateInput[],
): DuplicateDetectionResult {
  const active = entries.filter((entry) => entry.status !== 'CANCELED');
  const byName = new Map<string, Set<string>>();
  const byDoc = new Map<string, Set<string>>();

  for (const entry of active) {
    const normalizedName = normalizePersonName(entry.name);
    if (normalizedName.split(' ').length >= 2) {
      const bucket = byName.get(normalizedName) ?? new Set<string>();
      bucket.add(entry.userId);
      byName.set(normalizedName, bucket);
    }

    if (entry.formResponses) {
      for (const [key, value] of Object.entries(entry.formResponses)) {
        if (!IDENTITY_DOC_KEY_PATTERN.test(key)) continue;
        const doc = normalizeDocValue(value);
        if (!doc) continue;
        const docKey = `${key.toLowerCase()}:${doc}`;
        const bucket = byDoc.get(docKey) ?? new Set<string>();
        bucket.add(entry.userId);
        byDoc.set(docKey, bucket);
      }
    }
  }

  const reasonsByUserId = new Map<string, string>();

  for (const userIds of byDoc.values()) {
    if (userIds.size > 1) {
      for (const uid of userIds) {
        reasonsByUserId.set(uid, 'Documento ou identificação repetida em outra inscrição');
      }
    }
  }

  for (const userIds of byName.values()) {
    if (userIds.size > 1) {
      for (const uid of userIds) {
        if (!reasonsByUserId.has(uid)) {
          reasonsByUserId.set(uid, 'Nome completo igual ao de outro participante neste evento');
        }
      }
    }
  }

  return {
    duplicateUserIds: new Set(reasonsByUserId.keys()),
    reasonsByUserId,
    duplicateCount: reasonsByUserId.size,
  };
}

export interface FormFilterFacet {
  key: string;
  label: string;
  options: readonly string[];
}

const MAX_FACET_OPTIONS = 60;

/**
 * Extrai facetas de filtro complementar a partir dos campos declarados no
 * formulário de inscrição do evento e das respostas efetivamente preenchidas.
 */
export function extractFormFilterFacets(
  fields: readonly RegistrationFormField[],
  responsesList: readonly Record<string, unknown>[],
): FormFilterFacet[] {
  const facets: FormFilterFacet[] = [];

  for (const field of fields) {
    if (field.type === 'LONG_TEXT') continue;

    const optionSet = new Set<string>();
    if (field.type === 'YES_NO') {
      optionSet.add('Sim');
      optionSet.add('Não');
    } else if (field.type === 'SINGLE_CHOICE' && field.options) {
      for (const opt of field.options) {
        const clean = opt.trim();
        if (clean) optionSet.add(clean);
      }
    }

    for (const responses of responsesList) {
      const formatted = formatFormResponseValue(responses[field.key]);
      if (!formatted) continue;
      optionSet.add(formatted);
      if (optionSet.size >= MAX_FACET_OPTIONS) break;
    }

    if (optionSet.size > 0) {
      facets.push({
        key: field.key,
        label: field.label,
        options: [...optionSet].sort((a, b) => a.localeCompare(b, 'pt-BR')),
      });
    }
  }

  return facets;
}

export function formatFormResponseValue(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'boolean') return raw ? 'Sim' : 'Não';
  if (typeof raw === 'number') return Number.isFinite(raw) ? String(raw) : null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

export function matchesFormFilters(
  formResponses: Record<string, unknown>,
  activeFormFilters: Readonly<Record<string, string>>,
): boolean {
  for (const [key, expected] of Object.entries(activeFormFilters)) {
    if (!expected) continue;
    const actual = formatFormResponseValue(formResponses[key]);
    if (actual !== expected) return false;
  }
  return true;
}

/** Nome previsível e sanitizado para o PDF da lista de participantes do evento. */
export function eventParticipantsPdfFileName(eventSlug: string): string {
  const base = eventSlug
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 60);

  return `participantes-${base.length > 0 ? base : 'evento'}.pdf`;
}

export type EventParticipantEnrollmentScope = 'EVENT' | 'ACTIVITY_ONLY';

const STATUS_PRIORITY: Readonly<Record<string, number>> = {
  ATTENDED: 5,
  CONFIRMED: 4,
  PENDING: 3,
  WAITLISTED: 2,
  CANCELED: 1,
};

/**
 * Resolve a situação efetiva de um participante a partir de uma ou mais
 * inscrições no mesmo escopo (presença vence confirmada, que vence pendente,
 * fila de espera e cancelada).
 */
export function resolveActivityOnlyParticipantStatus(statuses: readonly string[]): string {
  if (statuses.length === 0) return 'CANCELED';
  let best = statuses[0] ?? 'CANCELED';
  let bestRank = STATUS_PRIORITY[best] ?? 0;

  for (const status of statuses) {
    const rank = STATUS_PRIORITY[status] ?? 0;
    if (rank > bestRank) {
      best = status;
      bestRank = rank;
    }
  }
  return best;
}

export interface EventParticipantStatusSummary {
  confirmedCount: number;
  attendedCount: number;
  pendingCount: number;
  waitlistedCount: number;
  canceledCount: number;
  seatHoldingCount: number;
  activeCount: number;
  totalUsers: number;
}

/**
 * Consolida inscrições de evento e de atividades por pessoa única (`userId`),
 * garantindo que painel, cartão de área, funil e lista falem o mesmo número.
 */
export function summarizeEventParticipantStatuses(
  rows: readonly { userId: string; activityId: string | null; status: string }[],
): EventParticipantStatusSummary {
  const byUser = new Map<
    string,
    { eventStatuses: string[]; activityStatuses: string[] }
  >();

  for (const row of rows) {
    let bucket = byUser.get(row.userId);
    if (!bucket) {
      bucket = { eventStatuses: [], activityStatuses: [] };
      byUser.set(row.userId, bucket);
    }
    if (row.activityId === null) {
      bucket.eventStatuses.push(row.status);
    } else {
      bucket.activityStatuses.push(row.status);
    }
  }

  let confirmedCount = 0;
  let attendedCount = 0;
  let pendingCount = 0;
  let waitlistedCount = 0;
  let canceledCount = 0;

  for (const bucket of byUser.values()) {
    const effective =
      bucket.eventStatuses.length > 0
        ? resolveActivityOnlyParticipantStatus(bucket.eventStatuses)
        : resolveActivityOnlyParticipantStatus(bucket.activityStatuses);

    if (effective === 'ATTENDED') {
      confirmedCount += 1;
      attendedCount += 1;
    } else if (effective === 'CONFIRMED') {
      confirmedCount += 1;
    } else if (effective === 'PENDING') {
      pendingCount += 1;
    } else if (effective === 'WAITLISTED') {
      waitlistedCount += 1;
    } else if (effective === 'CANCELED') {
      canceledCount += 1;
    }
  }

  const seatHoldingCount = confirmedCount + pendingCount;
  const activeCount = seatHoldingCount + waitlistedCount;
  const totalUsers = activeCount + canceledCount;

  return {
    confirmedCount,
    attendedCount,
    pendingCount,
    waitlistedCount,
    canceledCount,
    seatHoldingCount,
    activeCount,
    totalUsers,
  };
}
