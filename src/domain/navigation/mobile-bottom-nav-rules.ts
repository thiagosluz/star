/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Navegação inferior mobile do dia do evento (FASE 146 · ADR-545)
 *
 *  Regras puras (sem Prisma nem Next) que definem os 5 atalhos de 1 toque na
 *  barra inferior mobile (`lg:hidden`) do shell da instituição:
 *    • Participante: Painel · Agenda · Crachá · Inscrições · Conquistas
 *    • Equipe de operação (`canCheckIn`): Painel · Agenda · Crachá · Balcão · Conquistas
 *
 *  Coloca `/minha-agenda` e `/meu-cracha` a 1 toque no celular sem alterar a
 *  sidebar desktop.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { tenantPath } from '@/domain/tenancy/resolution';
import { formatGamificationNavBadge } from '@/domain/gamification/dashboard-loop-rules';

export type MobileBottomNavIconKey =
  | 'home'
  | 'calendar'
  | 'agenda'
  | 'badge'
  | 'ticket'
  | 'scan'
  | 'trophy'
  | 'committee'
  | 'people';

export interface MobileBottomNavItem {
  key: string;
  label: string;
  href: string;
  icon: MobileBottomNavIconKey;
  exact?: boolean;
  /** Marcador curto (ex.: recompensas resgatáveis em Conquistas). */
  badge?: string | null;
}

export function buildMobileBottomNavItems(input: {
  tenantSlug: string;
  canCheckIn: boolean;
  claimableRewardsCount?: number;
}): MobileBottomNavItem[] {
  const { tenantSlug, canCheckIn, claimableRewardsCount = 0 } = input;
  const achievementsBadge = formatGamificationNavBadge(claimableRewardsCount);

  return [
    {
      key: 'dashboard',
      label: 'Painel',
      href: tenantPath(tenantSlug, '/dashboard'),
      icon: 'home',
      exact: true,
    },
    {
      key: 'agenda',
      label: 'Agenda',
      href: tenantPath(tenantSlug, '/minha-agenda'),
      icon: 'agenda',
    },
    {
      key: 'badge',
      label: 'Crachá',
      href: tenantPath(tenantSlug, '/meu-cracha'),
      icon: 'badge',
    },
    canCheckIn
      ? {
          key: 'checkin',
          label: 'Balcão',
          href: tenantPath(tenantSlug, '/credenciamento'),
          icon: 'scan',
        }
      : {
          key: 'registrations',
          label: 'Inscrições',
          href: tenantPath(tenantSlug, '/minhas-inscricoes'),
          icon: 'ticket',
        },
    {
      key: 'achievements',
      label: 'Conquistas',
      href: tenantPath(tenantSlug, '/conquistas'),
      icon: 'trophy',
      badge: achievementsBadge,
    },
  ];
}

/** A barra do modo organizador (FASE 172): só o que esta pessoa pode abrir. */
export function buildOrganizerBottomNavItems(input: {
  tenantSlug: string;
  canCheckIn: boolean;
  canManageEvents: boolean;
  canReadParticipants: boolean;
  canReadSubmissions: boolean;
}): MobileBottomNavItem[] {
  const href = (path: string) => tenantPath(input.tenantSlug, path);
  const items: (MobileBottomNavItem | false)[] = [
    { key: 'dashboard', label: 'Painel', href: href('/dashboard'), icon: 'home', exact: true },
    input.canManageEvents && {
      key: 'manage-events',
      label: 'Eventos',
      href: href('/administracao/eventos'),
      icon: 'calendar',
    },
    input.canCheckIn && { key: 'checkin', label: 'Balcão', href: href('/credenciamento'), icon: 'scan' },
    input.canReadSubmissions && { key: 'committee', label: 'Comitê', href: href('/comite'), icon: 'committee' },
    input.canReadParticipants && {
      key: 'participants',
      label: 'Pessoas',
      href: href('/participantes'),
      icon: 'people',
    },
  ];
  return items.filter((item): item is MobileBottomNavItem => item !== false);
}

export function isMobileBottomNavItemActive(
  pathname: string,
  item: Pick<MobileBottomNavItem, 'href' | 'exact'>,
): boolean {
  if (item.exact) {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
