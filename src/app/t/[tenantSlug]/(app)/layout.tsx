import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { getRequestContext } from '@/lib/auth/session';
import { lookupTenant } from '@/lib/tenancy/tenant-resolver';
import { hasPendingSpeakerInvite } from '@/lib/speakers/speaker-portal-service';
import {
  hasPendingSponsorInvite,
  readSponsorAccess,
} from '@/lib/sponsors/sponsor-portal-service';
import { readClaimableTasksCount } from '@/lib/gamification/xp-service';
import { isValidSlug, tenantPath } from '@/domain/tenancy/resolution';
import { tenantLoginReturnPath } from '@/domain/tenancy/login-return-rules';
import { can, holdsPermission } from '@/domain/rbac/authorization';
import { EVENT_AREA_PERMISSIONS } from '@/domain/events/event-areas';
import { accessibleEventsForAny, reachesAnyEvent } from '@/domain/rbac/event-access';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  buildMobileBottomNavItems,
  buildOrganizerBottomNavItems,
} from '@/domain/navigation/mobile-bottom-nav-rules';
import {
  defaultNavView,
  NAV_VIEW_COOKIE,
  readNavViewChoice,
  type NavViewSpec,
} from '@/domain/navigation/nav-view-rules';
import { COOKIE_CONSENT_COOKIE, parseCookieConsent } from '@/domain/privacy/privacy-consent-rules';
import { AccountBlock } from '@/components/shell/account-block';
import { AppShell } from '@/components/shell/app-shell';
import { MobileBottomNav } from '@/components/shell/mobile-bottom-nav';
import { buildTenantNav, splitTenantNav } from '@/components/shell/tenant-nav';
import { VerificationNotice } from '@/components/communication/verification-notice';
import { membershipDetail } from '@/domain/tenancy/membership-label-rules';
import { helpAccess, permissionsHeldAnywhere, toHelpIndexEntry } from '@/domain/help/help-rules';
import { loadHelpLibrary } from '@/lib/help/help-content';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Layout de instituição — `/t/[tenantSlug]/*` (FASE 11A: shell com barra lateral)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  ESTE É O PONTO DE AUTORIZAÇÃO REAL
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O Proxy apenas reescreve a URL e injeta headers; ele NÃO autoriza. Toda a
 *  decisão de acesso acontece aqui e nas Server Actions, perto do dado — que é
 *  exatamente o que a documentação do Next.js recomenda ("optimistic checks with
 *  Proxy", nunca autorização).
 *
 *  Verificações feitas, em ordem:
 *    1. A instituição existe e está ATIVA?
 *    2. Existe sessão autenticada?
 *    3. O usuário tem vínculo ATIVO com esta instituição?
 *    4. O contexto ativo corresponde ao slug da URL?
 *    5. O `Principal` é carregado sob RLS — e é ele que filtra a navegação.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function TenantLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;

  if (!isValidSlug(tenantSlug)) {
    redirect('/404-tenant');
  }

  // ── 1. A instituição existe e está operacional? ────────────────────────────
  const lookup = await lookupTenant({
    kind: 'resolved',
    source: 'path',
    identifier: tenantSlug,
    isCustomDomain: false,
  });

  /**
   * Suspensa ≠ inexistente.
   *
   * A suspensão corta o PAINEL imediatamente — e não só a vitrine: as pessoas da
   * instituição perdem acesso às ferramentas de trabalho enquanto a pendência
   * existir. O motivo vai junto, porque quem abre o painel todos os dias é
   * exatamente quem precisa saber o que aconteceu.
   */
  if (lookup.kind === 'not-operational') {
    redirect(`/instituicao-bloqueada?slug=${encodeURIComponent(tenantSlug)}`);
  }

  if (lookup.kind !== 'ok') {
    redirect('/404-tenant');
  }
  const tenant = lookup.tenant;

  // ── 2. Sessão autenticada ──────────────────────────────────────────────────
  const context = await getRequestContext();
  if (!context) {
    // F188 · S19: volta para a tela pedida (o caminho vem do Proxy, que descarta o de fora).
    const destino = tenantLoginReturnPath(tenantSlug, (await headers()).get('x-ef-tenant-path'));
    redirect(`/login?redirectTo=${encodeURIComponent(destino)}`);
  }

  // ── 3. Vínculo ativo com ESTA instituição ──────────────────────────────────
  const membership = context.memberships.find(
    (m) => m.tenantSlug === tenantSlug && m.status === 'ACTIVE',
  );

  if (!membership) {
    redirect('/selecionar-instituicao');
  }

  // ── 4. Contexto ativo precisa bater com a URL ──────────────────────────────
  // Garante que a RLS use o tenant correto nas consultas das páginas filhas.
  if (context.activeTenant?.tenantSlug !== tenantSlug) {
    redirect('/selecionar-instituicao');
  }

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  O PRINCIPAL JÁ VEIO NA RESOLUÇÃO DO CONTEXTO (FASE 75 · fatia 4)
   * ─────────────────────────────────────────────────────────────────────────────
   *  `getRequestContext` carrega o principal da instituição ATIVA sob RLS, e o
   *  passo 4 provou que a ativa é esta da URL. Chamar `loadPrincipal` de novo
   *  aqui era a MESMA consulta, com os mesmos argumentos (usuário da sessão,
   *  instituição do vínculo), na mesma requisição — uma transação e uma query a
   *  mais por render do shell, sem chance de a resposta divergir.
   *
   *  A checagem abaixo é fail-closed e não deveria disparar: o principal só é nulo
   *  quando não há instituição ativa, e o passo 4 já redirecionou nesse caso. Ela
   *  existe para o tipo ser honesto sem um `!` que esconderia a regra.
   */
  const principal = context.principal;
  if (!principal) {
    redirect('/selecionar-instituicao');
  }

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  AS TRÊS LEITURAS DE PORTA DO MENU RODAM EM PARALELO (FASE 89 · ADR-394)
   * ─────────────────────────────────────────────────────────────────────────────
   *  • Convite de PALESTRANTE (revisão da FASE 25): o papel `SPEAKER` nasce com o
   *    aceite; sem esta consulta por (`tenantId`, `email`), quem foi convidado
   *    veria o painel sem pista do convite.
   *  • Convite de PATROCINADOR (FASE 42): mesma porta para `SPONSOR`.
   *  • Vínculo em `sponsor_users` (FASE 59 / FASE 88 · I10): `sponsor:read` está no
   *    pacote mínimo de quem participa; o item do menu depende do vínculo ativo
   *    (`readSponsorAccess`, deduplicado no ciclo RSC).
   *
   *  Antes da FASE 89, os três `await` viviam dentro do literal de objeto passado a
   *  `buildTenantNav`, que o V8 avalia em série propriedade por propriedade. Como as
   *  três consultas são independentes entre si, `Promise.all` elimina a cascata no
   *  shell de todas as rotas autenticadas da instituição.
   */
  const canReadOwnXp = holdsPermission(principal, PERMISSIONS.XP_READ_OWN);
  const heldPermissions = permissionsHeldAnywhere(principal);
  const [pendingSpeakerInvite, pendingSponsorInvite, sponsorAccess, claimableRewardsCount, helpLibrary] =
    await Promise.all([
      hasPendingSpeakerInvite({
        tenantId: tenant.id,
        userEmail: context.user.email,
      }),
      hasPendingSponsorInvite(tenant.id, context.user.email),
      readSponsorAccess(tenant.id, context.user.id),
      canReadOwnXp ? readClaimableTasksCount(tenant.id, context.user.id) : Promise.resolve(0),
      loadHelpLibrary(),
    ]);

  const canCheckIn =
    can(principal, PERMISSIONS.REGISTRATION_CHECKIN, { scope: 'TENANT' }) ||
    principal.assignments.some(
      (assignment) =>
        assignment.scope === 'EVENT' &&
        (assignment.role === 'STAFF' || assignment.role === 'ORGANIZER'),
    );

  const mobileBottomNavItems = buildMobileBottomNavItems({
    tenantSlug,
    canCheckIn,
    claimableRewardsCount,
  });

  const navGroups = buildTenantNav({
    tenantSlug,
    principal,
    hasPendingSpeakerInvite: pendingSpeakerInvite,
    hasPendingSponsorInvite: pendingSponsorInvite,
    hasSponsorAccess: sponsorAccess.length > 0,
    claimableRewardsCount,
  });

  /** Modo organizador × participante (F172): a escolha só é lida de quem aceitou preferências. */
  const views = splitTenantNav(navGroups);
  const cookieStore = await cookies();
  const consent = parseCookieConsent(cookieStore.get(COOKIE_CONSENT_COOKIE)?.value);
  const choice = consent?.preferencesAllowed
    ? readNavViewChoice(cookieStore.get(NAV_VIEW_COOKIE)?.value, tenantSlug)
    : null;
  const navSpec: NavViewSpec = {
    switchable: views.switchable,
    fallback: choice ?? defaultNavView(principal),
    organizerPrefixes: views.organizerOnly,
    /** A agenda não está no menu lateral, mas é da pessoa. */
    targets: {
      organizador:
        views.organizerOnly.find((href) => href.endsWith('/administracao')) ??
        views.organizerOnly[0] ??
        tenantPath(tenantSlug, '/dashboard'),
      participante: views.participantOnly[0] ?? tenantPath(tenantSlug, '/dashboard'),
    },
    participantPrefixes: [...views.participantOnly, tenantPath(tenantSlug, '/minha-agenda')],
  };
  const organizerItems = buildOrganizerBottomNavItems({
    tenantSlug,
    canCheckIn,
    /** A mesma régua do menu lateral: basta alcançar UM evento (F199). */
    canManageEvents: reachesAnyEvent(accessibleEventsForAny(principal, EVENT_AREA_PERMISSIONS)),
    canReadParticipants: can(principal, PERMISSIONS.PARTICIPANT_READ, { scope: 'TENANT' }),
    canReadSubmissions: can(principal, PERMISSIONS.SUBMISSION_READ_ANY, { scope: 'TENANT' }),
  });

  return (
    <AppShell
      brand={{ label: 'Koveno', tagline: 'Gestão de eventos' }}
      context={{
        name: tenant.name,
        detail: membershipDetail({ roles: membership.roles, plan: tenant.plan }),
        logoUrl: tenant.logoUrl,
        href: '/selecionar-instituicao',
        testId: 'active-tenant',
      }}
      navGroups={navGroups}
      notifications={{ tenantSlug }}
      help={{
        homeHref: tenantPath(tenantSlug, '/ajuda'),
        tenantSlug,
        entries: helpLibrary.articles
          .filter((article) => helpAccess(article, heldPermissions).allowed)
          .map(toHelpIndexEntry),
      }}
      navViews={{
        tenantSlug,
        spec: navSpec,
        organizer: views.organizer,
        participant: views.participant,
      }}
      mobileBottomNav={
        <MobileBottomNav items={mobileBottomNavItems} organizerItems={organizerItems} spec={navSpec} />
      }
      account={
        <AccountBlock
          user={{ name: context.user.name, email: context.user.email }}
          memberships={context.memberships}
          currentSlug={tenantSlug}
        />
      }
    >
      {/**
       * Aviso de endereço não confirmado (FASE 15). Ele vive no shell porque a
       * verificação NÃO bloqueia o login: sem um lugar que apareça sempre, quem cria a
       * conta nunca voltaria para confirmar. O dado vem da sessão — sem consulta extra.
       */}
      {!context.user.emailVerified ? (
        <VerificationNotice
          email={context.user.email}
          redirectTo={tenantPath(tenantSlug, '/dashboard')}
        />
      ) : null}

      {children}
    </AppShell>
  );
}
