/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CAMADA DE APLICAÇÃO — Contexto de sessão
 *
 *  Junta as três peças: quem é o usuário (Better Auth), em qual instituição ele
 *  está operando (cookie de contexto) e o que ele pode fazer (RBAC).
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE É "CONTEXTO ATIVO"
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Um usuário pode pertencer a várias instituições. A cada requisição é preciso
 *  decidir em qual delas ele está operando. Esse "onde" é o contexto ativo.
 *
 *  Ele é guardado em um COOKIE ASSINADO (`ef_tenant`), e não no banco, por dois
 *  motivos:
 *
 *    1. SEGURANÇA. O contexto é revalidado a cada requisição contra os vínculos
 *       reais do usuário. Se ele for removido da instituição, o acesso cessa
 *       imediatamente — não há janela em que um valor antigo gravado no banco
 *       continue valendo.
 *
 *    2. DESEMPENHO. Trocar de contexto é trocar um cookie. Nenhuma escrita no
 *       banco, nenhuma sessão recriada, nenhum logout. É o que atende ao
 *       requisito de "context switching dinâmico sem perda de sessão".
 *
 *  A assinatura HMAC impede que o usuário escolha um tenant ao qual não pertence
 *  — e mesmo que ele contorne a assinatura, a revalidação de vínculo barra.
 *  São duas camadas independentes.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { auth } from '@/lib/auth/auth';
import { pickActiveMembership } from '@/lib/auth/active-membership';
import { adminPrisma } from '@/lib/db/admin-client';
import { readTenant } from '@/lib/db/read-batch';
import type { MembershipKind } from '@/domain/tenancy/membership-rules';
import type { PlatformPrincipal, Principal, RoleAssignment } from '@/domain/rbac/authorization';
import { currentTenantSlug } from '@/lib/tenancy/tenant-slug-header';

/** Nome do cookie que carrega a instituição ativa. */
export const ACTIVE_TENANT_COOKIE = 'ef_tenant';

// ───────────────────────────────────────────────────────────────────────────────
//  Assinatura do cookie
// ───────────────────────────────────────────────────────────────────────────────
function secret(): string {
  const value = process.env.BETTER_AUTH_SECRET;
  if (!value) {
    throw new Error(
      'BETTER_AUTH_SECRET não definida: impossível assinar o cookie de contexto.',
    );
  }
  return value;
}

function sign(payload: string): string {
  return createHmac('sha256', secret()).update(payload).digest('base64url');
}

/** Comparação em tempo constante, para não vazar informação pelo tempo de resposta. */
function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function serializeActiveTenant(slug: string): string {
  const payload = slug;
  return `${payload}.${sign(payload)}`;
}

/** Lê o slug do cookie, validando a assinatura. Retorna null se adulterado. */
export function parseActiveTenant(raw: string | undefined | null): string | null {
  if (!raw) return null;

  const separatorIndex = raw.lastIndexOf('.');
  if (separatorIndex <= 0) return null;

  const payload = raw.slice(0, separatorIndex);
  const signature = raw.slice(separatorIndex + 1);

  if (!safeEqual(sign(payload), signature)) return null;

  return payload.length > 0 ? payload : null;
}

// ───────────────────────────────────────────────────────────────────────────────
//  Tipos
// ───────────────────────────────────────────────────────────────────────────────
export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
  publicHandle: string | null;
  /**
   * Endereço confirmado (FASE 15).
   *
   * Vem na própria sessão do Better Auth — não custa consulta. É o que permite ao
   * shell avisar quem ainda não confirmou sem uma ida ao banco por render.
   */
  emailVerified: boolean;
}

/** Uma instituição à qual o usuário tem acesso, com os papéis que ali exerce. */
export interface TenantMembership {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  tenantLogoUrl: string | null;
  status: 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REMOVED';
  /**
   * Equipe (`MEMBER`) ou público de evento (`PARTICIPANT`) — FASE 83.
   *
   * Entra no tipo porque o DESEMPATE do vínculo ativo precisa dele: um vínculo
   * criado por inscrição pública não pode virar a "casa" da pessoa só porque o
   * nome da instituição vem antes no alfabeto. A tela de equipe já usa o mesmo
   * conceito; aqui ele é lido, não classificado.
   */
  kind: MembershipKind;
  /**
   * Quando o vínculo passou a valer. Nulo em convite nunca aceito e em linha
   * antiga (o backfill da FASE 14 não preencheu todas) — por isso o desempate
   * tem `createdAt` como reserva.
   */
  joinedAt: Date | null;
  /** Criação da linha; imutável, ao contrário de `joinedAt` (ver a nota em `active-membership.ts`). */
  createdAt: Date;
  roles: readonly string[];
  isPrivileged: boolean;
}

/** Sessão completa resolvida para a requisição. */
export interface RequestContext {
  user: AuthenticatedUser;
  /** Todas as instituições acessíveis — alimenta o seletor de contexto. */
  memberships: readonly TenantMembership[];
  /** Instituição ativa, se houver e se o usuário tiver acesso. */
  activeTenant: TenantMembership | null;
  /** Principal RBAC da instituição ativa (null se não houver contexto). */
  principal: Principal | null;
  sessionId: string;
}

// ───────────────────────────────────────────────────────────────────────────────
//  Vínculos do usuário
// ───────────────────────────────────────────────────────────────────────────────
const PRIVILEGED = new Set(['OWNER', 'ADMIN', 'ORGANIZER']);

/**
 * As instituições onde o vínculo está SUSPENSO (FASE 184 · ADR-652).
 *
 * `loadMemberships` não as traz — o seletor só oferece onde dá para entrar. Sem
 * esta leitura, a tela de quem foi suspenso dizia "sua conta não está ligada a
 * nenhuma instituição", que é falso. Só o NOME sai daqui: o motivo é da
 * instituição, e a tela não o expõe.
 */
export async function loadSuspendedTenantNames(userId: string): Promise<string[]> {
  const rows = await adminPrisma.userTenantProfile.findMany({
    where: {
      userId,
      status: 'SUSPENDED',
      deletedAt: null,
      tenant: { deletedAt: null, status: { in: ['ACTIVE', 'PENDING'] } },
    },
    select: { tenant: { select: { name: true } } },
    orderBy: { tenant: { name: 'asc' } },
  });
  return rows.map((row) => row.tenant.name);
}

/**
 * Carrega todos os vínculos ativos do usuário, com os papéis de cada um.
 *
 * Esta consulta atravessa tenants por natureza ("a quais instituições pertenço?"),
 * então roda com a conexão admin. Ela é estritamente limitada ao `userId` da
 * sessão autenticada — nunca aceita um id vindo do cliente.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  A ORDEM POR NOME CONTINUA AQUI (FASE 83)
 * ─────────────────────────────────────────────────────────────────────────────
 *  O `orderBy` por `tenant.name` NÃO foi trocado pelo desempate do vínculo ativo
 *  (que agora ordena em memória, em `pickActiveMembership`). Motivo: esta ordem é
 *  a do SELETOR e do menu de conta — listar instituições em ordem alfabética é o
 *  que a pessoa espera na hora de escolher. Se o desempate morasse aqui, o
 *  vínculo ativo escolhido passaria a depender do que a tela mostra, e a lista
 *  deixaria de ser alfabética para todo mundo (inclusive para quem só tem um
 *  vínculo). O desempate é uma decisão de CONTEXTO, não uma ordenação de dados.
 */
export async function loadMemberships(userId: string): Promise<TenantMembership[]> {
  const profiles = await adminPrisma.userTenantProfile.findMany({
    where: {
      userId,
      status: { in: ['ACTIVE', 'INVITED'] },
      deletedAt: null,
      tenant: { deletedAt: null, status: { in: ['ACTIVE', 'PENDING'] } },
    },
    select: {
      status: true,
      tenantId: true,
      kind: true,
      joinedAt: true,
      createdAt: true,
      tenant: {
        select: { slug: true, name: true, logoUrl: true },
      },
      user: {
        select: {
          roleAssignments: {
            where: { revokedAt: null },
            select: { role: true, tenantId: true, expiresAt: true },
          },
        },
      },
    },
    orderBy: { tenant: { name: 'asc' } },
  });

  const now = Date.now();

  return profiles.map((profile) => {
    const roles = [
      ...new Set(
        profile.user.roleAssignments
          .filter((a) => a.tenantId === profile.tenantId)
          .filter((a) => !a.expiresAt || a.expiresAt.getTime() > now)
          .map((a) => a.role),
      ),
    ];

    return {
      tenantId: profile.tenantId,
      tenantSlug: profile.tenant.slug,
      tenantName: profile.tenant.name,
      tenantLogoUrl: profile.tenant.logoUrl,
      status: profile.status,
      kind: profile.kind,
      joinedAt: profile.joinedAt,
      createdAt: profile.createdAt,
      roles,
      isPrivileged: roles.some((r) => PRIVILEGED.has(r)),
    };
  });
}

// ───────────────────────────────────────────────────────────────────────────────
//  Principal RBAC
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Monta o `Principal` da instituição ativa.
 *
 * As concessões são lidas DENTRO do contexto de tenant (`withTenant`), então a
 * RLS já garante que nenhuma linha de outra instituição entre aqui. É a mesma
 * proteção usada por qualquer consulta de domínio — não há caminho especial.
 */
export async function loadPrincipal(
  userId: string,
  tenantId: string,
  membershipStatus: Principal['membershipStatus'],
): Promise<Principal> {
  const assignments = await readTenant(tenantId, async (tx) =>
    tx.roleAssignment.findMany({
      where: {
        userId,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      select: {
        role: true,
        scope: true,
        eventId: true,
        activityId: true,
        expiresAt: true,
        revokedAt: true,
      },
    }),
  );

  const mapped: RoleAssignment[] = assignments.map((a) => ({
    role: a.role,
    scope: a.scope,
    eventId: a.eventId,
    activityId: a.activityId,
    expiresAt: a.expiresAt,
    revokedAt: a.revokedAt,
  }));

  return {
    userId,
    tenantId,
    membershipStatus,
    assignments: mapped,
  };
}

/** O mesmo principal, lido uma vez por renderização: três leitores da página do evento o pedem. */
export const readPrincipal = cache(loadPrincipal);

// ───────────────────────────────────────────────────────────────────────────────
//  Principal de PLATAFORMA (FASE 9)
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Carrega o principal de plataforma de um usuário.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ESTA LEITURA USA A CONEXÃO ADMINISTRATIVA
 * ─────────────────────────────────────────────────────────────────────────────
 *  Papéis de plataforma têm `tenantId = NULL` e a policy de RLS compara a coluna
 *  com o contexto da transação — ou seja, essas linhas são INVISÍVEIS para a role
 *  de runtime, em qualquer contexto. Isso é deliberado: a governança da plataforma
 *  não pertence a instituição alguma, então não deve ser alcançável por uma
 *  consulta "de dentro" de um tenant.
 *
 *  Diferente dos outros usos de `adminPrisma` (CLI/seed), aqui a leitura é feita em
 *  nome de uma REQUISIÇÃO de usuário — por isso a consulta é estritamente escopada
 *  por `userId` e `scope = PLATFORM`, e devolve apenas o necessário para autorizar.
 *
 *  Um usuário sem concessão de plataforma recebe `assignments: []` e o `can()`
 *  nega tudo (fail-closed).
 */
export async function loadPlatformPrincipal(userId: string): Promise<PlatformPrincipal> {
  const assignments = await adminPrisma.roleAssignment.findMany({
    where: {
      userId,
      scope: 'PLATFORM',
      tenantId: null,
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    select: {
      role: true,
      scope: true,
      eventId: true,
      activityId: true,
      expiresAt: true,
      revokedAt: true,
    },
  });

  return {
    userId,
    tenantId: null,
    // Não existe "vínculo" de plataforma a validar: quem tem a concessão vigente
    // está operacional. O campo existe para reaproveitar `isMembershipOperational`.
    membershipStatus: 'ACTIVE',
    assignments: assignments.map((assignment) => ({
      role: assignment.role,
      scope: assignment.scope,
      eventId: assignment.eventId,
      activityId: assignment.activityId,
      expiresAt: assignment.expiresAt,
      revokedAt: assignment.revokedAt,
    })),
  };
}

/**
 * Principal de plataforma da requisição atual (ou `null` sem sessão).
 *
 * Não usa `cache()` do React de propósito: este módulo também roda no worker, fora
 * do Next.js — a mesma razão documentada no cliente de banco.
 */
export async function getPlatformContext(): Promise<{
  user: AuthenticatedUser;
  principal: PlatformPrincipal;
  /** Lido do BANCO: a sessão guarda uma cópia em cookie, que envelhece (FASE 199). */
  twoFactorEnabled: boolean;
} | null> {
  const user = await getAuthenticatedUser();
  if (!user) return null;

  const [principal, account] = await Promise.all([
    loadPlatformPrincipal(user.id),
    adminPrisma.user.findUnique({ where: { id: user.id }, select: { twoFactorEnabled: true } }),
  ]);

  return { user, principal, twoFactorEnabled: account?.twoFactorEnabled === true };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Contexto da requisição
// ───────────────────────────────────────────────────────────────────────────────
/**
 * A sessão ATUAL, com o token — para a tela que precisa identificar a própria sessão.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ISTO EXISTE SEPARADO (FASE 47)
 * ─────────────────────────────────────────────────────────────────────────────
 *  A área de conta lista as sessões abertas e marca "este dispositivo": o token é o
 *  que liga a linha da lista à sessão de quem está olhando. `getAuthenticatedUser`
 *  devolve só o usuário (é a variante leve, usada em rota pública), e
 *  `getRequestContext` carrega vínculos e principal — trabalho que a área de conta,
 *  que é GLOBAL (fora de instituição), não tem por que pagar.
 */
export async function getCurrentSession(): Promise<{
  user: AuthenticatedUser;
  token: string;
} | null> {
  const session = await auth.api.getSession({ headers: await authHeaders() });
  if (!session?.user) return null;

  return {
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      image: session.user.image ?? null,
      publicHandle: (session.user as { publicHandle?: string | null }).publicHandle ?? null,
      emailVerified: session.user.emailVerified ?? false,
    },
    token: session.session.token,
  };
}

/**
 * Resolve o contexto completo da requisição.
 *
 * Devolve `null` quando não há sessão autenticada. Quando há sessão mas o cookie
 * de contexto aponta para uma instituição à qual o usuário não pertence, o
 * `activeTenant` vem `null` — o chamador decide se redireciona ou mostra um
 * seletor. Nunca lançamos aqui: ausência de contexto é um estado normal para
 * páginas públicas.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  DEDUPLICAÇÃO POR REQUISIÇÃO RSC COM `React.cache` (FASE 89 · ADR-394)
 * ─────────────────────────────────────────────────────────────────────────────
 *  A FASE 75 eliminou a segunda chamada dentro do mesmo arquivo (de 2 + 2 para
 *  1 + 1 em cada componente), mas deixou registrado como ponto de atenção que
 *  `TenantLayout` e a página filha (`DashboardPage`, `SponsorAreaPage`, ou
 *  qualquer uma das 43+ páginas que chamam `requirePagePermission`) ainda
 *  resolviam `getRequestContext()` cada uma uma vez no mesmo render RSC (2 + 2
 *  no total da requisição HTTP — ou 3 + 3 em telas que também liam o contexto
 *  diretamente após a guarda).
 *
 *  Envelopar a leitura em `React.cache` (`readRequestContext`) faz com que, sob a
 *  condição `react-server` (Next.js App Router), a primeira chamada popule o
 *  `CacheNode` raiz (0 argumentos, `node.s = 1, node.v = promise`) no
 *  `AsyncLocalStorage` daquela requisição HTTP, e todas as chamadas subsequentes
 *  na mesma árvore RSC compartilhem a mesma Promise (1 sessão + 1 leitura de
 *  vínculos + 1 leitura de principal por render). Fora de `react-server`
 *  (Vitest, CLI, worker), `React.cache` no React 19 opera como pass-through sem
 *  estado global, preservando o isolamento de testes que alteram cookies/vínculos
 *  entre chamadas.
 */
const readRequestContext = cache(async (): Promise<RequestContext | null> => {
  const session = await auth.api.getSession({ headers: await authHeaders() });
  if (!session?.user) return null;

  const user: AuthenticatedUser = {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    image: session.user.image ?? null,
    publicHandle:
      (session.user as { publicHandle?: string | null }).publicHandle ?? null,
    emailVerified: session.user.emailVerified ?? false,
  };

  const memberships = await loadMemberships(user.id);

  const cookieStore = await cookies();
  /**
   * F188 · S21: a instituição da URL vence o cookie quando a pessoa tem vínculo ATIVO
   * nela. Um link direto para a outra instituição caía no seletor ("escolha a
   * instituição") sem trocar de contexto, embora a pessoa pudesse estar lá. O slug vem
   * do cabeçalho que o Proxy escreve (o de fora é descartado, ADR-589) e passa pela
   * mesma conferência de vínculo ativo de `pickActiveMembership`.
   */
  const urlSlug = await currentTenantSlug();
  const fromUrl = urlSlug ? pickActiveMembership(memberships, urlSlug) : null;
  const desiredSlug =
    fromUrl?.tenantSlug === urlSlug
      ? urlSlug
      : parseActiveTenant(cookieStore.get(ACTIVE_TENANT_COOKIE)?.value);

  /**
   * A escolha do vínculo ativo é a MESMA do fluxo de entrada (FASE 82 · fatia 2).
   *
   * Ela morava aqui e era copiada no adaptador de destino; duas cópias divergem no
   * primeiro ajuste e o login mandaria a pessoa para uma instituição enquanto a
   * casca renderizaria outra. O critério — cookie revalidado contra vínculos
   * ATIVOS, senão o MELHOR ATIVO (tipo → antiguidade → id, FASE 83) — vive em
   * `pickActiveMembership`.
   */
  const activeTenant = pickActiveMembership(memberships, desiredSlug);

  const principal = activeTenant
    ? await loadPrincipal(user.id, activeTenant.tenantId, activeTenant.status)
    : null;

  return {
    user,
    memberships,
    activeTenant,
    principal,
    sessionId: session.session.id,
  };
});

export async function getRequestContext(): Promise<RequestContext | null> {
  return readRequestContext();
}

/** Cabeçalhos da requisição atual, para o Better Auth. */
async function authHeaders(): Promise<Headers> {
  const { headers } = await import('next/headers');
  return headers();
}

/**
 * Sessão conferida no BANCO, sem o cookie em cache (FASE 169 · ADR-591).
 *
 * O cache de 5 minutos existe para a leitura de páginas (`getRequestContext`). Uma
 * escrita não pode usá-lo: quem encerra "todos os dispositivos" depois de perder o
 * celular espera que o celular pare de agir AGORA. Custa uma consulta por ação.
 *
 * São duas leituras de propósito. A primeira mantém a renovação da sessão (grava cookie
 * só quando o cache venceu). A segunda confere no banco SEM gravar cookie: o Next refaz a
 * página depois de toda action que grava um, e o retorno da action sumia da tela.
 */
async function readFreshSession() {
  const headers = await authHeaders();
  const cached = await auth.api.getSession({ headers });
  if (!cached) return null;

  return auth.api.getSession({ headers, query: { disableCookieCache: true, disableRefresh: true } });
}

/** A pessoa e a sessão dela, conferidas no banco: para o que fica preso à sessão. */
export async function getAuthenticatedSession(): Promise<{ userId: string; sessionId: string } | null> {
  const session = await readFreshSession();

  return session ? { userId: session.user.id, sessionId: session.session.id } : null;
}

/**
 * Variante leve: só o usuário autenticado, sem carregar vínculos.
 * Use em rotas que não dependem de tenancy (perfil global, logout).
 */
export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const session = await readFreshSession();
  if (!session?.user) return null;

  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    image: session.user.image ?? null,
    publicHandle:
      (session.user as { publicHandle?: string | null }).publicHandle ?? null,
    emailVerified: session.user.emailVerified ?? false,
  };
}
