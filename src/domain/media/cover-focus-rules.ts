/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — O ponto de foco da capa (FASE 201 · ADR-726)
 *
 *  A mesma arte aparece larga no topo da página do evento e em 16:9 nos cartões. O corte
 *  pelo centro decepava título e marca de quem não desenhou para ele. O foco é um ponto da
 *  IMAGEM, em porcentagem: cada tela corta do seu jeito, sempre mantendo esse ponto.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export interface CoverFocus {
  x: number;
  y: number;
}

export const DEFAULT_COVER_FOCUS: CoverFocus = { x: 50, y: 50 };

/** Inteiro de 0 a 100. O que não é número volta ao centro, em vez de virar `NaN%` no CSS. */
export function normalizeFocusAxis(value: unknown): number {
  if (value === null || value === undefined || value === '') return 50;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 50;
  return Math.min(100, Math.max(0, Math.round(parsed)));
}

/** Valor de `object-position`. Aceita ausência: a resposta em cache pode ser anterior à coluna. */
export function coverObjectPosition(x?: number | null, y?: number | null): string {
  return `${normalizeFocusAxis(x)}% ${normalizeFocusAxis(y)}%`;
}

/** O ponto da imagem em que a pessoa clicou, a partir da caixa desenhada na tela. */
export function focusFromPoint(
  point: { x: number; y: number },
  box: { left: number; top: number; width: number; height: number },
): CoverFocus {
  if (box.width <= 0 || box.height <= 0) return DEFAULT_COVER_FOCUS;
  return {
    x: normalizeFocusAxis(((point.x - box.left) / box.width) * 100),
    y: normalizeFocusAxis(((point.y - box.top) / box.height) * 100),
  };
}
