/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Contrato da API Mobile v1 (Flutter) (FASE 164 · ADR-574)
 *
 *  Regras puras sem dependência de Next.js ou Prisma:
 *   • envelope JSON versionado (`{ ok, version, data | error }`);
 *   • mapeamento determinístico de códigos de erro para status HTTP;
 *   • extração segura de `Authorization: Bearer <token>`;
 *   • cálculo de capacidades por papel (Participante vs Credenciamento/Staff)
 *     derivado diretamente de `can()` (fonte única RBAC).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { can, type Principal } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';

export const MOBILE_API_VERSION = 'v1' as const;

export type MobileApiErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'INVALID_INPUT'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

export interface MobileApiSuccess<T> {
  ok: true;
  version: typeof MOBILE_API_VERSION;
  data: T;
}

export interface MobileApiFailure {
  ok: false;
  version: typeof MOBILE_API_VERSION;
  error: {
    code: MobileApiErrorCode;
    message: string;
    details?: readonly string[];
  };
}

export interface MobileTenantCapabilities {
  /** Pode acessar área de participante (eventos, agenda, meu crachá, certificados). */
  canParticipate: boolean;
  /** Pode operar o leitor de credenciamento/frequência na instituição ou em algum evento. */
  canCheckin: boolean;
  /** Possui papel operacional (credenciamento ou gestão de evento). */
  isEventStaff: boolean;
}

export function httpStatusForMobileError(code: MobileApiErrorCode): number {
  switch (code) {
    case 'UNAUTHORIZED':
      return 401;
    case 'FORBIDDEN':
      return 403;
    case 'NOT_FOUND':
      return 404;
    case 'INVALID_INPUT':
      return 400;
    case 'CONFLICT':
      return 409;
    case 'RATE_LIMITED':
      return 429;
    case 'INTERNAL_ERROR':
      return 500;
  }
}

export function buildMobileSuccessEnvelope<T>(data: T): MobileApiSuccess<T> {
  return {
    ok: true,
    version: MOBILE_API_VERSION,
    data,
  };
}

export function buildMobileErrorEnvelope(
  code: MobileApiErrorCode,
  message: string,
  details?: readonly string[],
): MobileApiFailure {
  return {
    ok: false,
    version: MOBILE_API_VERSION,
    error: details && details.length > 0 ? { code, message, details } : { code, message },
  };
}

/**
 * Extrai o token de `Authorization: Bearer <token>`.
 * Rejeita cabeçalhos vazios, esquemas diferentes ou tokens com espaços.
 */
export function extractBearerToken(authorizationHeader: string | null | undefined): string | null {
  if (!authorizationHeader) return null;
  const trimmed = authorizationHeader.trim();
  const match = /^Bearer\s+(\S+)$/i.exec(trimmed);
  if (!match) return null;
  return match[1] ?? null;
}

/**
 * Calcula as capacidades do usuário mobile em uma instituição a partir do
 * `Principal` já resolvido (fonte única RBAC, sem duplicar tabela de papéis).
 */
export function resolveMobileTenantCapabilities(
  principal: Principal,
): MobileTenantCapabilities {
  if (!principal.tenantId) {
    return { canParticipate: false, canCheckin: false, isEventStaff: false };
  }

  const canParticipate = can(
    principal,
    PERMISSIONS.REGISTRATION_READ_OWN,
    { scope: 'TENANT' },
    { ownerId: principal.userId },
  );

  const canCheckinTenant = can(principal, PERMISSIONS.REGISTRATION_CHECKIN, {
    scope: 'TENANT',
  });

  const hasEventCheckinGrant = principal.assignments.some(
    (assignment) =>
      assignment.scope === 'EVENT' &&
      Boolean(assignment.eventId) &&
      can(principal, PERMISSIONS.REGISTRATION_CHECKIN, {
        scope: 'EVENT',
        eventId: assignment.eventId,
      }),
  );

  const canCheckin = canCheckinTenant || hasEventCheckinGrant;
  const canManageEvent = can(principal, PERMISSIONS.EVENT_UPDATE, {
    scope: 'TENANT',
  });

  return {
    canParticipate,
    canCheckin,
    isEventStaff: canCheckin || canManageEvent,
  };
}
