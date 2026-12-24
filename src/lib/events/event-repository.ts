/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CAMADA DE APLICAÇÃO — Leitura de instituições (contexto público)
 *
 *  As páginas públicas (landing page do evento, listagem, detalhe de atividade)
 *  são acessadas por visitantes ANÔNIMOS. Ainda assim as consultas de domínio
 *  rodam sob RLS, com o tenant resolvido pelo Proxy — nada de abrir exceção.
 *
 *  A única consulta que usa a conexão admin é a resolução slug→id, porque é
 *  justamente ela que descobre em qual contexto estamos (`tenants` é global).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { cache } from 'react';

import type { Prisma } from '@/generated/prisma/client';
import { adminPrisma } from '@/lib/db/admin-client';
import { readTenant } from '@/lib/db/read-batch';
import { withTenant } from '@/lib/db/tenant-client';
import {
  PUBLIC_EVENT_CACHE_TTL_SECONDS,
  isWallClockNow,
} from '@/domain/cache/public-cache-rules';
import { getOrSetVersionedPublicCache } from '@/lib/cache/public-read-cache';
import { resolveTheme, type ResolvedEventTheme } from '@/domain/events/landing-page';
import { paginationWindow, type PaginationWindow } from '@/domain/platform/pagination-rules';
import {
  deriveEventStatus,
  PUBLICLY_VISIBLE_EVENT_STATUSES,
  effectiveActivityCapacity,
  type ActivityStatus,
  type EventStatus,
} from '@/domain/events/event-rules';
import { remainingSeats } from '@/domain/events/registration-rules';
import { readEventRegistrationPolicy } from '@/domain/events/public-registration-rules';
import {
  readRegistrationForm,
  type RegistrationFormField,
} from '@/domain/events/registration-form-spec-rules';
import {
  orderSpeakersForDisplay,
  readSocialLinks,
  type SocialLinks,
} from '@/domain/speakers/speaker-rules';
import { parseSponsorLogoScale, type SponsorLogoScale } from '@/domain/events/sponsor-rules';
import { buildPublicTeam, type PublicTeamCard } from '@/domain/events/team-rules';
import { orderTeamsForDisplay } from '@/domain/events/team-order-rules';
import { parseProfileAudiences } from '@/domain/profile/public-profile-rules';
import { readPublicContacts } from '@/domain/profile/public-contacts';

export interface TenantContext {
  tenantId: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  primaryColor: string | null;
  locale: string;
  timezone: string;
  /**
   * A apresentação do diretório (`Tenants.description`).
   *
   * ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE ELE ENTROU NA PROJEÇÃO (FASE 64 · fatia 2)
   * ─────────────────────────────────────────────────────────────────────────────
   *  A página pública da instituição usa esta coluna como a descrição de FALLBACK:
   *  quando o organizador publica a página sem escrever uma descrição própria, o
   *  visitante não vê um vazio — vê o que a própria instituição escreveu sobre si no
   *  diretório. É o comportamento que a fatia 1 já documentou no read model
   *  (`getPublicTenantPage` → `published.description ?? identity.description`), e sem
   *  a coluna aqui o fallback seria código morto: a tela leria `null` para sempre.
   *
   *  Uma coluna a mais numa consulta por chave primária; nenhum consumidor anterior
   *  muda de comportamento.
   */
  description: string | null;
}

/** Resolve o contexto da instituição pelo slug (deduplicado por requisição via `React.cache`). */
const loadTenantContext = cache(async (slug: string): Promise<TenantContext | null> => {
  const tenant = await adminPrisma.tenant.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      name: true,
      logoUrl: true,
      primaryColor: true,
      locale: true,
      timezone: true,
      description: true,
      status: true,
    },
  });

  if (!tenant || tenant.status !== 'ACTIVE') return null;

  return {
    tenantId: tenant.id,
    slug: tenant.slug,
    name: tenant.name,
    logoUrl: tenant.logoUrl,
    primaryColor: tenant.primaryColor,
    locale: tenant.locale,
    timezone: tenant.timezone,
    description: tenant.description,
  };
});

export async function getTenantContext(slug: string): Promise<TenantContext | null> {
  return loadTenantContext(slug);
}

// ───────────────────────────────────────────────────────────────────────────────
//  Eventos públicos
// ───────────────────────────────────────────────────────────────────────────────
/** Status visíveis publicamente. Rascunho e arquivado não aparecem. */
/**
 * Os status em que um evento aparece publicamente — a lista do DOMÍNIO, importada.
 *
 * Era uma cópia idêntica da lista do domínio, e a tela ainda filtrava pela do domínio
 * DEPOIS de o banco filtrar por esta: as duas concordavam por sorte de manutenção. Com a
 * paginação no SQL (FASE 56 · dívida E2), uma divergência passaria a mentir na contagem.
 */
const PUBLIC_EVENT_STATUSES = PUBLICLY_VISIBLE_EVENT_STATUSES;

/** O que a programação pública mostra — e, por isso, o que o cartão do evento conta (F188). */
export const PUBLIC_PROGRAM_ACTIVITY_WHERE = { deletedAt: null, status: { not: 'DRAFT' as const } };

export interface PublicEventSummary {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  summary: string | null;
  status: EventStatus;
  modality: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  city: string | null;
  state: string | null;
  venueName: string | null;
  coverImageUrl: string | null;
  primaryColor: string | null;
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
  capacity: number | null;
  confirmedCount: number;
  /** Vagas restantes do evento. `null` = ilimitado. */
  remainingSeats: number | null;
  activityCount: number;
}

/** Lista os eventos publicamente visíveis da instituição. */
export interface PublicEventsPage {
  events: PublicEventSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
}

const PUBLIC_EVENT_SELECT = {
  id: true,
  slug: true,
  title: true,
  subtitle: true,
  summary: true,
  status: true,
  modality: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
  city: true,
  state: true,
  venueName: true,
  coverImageUrl: true,
  primaryColor: true,
  registrationOpensAt: true,
  registrationClosesAt: true,
  capacity: true,
  confirmedCount: true,
  // F188 · S3: a MESMA régua da programação pública (abaixo, em `activities`). Sem o
  // filtro, a atividade excluída e o rascunho contavam: o cartão dizia "5 atividades"
  // e a página do evento listava 4.
  _count: { select: { activities: { where: PUBLIC_PROGRAM_ACTIVITY_WHERE } } },
} satisfies Prisma.EventSelect;

type PublicEventRow = Prisma.EventGetPayload<{ select: typeof PUBLIC_EVENT_SELECT }>;

function toPublicEventsPage(rows: readonly PublicEventRow[], window: PaginationWindow): PublicEventsPage {
  return {
    events: rows.map((event) => ({
      id: event.id,
      slug: event.slug,
      title: event.title,
      subtitle: event.subtitle,
      summary: event.summary,
      status: event.status as EventStatus,
      modality: event.modality,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      timezone: event.timezone,
      city: event.city,
      state: event.state,
      venueName: event.venueName,
      coverImageUrl: event.coverImageUrl,
      primaryColor: event.primaryColor,
      registrationOpensAt: event.registrationOpensAt,
      registrationClosesAt: event.registrationClosesAt,
      capacity: event.capacity,
      confirmedCount: event.confirmedCount,
      remainingSeats: remainingSeats(event.capacity, event.confirmedCount),
      activityCount: event._count.activities,
    })),
    total: window.total,
    page: window.page,
    pageSize: window.pageSize,
    totalPages: window.totalPages,
    hasPrev: window.hasPrev,
    hasNext: window.hasNext,
  };
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  OS EVENTOS PÚBLICOS, EM PÁGINA (FASE 56 · dívida E2)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE A PÁGINA VEM DO BANCO, E NÃO DE UM `filter` NA TELA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A tela listava TUDO e desenhava uma dúzia: com mil eventos publicados, cada visita
 *  lia mil linhas — cada uma com a contagem de atividades por evento — para mostrar
 *  doze. Paginar depois de ler não resolve: o custo está na LEITURA.
 *
 *  Aqui o `skip`/`take` vão para o SQL, e a contagem sai na MESMA transação: o total que
 *  a tela anuncia e a página que ela desenha não podem divergir por causa de uma
 *  inscrição que entrou no meio.
 *
 *  O filtro de visibilidade é o do DOMÍNIO (`PUBLICLY_VISIBLE_EVENT_STATUSES`) — o
 *  mesmo que `isPubliclyVisible` consulta. Enquanto eram duas listas, a tela escondia
 *  depois o que o banco já tinha contado; com paginação, isso viraria página pela
 *  metade.
 */
export async function listPublicEvents(
  tenantId: string,
  options: { page?: unknown; pageSize?: unknown } = {},
): Promise<PublicEventsPage> {
  const result = await withTenant(tenantId, async (tx) => {
    const where = {
      status: { in: [...PUBLIC_EVENT_STATUSES] },
      deletedAt: null,
    };

    const total = await tx.event.count({ where });

    const window = paginationWindow({
      page: options.page,
      pageSize: options.pageSize,
      total,
    });

    const events = await tx.event.findMany({
      where,
      orderBy: { startsAt: 'asc' },
      skip: window.skip,
      take: window.take,
      select: PUBLIC_EVENT_SELECT,
    });

    return { events, window };
  });

  return toPublicEventsPage(result.events, result.window);
}

/**
 * Os mesmos eventos públicos, na ordem que serve a quem abre o APLICATIVO.
 *
 * A vitrine do site ordena por data, do mais antigo ao mais novo, e tem botão de próxima
 * página. O app mostra só a primeira: numa instituição com anos de eventos encerrados, o
 * evento de hoje não aparecia. Aqui vêm primeiro os que ainda não terminaram, e entre eles
 * os da própria pessoa; os encerrados ficam por último, do mais recente ao mais antigo.
 *
 * São quatro grupos consultados em sequência, e não um `ORDER BY` calculado, porque o
 * Prisma não ordena por expressão. Só vão ao banco os grupos que a página alcança.
 */
export async function listPublicEventsForParticipant(
  tenantId: string,
  options: {
    registeredEventIds: readonly string[];
    page?: unknown;
    pageSize?: unknown;
    now?: Date;
  },
): Promise<PublicEventsPage> {
  const now = options.now ?? new Date();
  const mine = [...new Set(options.registeredEventIds)];

  const visible = { status: { in: [...PUBLIC_EVENT_STATUSES] }, deletedAt: null };
  const current: Prisma.EventWhereInput = { endsAt: { gte: now }, NOT: { status: 'FINISHED' } };
  const past: Prisma.EventWhereInput = { OR: [{ endsAt: { lt: now } }, { status: 'FINISHED' }] };

  const groups: { where: Prisma.EventWhereInput; direction: 'asc' | 'desc' }[] = [
    { where: { AND: [visible, current, { id: { in: mine } }] }, direction: 'asc' },
    { where: { AND: [visible, current, { id: { notIn: mine } }] }, direction: 'asc' },
    { where: { AND: [visible, past, { id: { in: mine } }] }, direction: 'desc' },
    { where: { AND: [visible, past, { id: { notIn: mine } }] }, direction: 'desc' },
  ];

  const result = await withTenant(tenantId, async (tx) => {
    const counts: number[] = [];
    for (const group of groups) counts.push(await tx.event.count({ where: group.where }));

    const window = paginationWindow({
      page: options.page,
      pageSize: options.pageSize,
      total: counts.reduce((sum, count) => sum + count, 0),
    });

    const events: PublicEventRow[] = [];
    let skip = window.skip;
    for (const [index, group] of groups.entries()) {
      const take = window.take - events.length;
      const count = counts[index] ?? 0;
      if (take > 0 && skip < count) {
        events.push(
          ...(await tx.event.findMany({
            where: group.where,
            // O `id` desempata: sem ele, dois eventos no mesmo horário trocam de página.
            orderBy: [{ startsAt: group.direction }, { id: 'asc' }],
            skip,
            take,
            select: PUBLIC_EVENT_SELECT,
          })),
        );
      }
      skip = Math.max(0, skip - count);
    }

    return { events, window };
  });

  return toPublicEventsPage(result.events, result.window);
}

export interface PublicActivitySummary {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  type: string;
  status: ActivityStatus;
  modality: string;
  startsAt: Date;
  endsAt: Date;
  workloadMinutes: number;
  roomName: string | null;
  /**
   * Endereço da SALA ONLINE da atividade (FASE 68).
   *
   * Viaja na projeção pública porque é do SERVIDOR para o renderizador: quem decide
   * se ele é desenhado é `applyOnlineRoomVisibility` (`online-room-service.ts`), e
   * para quem não tem lugar na sala ele chega aqui como `null`. O endereço NUNCA é
   * escondido por CSS, nunca entra em metadados, nunca entra no `.ics` e nunca
   * atravessa uma fronteira de Client Component.
   */
  onlineUrl: string | null;
  /**
   * LIMITE EFETIVO de vagas: o menor entre o que a atividade declara e o que a SALA
   * comporta (revisão da FASE 3). É este número que a página pública anuncia, porque
   * é ele que o servidor vai aplicar na reserva da vaga.
   */
  capacity: number | null;
  /** Teto da sala (`null` = a sala não declara limite) — para a página explicar. */
  roomCapacity: number | null;
  confirmedCount: number;
  waitlistEnabled: boolean;
  waitlistCount: number;
  remainingSeats: number | null;
  checkInEnabled: boolean;
  isFeatured: boolean;
  /**
   * A atividade exige inscrição individual? (revisão da FASE 3)
   *
   * `false` = ABERTA: a página não oferece formulário, e a pessoa entra nela pela
   * inscrição no evento. A tela precisa do dado para não prometer uma inscrição que
   * o servidor recusa.
   */
  requiresRegistration: boolean;
  tags: string[];
  /** Nomes para exibição em texto (compatibilidade com a agenda). */
  speakerNames: string[];
  /**
   * Palestrantes com PERFIL (FASE 25) — foto, bio, papel e link para a ficha.
   *
   * Vazio em atividade sem perfil vinculado; nesse caso `speakerNames` continua
   * sendo a única fonte e a ficha mostra só os nomes, como antes.
   */
  speakers: PublicSpeakerRef[];
  /**
   * Materiais PÚBLICOS da atividade.
   *
   * Só os abertos: a lista da landing page não conhece o visitante. Materiais de
   * inscritos são resolvidos na página da atividade, que sabe QUEM está olhando
   * (`listActivityMaterials` com o `viewer` real).
   */
  materials: PublicMaterialRef[];
}

/** Palestrante como a página pública o mostra. */
export interface PublicSpeakerRef {
  id: string;
  name: string;
  roleTitle: string | null;
  avatarUrl: string | null;
  institution: string | null;
  isKeynote: boolean;
}

/** Material público de uma atividade. */
export interface PublicMaterialRef {
  id: string;
  title: string;
  kind: string;
  isFile: boolean;
  fileName: string | null;
  sizeBytes: number | null;
  externalUrl: string | null;
}

/**
 * Palestrante com perfil completo, como a vitrine e a ficha individual mostram.
 *
 * Só o que é PÚBLICO sai daqui: nome, papel, bio, foto, instituição e redes. E-mail e
 * telefone nunca entram — são dado de contato da instituição, não da página.
 */
export interface PublicSpeakerDetail extends PublicSpeakerRef {
  bio: string | null;
  company: string | null;
  socialLinks: SocialLinks;
  /** Ordem declarada pela instituição para a vitrine (menor primeiro). */
  displayOrder: number;
  /** Atividades em que ele aparece (títulos, na ordem da agenda). */
  activities: { activityId: string; activitySlug: string; title: string; roleTitle: string | null }[];
  /** Primeiro horário em que fala — usado como desempate na ordenação da vitrine. */
  firstActivityAt: Date | null;
}

export interface PublicEventDetail extends PublicEventSummary {
  coverFocalX: number;
  coverFocalY: number;
  description: string | null;
  venueAddress: string | null;
  country: string | null;
  onlineUrl: string | null;
  logoUrl: string | null;
  theme: ResolvedEventTheme;
  themeIsValid: boolean;
  /**
   * A instituição restringiu a inscrição à própria comunidade? (FASE 12, item I3)
   *
   * Derivado de settings.registrationRequiresMembership — a página pública e o
   * formulário de inscrição precisam saber para não oferecer o que será recusado.
   */
  registrationRequiresMembership: boolean;
  /**
   * ─── OS CAMPOS QUE O ORGANIZADOR DECLAROU (FASE 70 · fatia 4) ────────────────
   *
   * Derivados de `settings.registrationForm` pelo leitor tolerante do domínio. Os
   * CAMPOS são públicos por natureza — são as perguntas que o participante responde
   * ao se inscrever, e a tela de inscrição precisa desenhá-los. O que NÃO é público é
   * o `settings` cru: ele guarda outras configurações do evento, e expor o objeto
   * inteiro faria qualquer chave futura sair no HTML sem ninguém decidir isso.
   *
   * A lista vazia é o caso normal (o evento que nunca montou formulário) e é o que
   * faz a tela cair no formulário de sempre.
   */
  registrationFormFields: readonly RegistrationFormField[];
  /**
   * O evento RECEBE trabalhos? (FASE 68)
   *
   * O bloco `TRACKS` precisa do fato para distinguir "não usa chamada" de "não
   * configurou a chamada": no primeiro caso ele sai do HTML, no segundo ele continua
   * mostrando os eixos temáticos SEM convidar a submeter.
   */
  usesCall: boolean;
  /** True somente quando o volume de Anais do evento está publicado (FASE 111). */
  hasPublishedProceedings: boolean;
  /**
   * Palestrantes do evento, para a vitrine (FASE 25).
   *
   * Derivados das ATIVIDADES visíveis — o mesmo princípio do bloco `SPEAKERS` desde a
   * FASE 17: não existe um segundo cadastro para a página pública. Quem fala em três
   * atividades aparece UMA vez, com as três.
   */
  speakers: PublicSpeakerDetail[];
  page: {
    id: string;
    title: string;
    /** Publicada por decisão explícita? (FASE 23 acrescentou o agendamento.) */
    isPublished: boolean;
    /** Data agendada para entrar no ar — `null` quando não há agendamento. */
    publishAt: Date | null;
    /** Data agendada para SAIR do ar (janela de exibição, FASE 24). */
    unpublishAt: Date | null;
    metaTitle: string | null;
    metaDescription: string | null;
    blocks: {
      id: string;
      type: string;
      content: unknown;
      style: unknown;
      displayOrder: number;
      isVisible: boolean;
    }[];
  } | null;
  activities: PublicActivitySummary[];
  /**
   * Trilhas ATIVAS da chamada de trabalhos.
   *
   * Existem aqui desde a FASE 17 para o bloco `TRACKS` da landing page: a página
   * precisa mostrar o que será aceito, e a contagem de submissões é o sinal de que
   * a chamada está viva. Nada de dado sensível — nome, descrição e cor.
   */
  tracks: {
    id: string;
    slug: string;
    name: string;
    description: string | null;
    color: string | null;
    submissionCount: number;
  }[];
  sponsors: {
    id: string;
    name: string;
    logoUrl: string | null;
    websiteUrl: string | null;
    /**
     * Cota do patrocinador. O `tierId` é o que permite o bloco `SPONSORS` mostrar
     * apenas uma cota (ex.: só os Diamantes) quando o organizador escolhe isso.
     */
    tierId: string | null;
    tierName: string | null;
    tierKey: string | null;
    /**
     * Vitrine da cota (FASE 41): a cor escolhida pelo organizador e o degrau da
     * logo. Vêm para a página pública junto do patrocinador porque é a COTA que
     * decide o desenho — o card tingido e o tamanho da marca são a hierarquia que
     * o patrocinador comprou, e não uma preferência de quem cadastrou a empresa.
     *
     * A escala chega já normalizada (`parseSponsorLogoScale` no mapper): valor
     * desconhecido no banco vira o degrau padrão em vez de virar ausência de
     * tamanho no HTML.
     */
    tierColor: string | null;
    tierLogoScale: SponsorLogoScale;
    tierDescription: string | null;
    displayOrder: number;
  }[];
  /**
   * As EQUIPES do evento, com os cartões já montados (FASE 45).
   *
   * Vem do bloco? Não: vem do EVENTO, como `speakers` e `tracks`. O bloco `TEAM`
   * escolhe o título, o texto de apoio e, se quiser, UMA equipe — o corpo é dado real,
   * lido na renderização (a mesma régua do bloco de agenda, ADR-168).
   */
  teams: {
    id: string;
    name: string;
    memberCount: number;
  }[];
  /**
   * A vitrine: um cartão por pessoa, já sem quem não autorizou foto nem contato.
   *
   * Montado no domínio (`buildPublicTeam`), não aqui — o repositório entrega os dados
   * e a matriz; quem decide o que sai é a regra pura, com teste próprio.
   */
  organizers: PublicTeamCard[];
}

/**
 * Detalhe completo do evento para a landing page pública.
 *
 * Retorna `null` quando o evento não existe OU não é público — a UI responde
 * 404 nos dois casos, sem revelar a existência de rascunhos.
 *
 * A página entra na consulta quando está PUBLICADA **ou** quando a data agendada já
 * passou (FASE 23, item E13). A decisão é do banco, no relógio do banco: sem
 * agendador, sem job, sem janela em que a campanha deveria estar no ar e não está.
 */
export async function getPublicEvent(
  tenantId: string,
  eventSlug: string,
  /**
   * Instante da leitura — opcional, e por isso a página não muda.
   *
   * A API pública (FASE 72) precisa que o status DERIVADO (`deriveEventStatus`) e
   * o `generatedAt` do envelope sejam o MESMO instante: se cada um usasse o seu
   * relógio, uma resposta poderia anunciar `REGISTRATION_OPEN` e um `generatedAt`
   * já depois do fechamento. O parâmetro é injetado pelo serviço da API; a página
   * continua chamando sem ele e usando o relógio do processo, como sempre.
   */
  options: { now?: Date } = {},
): Promise<PublicEventDetail | null> {
  const loader = () =>
    loadEventDetail(
      tenantId,
      {
        slug: eventSlug,
        status: { in: [...PUBLIC_EVENT_STATUSES] },
        deletedAt: null,
      },
      { now: options.now },
    );

  if (!isWallClockNow(options.now)) {
    return loader();
  }

  const { value } = await getOrSetVersionedPublicCache({
    namespace: 'public-event',
    scopeId: tenantId,
    suffix: `detail:${eventSlug}`,
    ttlSeconds: PUBLIC_EVENT_CACHE_TTL_SECONDS,
    loader,
    shouldCache: (detail) => detail !== null,
  });

  return value;
}

/**
 * Evento para a PRÉ-VISUALIZAÇÃO do rascunho (FASE 23, item E9).
 *
 * Duas diferenças em relação à leitura pública, e as duas são o ponto:
 *   • o evento é resolvido por ID e SEM filtro de status — o organizador
 *     pré-visualiza justamente o que ainda é rascunho;
 *   • a página vem mesmo despublicada (a pública exige `isPublished`).
 *
 * É leitura de ADMINISTRAÇÃO: quem chama é a rota de prévia, que exige
 * `page:manage`. Nada aqui pode ser exposto sem essa guarda.
 */
export async function getEventForPreview(
  tenantId: string,
  eventId: string,
): Promise<PublicEventDetail | null> {
  return loadEventDetail(
    tenantId,
    { id: eventId, deletedAt: null },
    { includeUnpublishedPage: true },
  );
}

/**
 * Leitura do detalhe do evento, com a mesma projeção para os dois consumidores.
 *
 * O mapeamento vive em UM lugar de propósito: a prévia existe para mostrar o que o
 * visitante verá, e duas projeções paralelas divergiriam — a prévia "quase certa" é
 * pior do que não ter prévia.
 */
async function loadEventDetail(
  tenantId: string,
  where: Record<string, unknown>,
  options: { includeUnpublishedPage?: boolean; now?: Date } = {},
): Promise<PublicEventDetail | null> {
  const now = options.now ?? new Date();

  const event = await readTenant(tenantId, (tx) =>
    tx.event.findFirst({
      where,
      select: {
        id: true,
        slug: true,
        title: true,
        subtitle: true,
        summary: true,
        description: true,
        status: true,
        modality: true,
        startsAt: true,
        endsAt: true,
        timezone: true,
        venueName: true,
        venueAddress: true,
        city: true,
        state: true,
        country: true,
        onlineUrl: true,
        coverImageUrl: true,
        coverFocalX: true,
        coverFocalY: true,
        logoUrl: true,
        primaryColor: true,
        registrationOpensAt: true,
        registrationClosesAt: true,
        usesCall: true,
        proceedingsVolume: { select: { status: true } },
        capacity: true,
        confirmedCount: true,
        theme: true,
        settings: true,
        activities: {
          where: PUBLIC_PROGRAM_ACTIVITY_WHERE,
          orderBy: { startsAt: 'asc' },
          select: {
            id: true,
            slug: true,
            title: true,
            description: true,
            type: true,
            status: true,
            modality: true,
            startsAt: true,
            endsAt: true,
            workloadMinutes: true,
            capacity: true,
            confirmedCount: true,
            waitlistEnabled: true,
            waitlistCount: true,
            checkInEnabled: true,
            isFeatured: true,
            /** Sala online da atividade (FASE 68) — a visibilidade é do chamador. */
            onlineUrl: true,
            /** `false` = aberta: quem se inscreveu no evento entra automaticamente. */
            requiresRegistration: true,
            tags: true,
            room: { select: { name: true, capacity: true } },
            speakers: {
              orderBy: { displayOrder: 'asc' },
              select: {
                isKeynote: true,
                roleTitle: true,
                guestName: true,
                user: { select: { name: true } },
                /**
                 * O PERFIL é a fonte do que aparece na página (FASE 25). O vínculo
                 * legado (`guestName`/`user.name`) segue no select como último
                 * recurso, para atividade cadastrada antes desta fase.
                 */
                speakerProfile: {
                  select: {
                    id: true,
                    name: true,
                    roleTitle: true,
                    bio: true,
                    avatarUrl: true,
                    institution: true,
                    company: true,
                    socialLinks: true,
                    displayOrder: true,
                    userId: true,
                    isPublic: true,
                    deletedAt: true,
                  },
                },
              },
            },
            /**
             * Materiais PÚBLICOS da atividade.
             *
             * A lista da landing page é montada para visitante ANÔNIMO (e para a
             * pré-visualização do organizador), então só o que é público entra aqui.
             * O material de inscritos é resolvido na página da atividade, com o
             * visitante real.
             */
            speakerMaterials: {
              where: { deletedAt: null, visibility: 'PUBLIC' },
              orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
              select: {
                id: true,
                title: true,
                kind: true,
                storageKey: true,
                fileName: true,
                sizeBytes: true,
                url: true,
              },
            },
          },
        },
        pages: {
          /**
           * Página do evento: DENTRO DA JANELA e já publicada.
           *
           * ─────────────────────────────────────────────────────────────────────
           *  A JANELA É DECIDIDA NA LEITURA (FASES 23 e 24)
           * ─────────────────────────────────────────────────────────────────────
           *  Entrar no ar (`publishAt <= now`) e sair do ar (`unpublishAt > now`)
           *  são comparados com o relógio do banco, sem agendador — a plataforma não
           *  tem scheduler, e um job que não roda falharia em silêncio justamente no
           *  dia que importa. Uma promoção vencida publicada é pior do que uma
           *  promoção atrasada.
           *
           *  As três condições, em português:
           *    (1) publicada por decisão explícita OU com data de entrada vencida;
           *    (2) sem data de entrada futura (agendada ainda não aparece);
           *    (3) sem data de término vencida.
           *
           *  A pré-visualização ignora tudo isso (`includeUnpublishedPage`), porque
           *  é justamente o estado atual que ela mostra.
           */
          where: options.includeUnpublishedPage
            ? { deletedAt: null }
            : {
                deletedAt: null,
                AND: [
                  { OR: [{ isPublished: true }, { publishAt: { lte: now } }] },
                  { OR: [{ publishAt: null }, { publishAt: { lte: now } }] },
                  { OR: [{ unpublishAt: null }, { unpublishAt: { gt: now } }] },
                ],
              },
          orderBy: [{ isHome: 'desc' }, { displayOrder: 'asc' }],
          take: 1,
          select: {
            id: true,
            title: true,
            isPublished: true,
            publishAt: true,
            unpublishAt: true,
            metaTitle: true,
            metaDescription: true,
            blocks: {
              select: {
                id: true,
                type: true,
                content: true,
                style: true,
                displayOrder: true,
                isVisible: true,
              },
            },
          },
        },
        sponsors: {
          where: { isActive: true, deletedAt: null },
          orderBy: { displayOrder: 'asc' },
          select: {
            id: true,
            name: true,
            logoUrl: true,
            websiteUrl: true,
            tierId: true,
            displayOrder: true,
            tier: {
              select: { name: true, key: true, rank: true, color: true, logoScale: true, description: true },
            },
          },
        },
        tracks: {
          where: { isActive: true, deletedAt: null },
          orderBy: { name: 'asc' },
          select: {
            id: true,
            slug: true,
            name: true,
            description: true,
            color: true,
            _count: { select: { submissions: true } },
          },
        },
        /**
         * EQUIPES do evento (FASE 45) — a MESMA lista que organiza as demandas
         * internas, lida aqui para a vitrine.
         *
         *  • só equipe ATIVA (equipe desativada é trabalho encerrado, não vitrine);
         *  • do vínculo vem o que é do EVENTO (a etiqueta é o nome da equipe, e o líder
         *    aparece primeiro); da pessoa vem o que é DELA — nome, foto e contatos —, e
         *    quem decide o que sai é a matriz de visibilidade do perfil (FASE 44).
         */
        eventTeams: {
          where: { isActive: true },
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            isActive: true,
            /**
             * A ordem manual da equipe (FASE 51 · dívida E63). Lida aqui e aplicada em
             * `buildPublicTeam` — o banco não ordena por ela porque zero significa
             * "sem opinião" e um `ORDER BY displayOrder` colocaria as equipes que
             * ninguém ordenou ANTES das ordenadas, que é o inverso do pedido.
             */
            displayOrder: true,
            members: {
              orderBy: [{ isLead: 'desc' }, { createdAt: 'asc' }],
              select: {
                userId: true,
                isLead: true,
                user: {
                  select: {
                    id: true,
                    name: true,
                    image: true,
                    email: true,
                    profileAudiences: true,
                    publicSocialLinks: true,
                    deletedAt: true,
                    /**
                     * O EFEITO da moderação da plataforma (FASE 56 · E62 → FASE 60 · E79).
                     *
                     *  É lido aqui, com o resto dos dados da pessoa, e entregue à regra pura
                     *  (`buildPublicTeam`), que é quem decide o que vira cartão. A vitrine do
                     *  evento passou a respeitar a ocultação pela MESMA fonte do perfil
                     *  público — sem isso, quem a moderação tirou do ar continuava nomeado
                     *  como equipe do evento (a dívida E79).
                     */
                    publicProfileHiddenAt: true,
                    /**
                     * O vínculo ativo com ESTA instituição.
                     *
                     *  É a guarda que a vitrine precisa e o quadro de demandas não: quem
                     *  foi removido da instituição (FASE 21) pode continuar na linha da
                     *  equipe — o vínculo de equipe do evento não é revogado junto —, e
                     *  sem esta checagem a página PÚBLICA continuaria exibindo o nome e a
                     *  foto de alguém que não trabalha mais aqui. RLS não ajuda: `user` é
                     *  global.
                     */
                    memberships: {
                      where: { tenantId, status: 'ACTIVE', deletedAt: null },
                      select: { id: true },
                    },                  },
                },
              },
            },
          },
        },
      },
    }),
  );

  if (!event) return null;

  const { theme, isValid: themeIsValid } = resolveTheme(event.theme);
  const page = event.pages[0] ?? null;

  // Patrocinadores: ordenados por rank da cota (Diamante antes de Ouro).
  const sponsors = [...event.sponsors]
    .sort((a, b) => {
      const rankA = a.tier?.rank ?? Number.MAX_SAFE_INTEGER;
      const rankB = b.tier?.rank ?? Number.MAX_SAFE_INTEGER;
      if (rankA !== rankB) return rankA - rankB;
      return a.displayOrder - b.displayOrder;
    })
    .map((sponsor) => ({
      id: sponsor.id,
      name: sponsor.name,
      logoUrl: sponsor.logoUrl,
      websiteUrl: sponsor.websiteUrl,
      tierId: sponsor.tierId,
      tierName: sponsor.tier?.name ?? null,
      tierKey: sponsor.tier?.key ?? null,
      tierColor: sponsor.tier?.color ?? null,
      tierLogoScale: parseSponsorLogoScale(sponsor.tier?.logoScale),
      tierDescription: sponsor.tier?.description ?? null,
      displayOrder: sponsor.displayOrder,
    }));

  const tracks = event.tracks.map((track) => ({
    id: track.id,
    slug: track.slug,
    name: track.name,
    description: track.description,
    color: track.color,
    submissionCount: track._count.submissions,
  }));

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  VITRINE: UM PALESTRANTE, UMA ENTRADA (FASE 25)
   * ─────────────────────────────────────────────────────────────────────────────
   *  Quem fala em três atividades aparece UMA vez, com as três — o mesmo
   *  agrupamento que o bloco `SPEAKERS` faz desde a FASE 17, agora com foto e bio.
   *
   *  Só entram perfis VISÍVEIS: um palestrante que pediu para sair da página
   *  (`isPublic = false`) continua na agenda como nome, porque a atividade precisa de
   *  quem a ministra — mas não ganha ficha nem aparece na vitrine.
   */
  const activities = event.activities.map((activity) => {
    const speakerRefs: PublicSpeakerRef[] = [];
    const names: string[] = [];

    for (const link of activity.speakers) {
      const profile = link.speakerProfile;
      const visible = profile !== null && profile.isPublic && profile.deletedAt === null;

      names.push(profile?.name ?? link.user?.name ?? link.guestName ?? 'Palestrante');

      if (visible && profile) {
        speakerRefs.push({
          id: profile.id,
          name: profile.name,
          roleTitle: link.roleTitle ?? profile.roleTitle ?? null,
          avatarUrl: profile.avatarUrl,
          institution: profile.institution,
          isKeynote: link.isKeynote,
        });
      }
    }

    return {
      id: activity.id,
      slug: activity.slug,
      title: activity.title,
      description: activity.description,
      type: activity.type,
      status: activity.status as ActivityStatus,
      modality: activity.modality,
      startsAt: activity.startsAt,
      endsAt: activity.endsAt,
      workloadMinutes: activity.workloadMinutes,
      roomName: activity.room?.name ?? null,
      /** O endereço da sala online da atividade (FASE 68) — ver a projeção. */
      onlineUrl: activity.onlineUrl,
      /**
       * A sala é o TETO do limite: anunciar "80 vagas" numa sala de 40 seria prometer
       * o que a reserva de vaga vai recusar. O número efetivo vem da função do
       * domínio que o serviço de inscrição também usa (revisão da FASE 3).
       */
      capacity: effectiveActivityCapacity(activity.capacity, activity.room?.capacity ?? null),
      roomCapacity: activity.room?.capacity ?? null,
      confirmedCount: activity.confirmedCount,
      waitlistEnabled: activity.waitlistEnabled,
      waitlistCount: activity.waitlistCount,
      remainingSeats: remainingSeats(
        effectiveActivityCapacity(activity.capacity, activity.room?.capacity ?? null),
        activity.confirmedCount,
      ),
      checkInEnabled: activity.checkInEnabled,
      isFeatured: activity.isFeatured,
      requiresRegistration: activity.requiresRegistration,
      tags: activity.tags,
      speakerNames: names,
      speakers: speakerRefs,
      materials: activity.speakerMaterials.map((material) => ({
        id: material.id,
        title: material.title,
        kind: material.kind,
        isFile: material.storageKey !== null,
        fileName: material.fileName,
        sizeBytes: material.sizeBytes,
        externalUrl: material.storageKey === null ? material.url : null,
      })),
    };
  });

  const speakerMap = new Map<string, PublicSpeakerDetail>();

  for (const activity of event.activities) {
    for (const link of activity.speakers) {
      const profile = link.speakerProfile;
      if (!profile || !profile.isPublic || profile.deletedAt !== null) continue;

      const existing = speakerMap.get(profile.id);

      if (existing) {
        existing.activities.push({
          activityId: activity.id,
          activitySlug: activity.slug,
          title: activity.title,
          roleTitle: link.roleTitle ?? null,
        });
        if (existing.firstActivityAt === null || activity.startsAt < existing.firstActivityAt) {
          existing.firstActivityAt = activity.startsAt;
        }
        continue;
      }

      speakerMap.set(profile.id, {
        id: profile.id,
        name: profile.name,
        roleTitle: profile.roleTitle,
        avatarUrl: profile.avatarUrl,
        institution: profile.institution,
        isKeynote: link.isKeynote,
        bio: profile.bio,
        company: profile.company,
        socialLinks: readSocialLinks(profile.socialLinks),
        displayOrder: profile.displayOrder,
        activities: [
          {
            activityId: activity.id,
            activitySlug: activity.slug,
            title: activity.title,
            roleTitle: link.roleTitle ?? null,
          },
        ],
        firstActivityAt: activity.startsAt,
      });
    }
  }

  const speakers = orderSpeakersForDisplay([...speakerMap.values()]);

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  A EQUIPE (FASE 45)
   * ─────────────────────────────────────────────────────────────────────────────
   *  Aqui o repositório só ENTREGA: nome, foto, e-mail e a matriz de visibilidade de
   *  cada pessoa. Quem decide o que vira cartão é `buildPublicTeam`, no domínio —
   *  regra pura, com teste, em vez de `if` espalhado no mapper (que é onde a régua de
   *  privacidade costuma divergir da tela).
   *
   *  Vínculo de pessoa excluída (`deletedAt`) é descartado: a conta não existe mais, e
   *  o nome dela não é informação do evento. O mesmo vale para quem perdeu o vínculo
   *  ATIVO com a instituição: a linha da equipe fica (o histórico do quadro depende
   *  dela), mas a vitrine pública não mostra quem saiu.
   *
   *  Quem a moderação da plataforma OCULTOU (FASE 56 · E62 → FASE 60 · E79) sai pela
   *  fonte única, dentro de `buildPublicTeam`: aqui o fato é só ENTREGUE, como a matriz
   *  de visibilidade. Escrever o `if` neste mapper criaria uma segunda régua — que é
   *  exatamente o defeito que a dívida E79 descreve.
   */
  const isShowable = (member: (typeof event.eventTeams)[number]['members'][number]) =>
    member.user !== null &&
    member.user.deletedAt === null &&
    member.user.memberships.length > 0;

  const teams = event.eventTeams.map((team) => ({
    id: team.id,
    name: team.name,
    isActive: team.isActive,
    displayOrder: team.displayOrder,
    members: team.members
      .filter(isShowable)
      .map((member) => ({
        userId: member.userId,
        name: member.user!.name,
        isLead: member.isLead,
        avatarUrl: member.user!.image,
        contacts: {
          email: null as string | null,
          links: readPublicContacts(member.user!.publicSocialLinks),
        },
        /** O fato bruto da moderação; quem decide se ele vira cartão é o DOMÍNIO. */
        publicProfileHiddenAt: member.user!.publicProfileHiddenAt,
      })),
  }));

  const audiencesByUser = new Map<string, Record<string, string>>();
  const emailByUser = new Map<string, string>();

  for (const team of event.eventTeams) {
    for (const member of team.members) {
      if (!isShowable(member)) continue;
      audiencesByUser.set(member.userId, member.user!.profileAudiences as Record<string, string>);
      emailByUser.set(member.userId, member.user!.email);
    }
  }

  const organizers = buildPublicTeam({
    teams,
    audiencesOf: (userId) => parseProfileAudiences(audiencesByUser.get(userId) ?? {}),
    emailOf: (userId) => emailByUser.get(userId) ?? null,
  });

  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    subtitle: event.subtitle,
    summary: event.summary,
    description: event.description,
    status: deriveEventStatus(event, now),
    modality: event.modality,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    timezone: event.timezone,
    venueName: event.venueName,
    venueAddress: event.venueAddress,
    city: event.city,
    state: event.state,
    country: event.country,
    onlineUrl: event.onlineUrl,
    coverImageUrl: event.coverImageUrl,
    coverFocalX: event.coverFocalX,
    coverFocalY: event.coverFocalY,
    logoUrl: event.logoUrl,
    primaryColor: event.primaryColor,
    registrationOpensAt: event.registrationOpensAt,
    registrationClosesAt: event.registrationClosesAt,
    capacity: event.capacity,
    confirmedCount: event.confirmedCount,
    remainingSeats: remainingSeats(event.capacity, event.confirmedCount),
    activityCount: event.activities.length,
    theme,
    themeIsValid,
    registrationRequiresMembership: readEventRegistrationPolicy(event.settings).requiresMembership,
    /** O mesmo leitor tolerante da política acima — e a MESMA leitura que a action faz. */
    registrationFormFields: readRegistrationForm(event.settings).fields,
    usesCall: event.usesCall,
    hasPublishedProceedings: event.proceedingsVolume?.status === 'PUBLISHED',
    page: page
      ? {
          id: page.id,
          title: page.title,
          isPublished: page.isPublished,
          publishAt: page.publishAt,
          unpublishAt: page.unpublishAt,
          metaTitle: page.metaTitle,
          metaDescription: page.metaDescription,
          blocks: page.blocks,
        }
      : null,
    activities,
    speakers,
    sponsors,
    tracks,
    /**
     * A lista de equipes sai na MESMA ordem dos cartões (`orderTeamsForDisplay`): com a
     * ordem manual ligada, uma lista alfabética ao lado de cartões ordenados faria a
     * página se contradizer sobre qual é "a primeira equipe".
     */
    teams: orderTeamsForDisplay(teams).map((team) => ({
      id: team.id,
      name: team.name,
      memberCount: team.members.length,
    })),
    organizers,
  };
}

/**
 * Detalhe de UMA atividade, no contexto do seu evento.
 *
 * Usado pela página de inscrição. Retorna também o evento porque a página
 * precisa do contexto (título, tema, janela de inscrição).
 */
export async function getPublicActivity(
  tenantId: string,
  eventSlug: string,
  activitySlug: string,
): Promise<{
  event: Pick<
    PublicEventDetail,
    | 'id'
    | 'slug'
    | 'title'
    | 'status'
    | 'startsAt'
    | 'endsAt'
    | 'registrationOpensAt'
    | 'registrationClosesAt'
    | 'timezone'
    | 'theme'
    | 'registrationRequiresMembership'
  >;
  activity: PublicActivitySummary;
} | null> {
  const event = await getPublicEvent(tenantId, eventSlug);
  if (!event) return null;

  const activity = event.activities.find((a) => a.slug === activitySlug);
  if (!activity) return null;

  return {
    event: {
      id: event.id,
      slug: event.slug,
      title: event.title,
      status: event.status,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      registrationOpensAt: event.registrationOpensAt,
      registrationClosesAt: event.registrationClosesAt,
      timezone: event.timezone,
      theme: event.theme,
      registrationRequiresMembership: event.registrationRequiresMembership,
    },
    activity,
  };
}

/**
 * Ficha pública de UM palestrante do evento (FASE 25).
 *
 * Deriva do mesmo `getPublicEvent`, e isso é deliberado: a ficha herda a janela de
 * publicação, o status do evento e a regra de quais atividades aparecem. Uma consulta
 * própria teria de repetir essas quatro condições — e a primeira que ficasse para trás
 * publicaria a ficha de um palestrante de evento em rascunho.
 */
export async function getPublicSpeaker(
  tenantId: string,
  eventSlug: string,
  speakerId: string,
): Promise<{ event: PublicEventDetail; speaker: PublicSpeakerDetail } | null> {
  const event = await getPublicEvent(tenantId, eventSlug);
  if (!event) return null;

  const speaker = event.speakers.find((entry) => entry.id === speakerId);
  if (!speaker) return null;

  return { event, speaker };
}

/**
 * Situação da inscrição principal (nível de evento) do visitante autenticado,
 * usada para adaptar o CTA da vitrine pública sem abrir `withTenant` na página.
 */
export async function getViewerEventRegistrationStatus(input: {
  tenantId: string;
  eventId: string;
  userId: string;
}): Promise<'CONFIRMED' | 'PENDING' | 'WAITLISTED' | 'ATTENDED' | null> {
  const row = await readTenant(input.tenantId, (tx) =>
    tx.registration.findFirst({
      where: {
        tenantId: input.tenantId,
        eventId: input.eventId,
        activityId: null,
        userId: input.userId,
        status: { in: ['CONFIRMED', 'PENDING', 'WAITLISTED', 'ATTENDED'] },
      },
      select: { status: true },
    }),
  );

  return (row?.status as 'CONFIRMED' | 'PENDING' | 'WAITLISTED' | 'ATTENDED' | undefined) ?? null;
}

