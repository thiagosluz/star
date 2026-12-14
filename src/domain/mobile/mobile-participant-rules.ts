/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Regras puras dos endpoints Mobile v1 do Participante (FASE 165)
 *
 *  Validação de parâmetros de consulta e mapeamento de erros de domínio para o
 *  envelope JSON versionado (`MOBILE_API_VERSION`), sem importar Prisma nem Next.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import type { MobileApiErrorCode } from '@/domain/mobile/mobile-api-rules';
import { isUuid } from '@/domain/validation/id-rules';

export type ParsedOptionalEventId =
  | { ok: true; eventId: string | null }
  | { ok: false; message: string };

export type ParsedRequiredEventId =
  | { ok: true; eventId: string }
  | { ok: false; message: string };

/**
 * Valida `?evento=` quando opcional (ex.: filtros em inscrições ou certificados).
 */
export function parseMobileEventIdParam(raw: string | null | undefined): ParsedOptionalEventId {
  if (raw === null || raw === undefined) {
    return { ok: true, eventId: null };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, eventId: null };
  }
  if (!isUuid(trimmed)) {
    return { ok: false, message: 'Identificador de evento inválido.' };
  }
  return { ok: true, eventId: trimmed };
}

/**
 * Valida `?evento=` quando obrigatório (ex.: agenda e crachá de um evento).
 */
export function parseMobileRequiredEventIdParam(
  raw: string | null | undefined,
): ParsedRequiredEventId {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return { ok: false, message: 'Informe o identificador do evento (?evento=).' };
  }
  if (!isUuid(trimmed)) {
    return { ok: false, message: 'Identificador de evento inválido.' };
  }
  return { ok: true, eventId: trimmed };
}

/**
 * Converte `?limite=` para um inteiro seguro dentro de `[1, max]`.
 */
export function parseMobileLimitParam(
  raw: string | null | undefined,
  fallback = 50,
  max = 100,
): number {
  const safeMax = Math.max(1, Math.trunc(max));
  const safeFallback = Math.min(Math.max(1, Math.trunc(fallback)), safeMax);
  if (!raw) return safeFallback;

  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return safeFallback;
  return Math.min(parsed, safeMax);
}

/**
 * Converte `?pagina=` para um número de página inteiro `>= 1`.
 */
export function parseMobilePageParam(raw: string | null | undefined): number {
  if (!raw) return 1;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return parsed;
}

/**
 * Traduz códigos de erro do serviço de crachás (`CredentialErrorCode`) para
 * códigos de erro padronizados da API Mobile v1.
 */
export function mapCredentialErrorToMobileCode(code: string): MobileApiErrorCode {
  switch (code) {
    case 'NOT_FOUND':
      return 'NOT_FOUND';
    case 'NO_ELIGIBLE':
      return 'FORBIDDEN';
    case 'INVALID_INPUT':
      return 'INVALID_INPUT';
    default:
      return 'INTERNAL_ERROR';
  }
}

/**
 * Monta o caminho relativo para download de um certificado emitido pelo código
 * de validação (reaproveita o portão já autenticado em `/api/certificados/[code]/arquivo`).
 */
export function buildMobileCertificateDownloadPath(validationCode: string): string {
  return `/api/certificados/${encodeURIComponent(validationCode)}/arquivo`;
}

/**
 * Valida um parâmetro de rota UUID obrigatório (eventId, activityId, taskDefinitionId).
 */
export function parseMobileRequiredUuidParam(
  raw: string | null | undefined,
  fieldLabel: string,
): { ok: true; id: string } | { ok: false; message: string } {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed || !isUuid(trimmed)) {
    return { ok: false, message: `${fieldLabel} inválido.` };
  }
  return { ok: true, id: trimmed };
}

/**
 * Traduz códigos de erro de resgate de missão (`TaskErrorCode`) para API Mobile v1.
 */
export function mapTaskErrorToMobileCode(code: string): MobileApiErrorCode {
  switch (code) {
    case 'NOT_FOUND':
      return 'NOT_FOUND';
    case 'NOT_CLAIMABLE':
      return 'CONFLICT';
    default:
      return 'INTERNAL_ERROR';
  }
}

/**
 * Traduz códigos de erro de favoritos da agenda (`FavoriteErrorCode`) para API Mobile v1.
 */
export function mapFavoriteErrorToMobileCode(code: string): MobileApiErrorCode {
  switch (code) {
    case 'INVALID_INPUT':
      return 'INVALID_INPUT';
    case 'ACTIVITY_NOT_AVAILABLE':
      return 'NOT_FOUND';
    default:
      return 'INTERNAL_ERROR';
  }
}

/**
 * Traduz códigos de erro de destaque de carta (`CardErrorCode`) para API Mobile v1.
 */
export function mapCardErrorToMobileCode(code: string): MobileApiErrorCode {
  switch (code) {
    case 'NOT_FOUND':
    case 'NOT_OWNED':
      return 'NOT_FOUND';
    case 'PIN_LIMIT':
      return 'CONFLICT';
    default:
      return 'INTERNAL_ERROR';
  }
}

/**
 * Traduz códigos de erro de troca de repetidas (`CardTradeErrorCode`) para API Mobile v1.
 */
export function mapCardTradeErrorToMobileCode(code: string): MobileApiErrorCode {
  switch (code) {
    case 'NOT_FOUND':
      return 'NOT_FOUND';
    case 'NOT_ENOUGH':
      return 'CONFLICT';
    default:
      return 'INTERNAL_ERROR';
  }
}

/**
 * Traduz códigos de erro de compartilhamento de carta (`CardShareErrorCode`) para API Mobile v1.
 */
export function mapCardShareErrorToMobileCode(code: string): MobileApiErrorCode {
  switch (code) {
    case 'NOT_FOUND':
    case 'NOT_OWNED':
      return 'NOT_FOUND';
    case 'INVALID_VALIDITY':
      return 'INVALID_INPUT';
    default:
      return 'INTERNAL_ERROR';
  }
}

/**
 * Valida o modo de troca de cartas repetidas enviado no corpo JSON (`'XP' | 'FOIL'`).
 */
export function parseMobileCardTradeMode(
  raw: unknown,
): { ok: true; mode: 'XP' | 'FOIL' } | { ok: false; message: string } {
  if (raw === 'XP' || raw === 'FOIL') {
    return { ok: true, data: raw, mode: raw } as { ok: true; mode: 'XP' | 'FOIL' };
  }
  return { ok: false, message: 'Informe o modo de troca: XP ou FOIL.' };
}
