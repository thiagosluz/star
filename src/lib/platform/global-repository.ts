/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  INFRAESTRUTURA — Repositório global (fora da RLS)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  ESTE É O ÚNICO MÓDULO QUE LÊ DADOS DE VÁRIAS INSTITUIÇÕES
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Ele existe porque duas necessidades da FASE 9 são, por natureza, globais:
 *
 *    1. GOVERNANÇA — provisionar, medir e suspender instituições. Não há contexto
 *       de tenant em que essa operação caiba: ela é sobre os tenants.
 *    2. DIRETÓRIO PÚBLICO — contar eventos abertos de todas as instituições. Com
 *       contexto de uma instituição, o `COUNT` das outras seria zero.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  COMO ISSO NÃO VIROU UM BURACO DE ISOLAMENTO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  • A conexão usada é a ADMINISTRATIVA (`adminPrisma`), que é a role dona do
 *    schema. Ela **não** é usada por nenhum outro caminho da aplicação: o runtime
 *    continua na role `eventflow_app`, sujeita a RLS, com o contexto por transação.
 *  • Toda consulta daqui declara os campos que devolve, e nenhum deles é dado
 *    pessoal de participante: o diretório expõe o que a instituição escolheu
 *    publicar, e as métricas são CONTAGENS.
 *  • A autorização não vem desta camada: quem chama já passou por
 *    `requirePlatformPermission`. Aqui só se lê o que a governança precisa.
 *
 *  O contrato de RLS (`db:verify` + `db:verify:isolation`) continua valendo para a
 *  role de RUNTIME — que é a que executa o tráfego das instituições.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { findMunicipality } from '@/domain/shared/brazil-locations';
import { parseBrazilState } from '@/domain/shared/brazil-states';
import { adminPrisma } from '@/lib/db/admin-client';
import { errorMessage } from '@/lib/db/prisma-errors';
import {
  PLATFORM_AUDIT_ENTITY_TYPES,
  countOpenEvents,
  type TenantPlan,
  type TenantStatus,
} from '@/domain/platform/platform-rules';
import type { EventCategoryKey } from '@/domain/events/event-category-rules';
import type { EventModalityValue } from '@/domain/events/event-modality-rules';
import type { LeadStatusKey, ValidatedLeadInput } from '@/domain/platform/lead-rules';
import type { PlatformMetricsSummary } from '@/domain/platform/platform-metrics-rules';
import type { PermissionChangeEntry } from '@/domain/platform/permission-change-rules';
import { asRecord } from '@/domain/shared/json-record';
import { logger } from '@/lib/observability/logger';

// ───────────────────────────────────────────────────────────────────────────────
//  Instituições
// ───────────────────────────────────────────────────────────────────────────────
export interface TenantAdminRow {
  id: string;
  slug: string;
  name: string;
  status: TenantStatus;
  plan: TenantPlan;
  customDomain: string | null;
  isPublic: boolean;
  description: string | null;
  /**
   * Campos do perfil público.
   *
   * Vêm na mesma projeção porque o formulário do painel precisa dos valores
   * ATUAIS: sem eles, salvar a descrição gravaria `null` por cima do logotipo e do
   * site — um campo em branco que apaga dado de outro campo é o tipo de defeito que
   * só aparece depois, na vitrine de alguém.
   */
  logoUrl: string | null;
  websiteUrl: string | null;
  coverImageUrl: string | null;
  segment: string | null;
  city: string | null;
  state: string | null;
  maxEvents: number;
  maxMembers: number;
  /**
   * Quota de armazenamento em bytes.
   *
   * `BigInt` porque a coluna é `bigint` — e porque converter para `number` aqui
   * esconderia a diferença em qualquer lugar que devesse lidar com ela. A tela é
   * que formata.
   */
  maxStorageBytes: bigint;
  createdAt: Date;
  suspendedAt: Date | null;
  suspensionReason: string | null;
  /**
   * Contadores denormalizados por consulta agregada (nunca N+1).
   *
   * `memberCount` é EQUIPE (`kind = MEMBER`), com o mesmo critério da quota do
   * plano; `participantCount` é o público de eventos e é informativo (FASE 14).
   */
  eventCount: number;
  memberCount: number;
  participantCount: number;
  certificateCount: number;
  lastActivityAt: Date | null;
}

export interface ListTenantsOptions {
  status?: TenantStatus | 'ALL';
  query?: string;
  limit?: number;
}

/**
 * Lista instituições com contadores agregados.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  COMO OS CONTADORES SÃO OBTIDOS SEM N+1
 * ─────────────────────────────────────────────────────────────────────────────
 *  Quatro consultas agregadas (`groupBy`) para os contadores, não uma por
 *  instituição: com 200 tenants, o caminho ingênuo faria 800 consultas. Os
 *  contadores são juntados em memória por `tenantId`.
 */
export async function listTenants(options: ListTenantsOptions = {}): Promise<TenantAdminRow[]> {
  const query = options.query?.trim();

  const tenants = await adminPrisma.tenant.findMany({
    where: {
      ...(options.status && options.status !== 'ALL' ? { status: options.status } : {}),
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: 'insensitive' as const } },
              { slug: { contains: query, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    },
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    take: Math.min(Math.max(1, options.limit ?? 100), 500),
    select: {
      id: true,
      slug: true,
      name: true,
      status: true,
      plan: true,
      customDomain: true,
      isPublic: true,
      description: true,
      logoUrl: true,
      websiteUrl: true,
      coverImageUrl: true,
      segment: true,
      city: true,
      state: true,
      maxEvents: true,
      maxMembers: true,
      maxStorageBytes: true,
      createdAt: true,
      suspendedAt: true,
      suspensionReason: true,
    },
  });

  return attachCounters(tenants);
}

/** Instituição pelo id, com os contadores — mesmo formato da listagem. */
export async function findTenantById(tenantId: string): Promise<TenantAdminRow | null> {
  const tenant = await adminPrisma.tenant.findUnique({
    where: { id: tenantId },
    select: {
      id: true,
      slug: true,
      name: true,
      status: true,
      plan: true,
      customDomain: true,
      isPublic: true,
      description: true,
      logoUrl: true,
      websiteUrl: true,
      coverImageUrl: true,
      segment: true,
      city: true,
      state: true,
      maxEvents: true,
      maxMembers: true,
      maxStorageBytes: true,
      createdAt: true,
      suspendedAt: true,
      suspensionReason: true,
    },
  });

  if (!tenant) return null;

  const [row] = await attachCounters([tenant]);
  return row ?? null;
}

type TenantProjection = {
  id: string;
  slug: string;
  name: string;
  status: TenantStatus;
  plan: TenantPlan;
  customDomain: string | null;
  isPublic: boolean;
  description: string | null;
  logoUrl: string | null;
  websiteUrl: string | null;
  coverImageUrl: string | null;
  segment: string | null;
  city: string | null;
  state: string | null;
  maxEvents: number;
  maxMembers: number;
  maxStorageBytes: bigint;
  createdAt: Date;
  suspendedAt: Date | null;
  suspensionReason: string | null;
};

/**
 * Junta os contadores às instituições já lidas.
 *
 * Existe porque `listTenants` e `findTenantById` precisam do MESMO formato de
 * linha: sem isso, o detalhe da instituição mostraria números diferentes dos da
 * listagem, e a divergência apareceria só na tela.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  MEMBROS E PARTICIPANTES SÃO CONTADOS SEPARADAMENTE (FASE 14)
 * ─────────────────────────────────────────────────────────────────────────────
 *  Desde a FASE 10 todo inscrito em evento aberto ganha vínculo ATIVO. Contar
 *  vínculos e chamar de "membros" fazia um evento de 300 pessoas aparecer como 300
 *  membros da instituição — e tornava a quota `maxMembers` impossível de aplicar.
 *  `memberCount` conta EQUIPE (`kind = MEMBER`), com o MESMO critério da quota
 *  (ativos + convidados: um convite pendente já reserva lugar no plano);
 *  `participantCount` conta o público, e é informativo.
 */
async function attachCounters(tenants: TenantProjection[]): Promise<TenantAdminRow[]> {
  const ids = tenants.map((tenant) => tenant.id);
  if (ids.length === 0) return [];

  const [events, members, participants, certificates, lastActivity] = await Promise.all([
    adminPrisma.event.groupBy({
      by: ['tenantId'],
      where: { tenantId: { in: ids }, deletedAt: null },
      _count: { _all: true },
    }),
    adminPrisma.userTenantProfile.groupBy({
      by: ['tenantId'],
      where: {
        tenantId: { in: ids },
        kind: 'MEMBER',
        status: { in: ['ACTIVE', 'INVITED'] },
        deletedAt: null,
      },
      _count: { _all: true },
    }),
    adminPrisma.userTenantProfile.groupBy({
      by: ['tenantId'],
      where: { tenantId: { in: ids }, kind: 'PARTICIPANT', deletedAt: null },
      _count: { _all: true },
    }),
    adminPrisma.certificate.groupBy({
      by: ['tenantId'],
      where: { tenantId: { in: ids }, status: 'ISSUED' },
      _count: { _all: true },
    }),
    adminPrisma.attendance.groupBy({
      by: ['tenantId'],
      where: { tenantId: { in: ids } },
      _max: { checkedInAt: true },
    }),
  ]);

  const eventCounts = new Map(events.map((row) => [row.tenantId, row._count._all]));
  const memberCounts = new Map(members.map((row) => [row.tenantId, row._count._all]));
  const participantCounts = new Map(participants.map((row) => [row.tenantId, row._count._all]));
  const certificateCounts = new Map(certificates.map((row) => [row.tenantId, row._count._all]));
  const activityDates = new Map(lastActivity.map((row) => [row.tenantId, row._max.checkedInAt]));

  return tenants.map((tenant) => ({
    ...tenant,
    eventCount: eventCounts.get(tenant.id) ?? 0,
    memberCount: memberCounts.get(tenant.id) ?? 0,
    participantCount: participantCounts.get(tenant.id) ?? 0,
    certificateCount: certificateCounts.get(tenant.id) ?? 0,
    lastActivityAt: activityDates.get(tenant.id) ?? null,
  }));
}

/**
 * Quantos MEMBROS a instituição tem — o número que a quota do plano consome.
 *
 * Mesmo critério do contador do painel: equipe ativa ou convidada. `SUSPENDED` e
 * `REMOVED` não ocupam lugar (a pessoa perdeu o acesso), e `PARTICIPANT` nunca
 * ocupa (ver `membership-rules.ts`).
 */
export async function countTenantMembers(tenantId: string): Promise<number> {
  return adminPrisma.userTenantProfile.count({
    where: {
      tenantId,
      kind: 'MEMBER',
      status: { in: ['ACTIVE', 'INVITED'] },
      deletedAt: null,
    },
  });
}

/** Quantos PARTICIPANTES (público de eventos) a instituição tem. */
export async function countTenantParticipants(tenantId: string): Promise<number> {
  return adminPrisma.userTenantProfile.count({
    where: { tenantId, kind: 'PARTICIPANT', deletedAt: null },
  });
}

/** Slug disponível? (`true` = já existe) */
export async function isSlugTakenGlobally(slug: string): Promise<boolean> {
  const found = await adminPrisma.tenant.findUnique({ where: { slug }, select: { id: true } });
  return Boolean(found);
}

/**
 * O mínimo para a página de bloqueio: nome, estado e motivo.
 *
 * Deliberadamente NÃO reutiliza `findTenantById`: aquela função carrega contadores
 * e membros, e a página de bloqueio é servida a quem não tem acesso a nada. Um
 * caminho enxuto aqui é também um caminho que não pode vazar contagem por engano.
 */
export async function findTenantNotice(slug: string): Promise<{
  id: string;
  slug: string;
  name: string;
  status: TenantStatus;
  suspensionReason: string | null;
} | null> {
  return adminPrisma.tenant.findUnique({
    where: { slug: slug.trim().toLowerCase() },
    select: { id: true, slug: true, name: true, status: true, suspensionReason: true },
  });
}

/** Domínio personalizado já usado? */
export async function isDomainTaken(customDomain: string): Promise<boolean> {
  const found = await adminPrisma.tenant.findUnique({
    where: { customDomain },
    select: { id: true },
  });
  return Boolean(found);
}

/** Usuário pelo e-mail (identidade global — a mesma pessoa em várias instituições). */
export async function findUserByEmail(
  email: string,
): Promise<{ id: string; name: string; email: string } | null> {
  return adminPrisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: { id: true, name: true, email: true },
  });
}

// ───────────────────────────────────────────────────────────────────────────────
//  Métricas da plataforma
// ───────────────────────────────────────────────────────────────────────────────
export interface PlatformMetrics {
  tenants: { total: number; active: number; suspended: number; pending: number; public: number };
  users: number;
  /** Vínculos de EQUIPE ativos (o que consome quota de plano). */
  memberships: number;
  /** Vínculos de PARTICIPANTE (público de eventos) — informativo, não consome quota. */
  participants: number;
  events: { total: number; open: number; ongoing: number };
  registrations: number;
  submissions: number;
  certificates: number;
  xpTransactions: number;
  generatedAt: Date;
}

/**
 * Métricas consolidadas da plataforma.
 *
 * São CONTAGENS, agregadas no banco. Nenhuma linha de dado pessoal sai daqui — um
 * painel de governança não precisa saber quem são as pessoas, só quantas são.
 */
export async function getPlatformMetrics(now: Date = new Date()): Promise<PlatformMetrics> {
  const [
    total,
    active,
    suspended,
    pending,
    isPublic,
    users,
    memberships,
    participants,
    events,
    openEvents,
    ongoingEvents,
    registrations,
    submissions,
    certificates,
    xpTransactions,
  ] = await Promise.all([
    adminPrisma.tenant.count(),
    adminPrisma.tenant.count({ where: { status: 'ACTIVE' } }),
    adminPrisma.tenant.count({ where: { status: 'SUSPENDED' } }),
    adminPrisma.tenant.count({ where: { status: 'PENDING' } }),
    adminPrisma.tenant.count({ where: { isPublic: true, status: 'ACTIVE' } }),
    adminPrisma.user.count(),
    adminPrisma.userTenantProfile.count({
      where: { kind: 'MEMBER', status: { in: ['ACTIVE', 'INVITED'] }, deletedAt: null },
    }),
    adminPrisma.userTenantProfile.count({ where: { kind: 'PARTICIPANT', deletedAt: null } }),
    adminPrisma.event.count({ where: { deletedAt: null } }),
    adminPrisma.event.count({
      where: { deletedAt: null, status: { in: ['PUBLISHED', 'REGISTRATION_OPEN'] }, startsAt: { gte: now } },
    }),
    adminPrisma.event.count({
      where: { deletedAt: null, status: 'IN_PROGRESS', endsAt: { gte: now } },
    }),
    adminPrisma.registration.count({ where: { deletedAt: null, status: { in: ['CONFIRMED', 'ATTENDED'] } } }),
    adminPrisma.submission.count({ where: { deletedAt: null } }),
    adminPrisma.certificate.count({ where: { status: 'ISSUED' } }),
    adminPrisma.xpTransaction.count(),
  ]);

  return {
    tenants: { total, active, suspended, pending, public: isPublic },
    users,
    memberships,
    participants,
    events: { total: events, open: openEvents, ongoing: ongoingEvents },
    registrations,
    submissions,
    certificates,
    xpTransactions,
    generatedAt: now,
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Diretório público (leitura agregada, sem contexto de instituição)
// ───────────────────────────────────────────────────────────────────────────────
export interface DirectoryTenantRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  logoUrl: string | null;
  websiteUrl: string | null;
  customDomain: string | null;
  coverImageUrl: string | null;
  segment: string | null;
  city: string | null;
  state: string | null;
  plan: TenantPlan;
  status: TenantStatus;
  isPublic: boolean;
}

/**
 * Instituições que a vitrine pode mostrar.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  ESTA CONSULTA NUNCA VEM DO CACHE — E ISSO É UMA DECISÃO DE CORREÇÃO
 * ─────────────────────────────────────────────────────────────────────────────
 *  `status` e `isPublic` decidem se a instituição aparece. Se viessem de um cache
 *  de cinco minutos, uma suspensão levaria até cinco minutos para sumir da
 *  vitrine — e uma suspensão que demora a valer não é uma suspensão.
 *
 *  O que é CARO (contar eventos abertos de todas as instituições) é que fica em
 *  cache, e ele é invalidado quando um evento é publicado ou uma instituição muda.
 *  A separação é a mesma de sempre: o dado que decide o acesso é lido na hora; o
 *  dado que enfeita pode esperar.
 *
 *  `description`, `logoUrl`, `websiteUrl`, `coverImageUrl`, `segment`, `city` e
 *  `state` são campos que a própria instituição escolheu publicar.
 */
export async function selectDirectoryTenants(): Promise<DirectoryTenantRow[]> {
  return adminPrisma.tenant.findMany({
    where: { status: 'ACTIVE', isPublic: true, deletedAt: null },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      logoUrl: true,
      websiteUrl: true,
      customDomain: true,
      coverImageUrl: true,
      segment: true,
      city: true,
      state: true,
      plan: true,
      status: true,
      isPublic: true,
    },
  });
}

/**
 * Eventos abertos por instituição — a consulta que a vitrine cacheia.
 *
 * UMA consulta para todas as instituições: com 200 instituições, o caminho ingênuo
 * faria 200. O agrupamento é feito em memória por `countOpenEvents` (domínio puro,
 * testado sem banco).
 */
export async function selectOpenEventCounts(
  now: Date = new Date(),
): Promise<Record<string, { openEventCount: number; nextEventStartsAt: Date | null }>> {
  const openEvents = await adminPrisma.event.findMany({
    where: {
      deletedAt: null,
      status: { in: ['PUBLISHED', 'REGISTRATION_OPEN'] },
      startsAt: { gte: now },
    },
    select: { tenantId: true, startsAt: true, status: true },
    take: 5_000,
  });

  const counts = countOpenEvents(openEvents, now);

  return Object.fromEntries(counts.entries());
}

// ───────────────────────────────────────────────────────────────────────────────
//  Auditoria de plataforma
// ───────────────────────────────────────────────────────────────────────────────
export interface PlatformAuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  changes: Record<string, unknown>;
  actorName: string | null;
  createdAt: Date;
}

/** Membros de uma instituição, com os papéis vigentes. */
export interface TenantMemberRow {
  userId: string;
  name: string;
  email: string;
  membershipStatus: string;
  kind: string;
  joinedAt: Date | null;
  lastAccessAt: Date | null;
  roles: { role: string; scope: string; expiresAt: Date | null }[];
}

/**
 * Membros de uma instituição com seus papéis.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  DEPOIS DA FASE 14 ISTO LISTA EQUIPE, NÃO VÍNCULOS (item I4)
 * ─────────────────────────────────────────────────────────────────────────────
 *  Filtrar por `kind = MEMBER` é o conserto do defeito registrado no levantamento:
 *  a lista de "quem responde pela instituição" exibia todo inscrito de evento
 *  aberto, porque a FASE 10 passou a criar vínculo ATIVO para participante. Quem se
 *  inscreve num evento não responde pela instituição — e a contagem separada de
 *  participantes (`countTenantParticipants`) mantém essa informação visível sem
 *  misturá-la com a equipe.
 *
 *  DUAS consultas, não uma por membro: a lista de vínculos e a de concessões
 *  vigentes, juntadas em memória. É o mesmo cuidado do diretório — a alternativa
 *  (buscar os papéis dentro do `map`) é o N+1 clássico, e ele só aparece quando a
 *  instituição cresce.
 */
export async function listTenantMembers(tenantId: string): Promise<TenantMemberRow[]> {
  const [memberships, assignments] = await Promise.all([
    adminPrisma.userTenantProfile.findMany({
      where: { tenantId, kind: 'MEMBER', deletedAt: null },
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
      take: 500,
      select: {
        userId: true,
        status: true,
        kind: true,
        joinedAt: true,
        lastAccessAt: true,
        user: { select: { name: true, email: true } },
      },
    }),
    adminPrisma.roleAssignment.findMany({
      where: {
        tenantId,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      select: { userId: true, role: true, scope: true, expiresAt: true },
    }),
  ]);

  const byUser = new Map<string, TenantMemberRow['roles']>();
  for (const assignment of assignments) {
    const list = byUser.get(assignment.userId) ?? [];
    list.push({ role: assignment.role, scope: assignment.scope, expiresAt: assignment.expiresAt });
    byUser.set(assignment.userId, list);
  }

  return memberships.map((membership) => ({
    userId: membership.userId,
    name: membership.user.name,
    email: membership.user.email,
    membershipStatus: membership.status,
    kind: membership.kind,
    joinedAt: membership.joinedAt,
    lastAccessAt: membership.lastAccessAt,
    roles: byUser.get(membership.userId) ?? [],
  }));
}

/**
 * Últimas ações de PLATAFORMA (`tenant_id` nulo).
 *
 * A gravação passa por `recordAudit` (uma única sanitização, um único lugar que
 * documenta o que nunca entra na trilha). A LEITURA precisa vir daqui: a policy
 * de RLS compara `tenant_id` com o contexto da transação, e nenhuma transação de
 * instituição enxerga as linhas nulas — inclusive as de plataforma.
 */
export async function listPlatformAudit(
  options: { limit?: number; entityId?: string } = {},
): Promise<PlatformAuditEntry[]> {
  try {
    const rows = await adminPrisma.auditLog.findMany({
      where: {
        tenantId: null,
        entityType: { in: [...PLATFORM_AUDIT_ENTITY_TYPES] },
        ...(options.entityId ? { entityId: options.entityId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(1, options.limit ?? 30), 200),
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        changes: true,
        createdAt: true,
        user: { select: { name: true } },
      },
    });

    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      changes: (row.changes as Record<string, unknown>) ?? {},
      actorName: row.user?.name ?? null,
      createdAt: row.createdAt,
    }));
  } catch (error) {
    logger.error(`[platform] falha ao listar auditoria: ${errorMessage(error)}`);
    return [];
  }
}

/**
 * As mudanças de papel da plataforma, com o NOME da pessoa e da instituição (FASE 201).
 *
 * Filtra pela ação na consulta: antes a tela lia 20 registros de qualquer tipo e escolhia
 * as permissões entre eles, e bastavam 20 edições para a lista aparecer vazia.
 */
export async function listPermissionChanges(limit = 50): Promise<PermissionChangeEntry[]> {
  try {
    const rows = await adminPrisma.auditLog.findMany({
      where: {
        tenantId: null,
        action: 'PERMISSION_CHANGE',
        entityType: { in: [...PLATFORM_AUDIT_ENTITY_TYPES] },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(1, limit), 200),
      select: {
        id: true,
        entityId: true,
        changes: true,
        createdAt: true,
        user: { select: { name: true } },
      },
    });

    const parsed = rows.map((row) => {
      const changes = asRecord(row.changes);
      const slug = asRecord(changes.tenant).to;
      return { ...row, changes, slug: typeof slug === 'string' ? slug : null };
    });

    const personIds = [...new Set(parsed.flatMap((row) => (row.entityId ? [row.entityId] : [])))];
    const slugs = [...new Set(parsed.flatMap((row) => (row.slug ? [row.slug] : [])))];

    const [people, tenants] = await Promise.all([
      personIds.length === 0
        ? []
        : adminPrisma.user.findMany({
            where: { id: { in: personIds }, deletedAt: null },
            select: { id: true, name: true },
          }),
      slugs.length === 0
        ? []
        : adminPrisma.tenant.findMany({
            where: { slug: { in: slugs } },
            select: { slug: true, name: true },
          }),
    ]);

    const personName = new Map(people.map((person) => [person.id, person.name]));
    const tenantName = new Map(tenants.map((tenant) => [tenant.slug, tenant.name]));

    return parsed.map((row) => ({
      id: row.id,
      personName: row.entityId ? (personName.get(row.entityId) ?? null) : null,
      tenantName: row.slug ? (tenantName.get(row.slug) ?? row.slug) : null,
      actorName: row.user?.name ?? null,
      changes: row.changes,
      createdAt: row.createdAt,
    }));
  } catch (error) {
    logger.error(`[platform] falha ao listar mudanças de permissão: ${errorMessage(error)}`);
    return [];
  }
}

// ───────────────────────────────────────────────────────────────────────────────
//  Busca Pública Global de Eventos (FASE 71 · ADR-350 / ADR-352 / R1)
// ───────────────────────────────────────────────────────────────────────────────

export interface PublicEventCardRow {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  coverImageUrl: string | null;
  coverFocalX: number;
  coverFocalY: number;
  modality: EventModalityValue;
  category: EventCategoryKey | null;
  city: string | null;
  state: string | null;
  startsAt: Date;
  endsAt: Date;
  registrationClosesAt: Date | null;
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  tenantLogoUrl: string | null;
}

export interface SearchPublicEventsOptions {
  query?: string;
  category?: string;
  modality?: string;
  city?: string;
  state?: string;
  period?: 'upcoming' | 'all' | 'this_week' | 'this_month' | 'past';
  tenantSlug?: string;
  page?: number;
  pageSize?: number;
}

export interface PublicEventsSearchResult {
  items: PublicEventCardRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * Consulta pública global de eventos com projeção ESTRITA contra vazamento de onlineUrl (R1).
 */
export async function searchPublicEvents(
  options: SearchPublicEventsOptions = {},
): Promise<PublicEventsSearchResult> {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(Math.max(1, options.pageSize ?? 12), 48);
  const skip = (page - 1) * pageSize;

  const now = new Date();
  const period = options.period ?? 'upcoming';

  const where: Record<string, unknown> = {
    deletedAt: null,
    tenant: {
      status: 'ACTIVE',
      isPublic: true,
      deletedAt: null,
      ...(options.tenantSlug ? { slug: options.tenantSlug } : {}),
    },
  };

  // Filtro de status e data por período
  if (period === 'upcoming') {
    where.status = { in: ['PUBLISHED', 'REGISTRATION_OPEN', 'IN_PROGRESS'] };
    where.endsAt = { gte: now };
  } else if (period === 'this_week') {
    where.status = { in: ['PUBLISHED', 'REGISTRATION_OPEN', 'IN_PROGRESS'] };
    const endOfWeek = new Date(now);
    endOfWeek.setDate(now.getDate() + (7 - now.getDay()));
    endOfWeek.setHours(23, 59, 59, 999);
    where.startsAt = { gte: now, lte: endOfWeek };
  } else if (period === 'this_month') {
    where.status = { in: ['PUBLISHED', 'REGISTRATION_OPEN', 'IN_PROGRESS'] };
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    where.startsAt = { gte: now, lte: endOfMonth };
  } else if (period === 'past') {
    where.endsAt = { lt: now };
    where.status = { in: ['FINISHED', 'PUBLISHED', 'REGISTRATION_CLOSED'] };
  } else if (period === 'all') {
    where.status = { in: ['PUBLISHED', 'REGISTRATION_OPEN', 'IN_PROGRESS', 'FINISHED'] };
  }

  // Filtro de categoria
  if (options.category && options.category.trim().length > 0) {
    where.category = options.category.trim();
  }

  // Filtro de modalidade
  if (options.modality && ['IN_PERSON', 'ONLINE', 'HYBRID'].includes(options.modality.trim())) {
    where.modality = options.modality.trim();
  }

  /**
   * Filtro por cidade / estado (F187 · ADR-669).
   *
   * O estado digitado vira a SIGLA ("Goiás" e "go" filtram GO). Com estado e cidade
   * reconhecidos, compara-se o CÓDIGO do IBGE — acento e caixa deixam de importar. O
   * evento gravado antes da fase, ainda sem código, entra pelo nome oficial, até a
   * rotina `locations:normalize` passar por ele. Cidade sem estado (ou fora da lista)
   * continua a busca por trecho de antes.
   */
  const stateFilter = options.state?.trim() || null;
  const filterUf = parseBrazilState(stateFilter);
  if (stateFilter) {
    where.state = { equals: filterUf ?? stateFilter, mode: 'insensitive' };
  }
  const cityFilter = options.city?.trim() || null;
  if (cityFilter) {
    const municipality = filterUf ? findMunicipality(filterUf, cityFilter) : null;
    where.AND = [
      municipality
        ? {
            OR: [
              { cityIbgeCode: municipality.code },
              { cityIbgeCode: null, city: { equals: municipality.name, mode: 'insensitive' } },
            ],
          }
        : { city: { contains: cityFilter, mode: 'insensitive' } },
    ];
  }

  // Busca textual
  if (options.query && options.query.trim().length > 0) {
    const q = options.query.trim();
    where.OR = [
      { title: { contains: q, mode: 'insensitive' } },
      { summary: { contains: q, mode: 'insensitive' } },
      { city: { contains: q, mode: 'insensitive' } },
      { tenant: { name: { contains: q, mode: 'insensitive' } } },
    ];
  }

  const [events, total] = await Promise.all([
    adminPrisma.event.findMany({
      where,
      orderBy: period === 'past' ? { endsAt: 'desc' } : { startsAt: 'asc' },
      skip,
      take: pageSize,
      select: {
        id: true,
        slug: true,
        title: true,
        summary: true,
        coverImageUrl: true,
        coverFocalX: true,
        coverFocalY: true,
        modality: true,
        category: true,
        city: true,
        state: true,
        startsAt: true,
        endsAt: true,
        registrationClosesAt: true,
        tenant: {
          select: {
            id: true,
            slug: true,
            name: true,
            logoUrl: true,
          },
        },
      },
    }),
    adminPrisma.event.count({ where }),
  ]);

  const items: PublicEventCardRow[] = events.map((ev) => ({
    id: ev.id,
    slug: ev.slug,
    title: ev.title,
    summary: ev.summary,
    coverImageUrl: ev.coverImageUrl,
    coverFocalX: ev.coverFocalX,
    coverFocalY: ev.coverFocalY,
    modality: ev.modality as EventModalityValue,
    category: (ev.category as EventCategoryKey) ?? null,
    city: ev.city,
    state: ev.state,
    startsAt: ev.startsAt,
    endsAt: ev.endsAt,
    registrationClosesAt: ev.registrationClosesAt,
    tenantId: ev.tenant.id,
    tenantSlug: ev.tenant.slug,
    tenantName: ev.tenant.name,
    tenantLogoUrl: ev.tenant.logoUrl,
  }));

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/**
 * Eventos em destaque para a Landing Page (próximos eventos publicados com capa/destaque).
 */
export async function getFeaturedPublicEvents(limit: number = 6): Promise<PublicEventCardRow[]> {
  const result = await searchPublicEvents({
    period: 'upcoming',
    pageSize: limit,
  });
  return result.items;
}

// ───────────────────────────────────────────────────────────────────────────────
//  Métricas Públicas Agregadas (FASE 71 · ADR-352)
// ───────────────────────────────────────────────────────────────────────────────

export async function getPlatformPublicMetrics(): Promise<PlatformMetricsSummary> {
  const [totalTenants, totalEvents, totalRegistrations, totalCertificates] = await Promise.all([
    adminPrisma.tenant.count({
      where: { status: 'ACTIVE', deletedAt: null },
    }),
    adminPrisma.event.count({
      where: {
        deletedAt: null,
        status: { in: ['PUBLISHED', 'REGISTRATION_OPEN', 'IN_PROGRESS', 'FINISHED'] },
      },
    }),
    adminPrisma.registration.count({
      where: {
        status: { in: ['CONFIRMED', 'ATTENDED'] },
        origin: 'INDIVIDUAL',
      },
    }),
    adminPrisma.certificate.count(),
  ]);

  return {
    totalTenants,
    totalEvents,
    totalRegistrations,
    totalCertificates,
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Leads Institucionais (FASE 71 · ADR-353 / Tabela de Plataforma)
// ───────────────────────────────────────────────────────────────────────────────

export async function insertInstitutionLead(
  data: ValidatedLeadInput,
): Promise<{ ok: true; id: string } | { ok: false; code: string; message: string }> {
  try {
    const lead = await adminPrisma.institutionLead.create({
      data: {
        name: data.name,
        email: data.email,
        organization: data.organization,
        roleInOrg: data.roleInOrg,
        phone: data.phone,
        estimatedEventsPerYear: data.estimatedEventsPerYear,
        message: data.message,
        status: 'OPEN',
      },
      select: { id: true },
    });
    return { ok: true, id: lead.id };
  } catch (error) {
    return { ok: false, code: 'DB_ERROR', message: errorMessage(error) };
  }
}

export interface ListInstitutionLeadsOptions {
  status?: LeadStatusKey | 'ALL';
  query?: string;
  page?: number;
  pageSize?: number;
}

export async function listInstitutionLeads(options: ListInstitutionLeadsOptions = {}) {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(Math.max(1, options.pageSize ?? 20), 100);
  const skip = (page - 1) * pageSize;

  const where: Record<string, unknown> = {};
  if (options.status && options.status !== 'ALL') {
    where.status = options.status;
  }
  if (options.query && options.query.trim().length > 0) {
    const q = options.query.trim();
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { email: { contains: q, mode: 'insensitive' } },
      { organization: { contains: q, mode: 'insensitive' } },
    ];
  }

  const [items, total] = await Promise.all([
    adminPrisma.institutionLead.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: pageSize,
    }),
    adminPrisma.institutionLead.count({ where }),
  ]);

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getInstitutionLeadById(id: string) {
  return adminPrisma.institutionLead.findUnique({
    where: { id },
  });
}

export async function updateInstitutionLeadStatus(
  id: string,
  patch: { status?: LeadStatusKey; internalNotes?: string },
) {
  return adminPrisma.institutionLead.update({
    where: { id },
    data: {
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.internalNotes !== undefined ? { internalNotes: patch.internalNotes } : {}),
    },
  });
}

