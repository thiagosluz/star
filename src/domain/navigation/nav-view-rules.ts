/**
 * Modo organizador × modo participante (FASE 172 · ADR-607)
 *
 * O dono de uma instituição via "Meu crachá" e "Cartas" antes da gestão. O modo separa os dois
 * lados do menu e é SÓ apresentação: nenhuma permissão muda, toda URL continua abrindo e a busca
 * (`Ctrl+K`) enxerga tudo.
 *
 * Quem decide é a TELA ABERTA: um link de gestão mostra o menu de gestão. A escolha guardada só
 * desempata nas telas comuns (o painel), e por isso nunca esconde onde a pessoa está.
 */
import type { Principal } from '@/domain/rbac/authorization';

export type NavView = 'organizador' | 'participante';

export function navViewFromValue(value: unknown): NavView | null {
  return value === 'organizador' || value === 'participante' ? value : null;
}

/** Quem administra começa na gestão; os demais, na própria participação. */
export function defaultNavView(principal: Pick<Principal, 'assignments'>): NavView {
  return principal.assignments.some((assignment) =>
    ['OWNER', 'ADMIN', 'ORGANIZER'].includes(assignment.role),
  )
    ? 'organizador'
    : 'participante';
}

export interface NavViewSpec {
  /** `false` = só um dos lados tem conteúdo; a pessoa vê o menu inteiro e nenhum alternador. */
  switchable: boolean;
  /** O que vale nas telas comuns: a última escolha ou o modo inicial. */
  fallback: NavView;
  organizerPrefixes: readonly string[];
  participantPrefixes: readonly string[];
  /** Para onde o alternador leva: uma tela do modo que a pessoa pode abrir. */
  targets: Readonly<Record<NavView, string>>;
}

/** O destino vem do formulário: só vale um caminho simples DENTRO da instituição. */
export function isNavViewTarget(value: string, tenantSlug: string): boolean {
  return value.startsWith(`/t/${tenantSlug}/`) && /^[a-z0-9/-]+$/.test(value);
}

const matches = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

const longestMatch = (pathname: string, prefixes: readonly string[]) =>
  prefixes.reduce((best, prefix) => (matches(pathname, prefix) ? Math.max(best, prefix.length) : best), 0);

export function resolveNavView(pathname: string, spec: NavViewSpec): NavView {
  const organizer = longestMatch(pathname, spec.organizerPrefixes);
  const participant = longestMatch(pathname, spec.participantPrefixes);
  if (organizer === participant) return spec.fallback;
  return organizer > participant ? 'organizador' : 'participante';
}

// ─── A escolha guardada: uma por instituição, num cookie só ──────────────────────────
export const NAV_VIEW_COOKIE = 'ef_modo';
export const NAV_VIEW_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

/** Instituições lembradas; o teto impede um cookie que cresce sem fim. */
const MAX_REMEMBERED = 10;

/** Formato `slug:modo.slug:modo`, do mais recente para o mais antigo. */
function parseChoices(raw: unknown): [string, NavView][] {
  if (typeof raw !== 'string') return [];
  return raw.split('.').flatMap((entry): [string, NavView][] => {
    const [slug, value] = entry.split(':');
    const view = navViewFromValue(value);
    return slug && view ? [[slug, view]] : [];
  });
}

export function readNavViewChoice(raw: unknown, tenantSlug: string): NavView | null {
  return parseChoices(raw).find(([slug]) => slug === tenantSlug)?.[1] ?? null;
}

export function writeNavViewChoice(raw: unknown, tenantSlug: string, view: NavView): string {
  const others = parseChoices(raw).filter(([slug]) => slug !== tenantSlug);
  return [[tenantSlug, view] as const, ...others]
    .slice(0, MAX_REMEMBERED)
    .map(([slug, value]) => `${slug}:${value}`)
    .join('.');
}
