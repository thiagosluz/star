import {
  Award,
  BadgeCheck,
  BookOpenCheck,
  Building2,
  CalendarCog,
  CalendarDays,
  ChartColumn,
  ClipboardCheck,
  Contact,
  IdCard,
  Compass,
  FileText,
  Fingerprint,
  Flag,
  Gauge,
  Globe,
  GraduationCap,
  Handshake,
  Inbox,
  Layers,
  Mail,
  Medal,
  Mic,
  Palette,
  Settings2,
  ShieldCheck,
  Sparkles,
  LifeBuoy,
  Timer,
  Users,
} from 'lucide-react';

import { activeRoles, can, holdsPermission, type Principal } from '@/domain/rbac/authorization';
import { accessibleEventsForAny, reachesAnyEvent } from '@/domain/rbac/event-access';
import { EVENT_AREA_PERMISSIONS } from '@/domain/events/event-areas';
import { PERMISSIONS, type RoleScope } from '@/domain/rbac/permissions';
import { formatGamificationNavBadge } from '@/domain/gamification/dashboard-loop-rules';
import { PLATFORM_HOME_PATH } from '@/domain/platform/platform-nav-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import type { ShellNavGroup } from '@/components/shell/app-shell';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  OS GRUPOS DA NAVEGAÇÃO — a FONTE ÚNICA do agrupamento (FASE 78)
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O `eyebrow` do `PageHeader` é o grupo de navegação da tela ("Operação",
 *  "Minha participação"), e não o nome da instituição — a casca já mostra o nome.
 *  Para que as ~50 telas migradas não criem uma segunda lista de grupos (que
 *  envelheceria separada desta), os rótulos saem DAQUI: `buildTenantNav` monta o
 *  menu com estas constantes e as páginas passam a mesma constante ao
 *  `PageHeader`. A catraca da F78 reprova qualquer tela do painel cujo eyebrow
 *  não seja um destes valores.
 *
 *  A chave é estável e o valor é o rótulo visível: renomear um grupo é uma
 *  edição aqui, e menu e topo mudam juntos.
 */
export const TENANT_NAV_GROUPS = {
  geral: 'Geral',
  participacao: 'Minha participação',
  comite: 'Comitê científico',
  operacao: 'Operação',
} as const;

/** O rótulo de um grupo — o tipo que o `eyebrow` de uma tela pode receber. */
export type TenantNavGroup = (typeof TENANT_NAV_GROUPS)[keyof typeof TENANT_NAV_GROUPS];

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O GRUPO E A RAIZ DA TRILHA DA PLATAFORMA (FASE 78 · fatia 3)
 * ═══════════════════════════════════════════════════════════════════════════════
 *  As telas de `/superadmin` não pertencem a nenhum dos quatro grupos da
 *  instituição — o grupo delas é a PLATAFORMA. O rótulo mora aqui, ao lado do
 *  `buildPlatformNav`, pela mesma razão dos `TENANT_NAV_GROUPS`: o menu e o topo
 *  não podem ter duas listas que envelhecem separadas.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE A TRILHA TEM `href` (o que a fatia 1 deixou aberto)
 * ─────────────────────────────────────────────────────────────────────────────
 *  A "volta" do `PageHeader` é derivada do penúltimo item da trilha. Enquanto o
 *  item "Plataforma" existisse sem destino, o penúltimo de uma tela de primeiro
 *  nível não teria para onde voltar e nenhum link seria desenhado — era o estado
 *  das cinco telas de plataforma migradas na fatia 2.
 *
 *  O destino é `/superadmin/metricas`, e não `/superadmin`: o índice de
 *  `/superadmin` é um `redirect` para as métricas, e a trilha aponta para a tela
 *  final em vez de fazer a pessoa passar por um salto a mais. (O guia de estilo
 *  já usava este mesmo destino.)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O CAMINHO VEM DO DOMÍNIO (FASE 82 · fatia 2)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A fatia 1 fez o caminho errado: o domínio importava `PLATFORM_CRUMB` daqui
 *  para decidir o destino de entrada. O rótulo e a trilha são interface e podem
 *  morar no componente; o ENDEREÇO é fato do produto e mora em
 *  `src/domain/platform/platform-nav-rules.ts` — este arquivo passa a importá-lo,
 *  e o domínio deixou de depender de `src/components`.
 */
export const PLATFORM_NAV_GROUP = 'Plataforma' as const;

/** O primeiro item da trilha de qualquer tela de plataforma — com destino. */
export const PLATFORM_CRUMB = {
  label: PLATFORM_NAV_GROUP,
  href: PLATFORM_HOME_PATH,
} as const satisfies { label: string; href: string };

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  NAVEGAÇÃO DA INSTITUIÇÃO — agrupada por intenção (FASE 11A)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE AGRUPAR, E POR QUE ESTA ORDEM
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A ordem anterior era cronológica (a ordem em que as fases entregaram cada
 *  tela). Para quem usa, a pergunta não é "o que veio primeiro", é "isto é meu, é
 *  do comitê ou é da gestão?". Os quatro grupos respondem isso:
 *
 *      1. GERAL          — onde estou e o que está acontecendo
 *      2. PARTICIPAÇÃO   — o que é meu (inscrição, trabalho, carta, certificado)
 *      3. COMITÊ         — trabalho coletivo de avaliação
 *      4. OPERAÇÃO       — o dia do evento e a administração
 *
 *  Cada item mantém a MESMA permissão que a página exige (`can()` decide). Menu e
 *  página concordando é o que evita o link que só redireciona e a tela
 *  inalcançável — divergência que já apareceu em fases anteriores.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  PERMISSÃO `:own` NÃO SE DECIDE POR ESCOPO (FASE 25, revisão)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Este arquivo chamava `can(principal, permissão, { scope: 'TENANT' })` para TUDO —
 *  inclusive para as permissões pessoais (`registration:read:own`, `xp:read:own`,
 *  `speaker:profile:update:own`…). Só que `can()` recusa uma permissão `:own` sem
 *  `ownerId` (fail-closed, invariante nº 4), e o menu nunca passava dono nenhum: o
 *  grupo inteiro "Minha participação" era descartado para TODO MUNDO, com qualquer
 *  papel. O sintoma não era erro nenhum — era o silêncio: o palestrante entrava no
 *  painel e não tinha como chegar ao próprio portal, porque a única porta era
 *  digitar a URL.
 *
 *  A pergunta certa para um item pessoal é "esta pessoa PODE ter isto?" — a mesma de
 *  `requirePersonalPage`, que usa `holdsPermission` (a posse é conferida depois, no
 *  dado, por cada consulta e cada escrita). Menu e página voltam a usar o mesmo
 *  predicado.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export function buildTenantNav(input: {
  tenantSlug: string;
  principal: Principal;
  /**
   * Existe convite de palestrante pendente para o e-mail desta conta? (revisão da
   * FASE 25)
   *
   * Quem foi convidado e ainda NÃO assumiu o perfil não tem o papel `SPEAKER` — o
   * papel nasce com o aceite —, então sem este sinal o convite ficaria invisível
   * exatamente para quem precisa aceitá-lo.
   */
  hasPendingSpeakerInvite?: boolean;
  /**
   * Existe convite de PATROCINADOR pendente para o e-mail desta conta? (FASE 42)
   *
   * Mesma razão do convite de palestrante: o papel `SPONSOR` nasce com o aceite, e
   * quem foi convidado precisa de um caminho de clique até o convite — sem ele, a
   * única porta seria a URL que chegou por e-mail, e a área do patrocinador ficaria
   * invisível para quem ainda não tem vínculo.
   */
  hasPendingSponsorInvite?: boolean;
  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  A PESSOA ESTÁ VINCULADA A ALGUM PATROCINADOR? (FASE 59 — defeito)
   * ─────────────────────────────────────────────────────────────────────────────
   *  A área do patrocinador é aberta por **VÍNCULO**, e não por papel (FASE 42): o
   *  vínculo nasce do convite aceito ou da vinculação direta pela equipe, e é
   *  `sponsor_users` (`status = ACTIVE`, `deletedAt IS NULL`) quem responde.
   *
   *  O item do menu perguntava `sponsor:read` — e essa permissão está no pacote MÍNIMO
   *  de quem participa (é ela que deixa a PÁGINA ser aberta para mostrar o convite). O
   *  resultado era o item "Área do patrocinador" aparecendo para revisor, dono e
   *  qualquer participante, com a página dizendo "você não está vinculado a nenhum
   *  patrocinador desta instituição" logo depois do clique.
   *
   *  Permissão responde "pode entrar?"; o VÍNCULO responde "tem algo lá dentro?". O
   *  menu faz a segunda pergunta.
   */
  hasSponsorAccess?: boolean;
  /** Missões concluídas aguardando resgate (FASE 147 · marcador em Conquistas). */
  claimableRewardsCount?: number;
}): ShellNavGroup[] {
  const {
    tenantSlug,
    principal,
    hasPendingSpeakerInvite = false,
    hasPendingSponsorInvite = false,
    hasSponsorAccess = false,
    claimableRewardsCount = 0,
  } = input;
  const achievementsBadge = formatGamificationNavBadge(claimableRewardsCount);

  /**
   * O predicado do item, escolhido pelo TIPO da permissão.
   *
   * Institucional (ex.: `event:read`, `tenant:member:invite`): vale para a instituição
   * inteira, então o alvo é o tenant. Pessoal (`:own`): vale onde a pessoa é dona — e
   * `can()` com alvo de tenant a recusaria sempre, porque permissão `:own` sem dono é
   * negação (fail-closed). A posse concreta é conferida no dado, por cada consulta e
   * cada escrita; aqui só se decide se o link PODE existir.
   *
   * `scopes` existe para o item cuja PÁGINA aceita mais de um escopo: o credenciamento
   * autoriza equipe do dia, concedida por EVENTO (`requirePagePermission` com
   * `allowedScopes: ['TENANT', 'EVENT']`). Item e página precisam concordar nos DOIS
   * sentidos — esconder o link de quem pode abrir a tela é o mesmo defeito, invertido.
   */
  const allowedFor = (
    permission: (typeof PERMISSIONS)[keyof typeof PERMISSIONS],
    scopes: readonly RoleScope[] = ['TENANT'],
  ) =>
    permission.endsWith(':own')
      ? holdsPermission(principal, permission)
      : scopes.some((scope) => can(principal, permission, { scope }));

  const isSpeaker = allowedFor(PERMISSIONS.SPEAKER_PROFILE_UPDATE_OWN);

  /**
   * ─── A PORTA DO PAPEL VEM PRIMEIRO (F185 · ADR-662) ──────────────────────────
   *  O palestrante achava o portal no FIM de "Minha participação", depois de nove itens
   *  de público. Quem tem o papel `SPEAKER` (ou o convite) é palestrante antes de ser
   *  público: o item sobe. É o PAPEL, e não a permissão, que decide — o dono detém
   *  `speaker:profile:update:own` e não tem nada a fazer no portal; para ele o item
   *  continua onde estava. O patrocinador só vê o item quando tem vínculo ou convite,
   *  então para ele o item sempre sobe.
   */
  const speakerDoorFirst = activeRoles(principal).includes('SPEAKER') || hasPendingSpeakerInvite;

  /**
   * A área do patrocinador tem DUAS portas, como o portal do palestrante: quem está
   * VINCULADO a um patrocinador e quem foi convidado e ainda não aceitou. O rótulo segue
   * a porta, e quem não é nem uma coisa nem outra não vê o item.
   *
   * Era `holdsPermission(principal, PERMISSIONS.SPONSOR_READ)` — e essa permissão está
   * no pacote mínimo de quem participa, então o item aparecia para todo mundo (FASE 59).
   * O que decide é o VÍNCULO, que chega de fora (`hasSponsorAccess`), como o convite.
   */
  const isSponsor = hasSponsorAccess;

  const href = (path: string) => tenantPath(tenantSlug, path);

  const groups: {
    title: string;
    items: {
      href: string;
      label: string;
      icon: React.ReactNode;
      badge?: string | null;
      permission?: (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
      exact?: boolean;
      /** Escopos que autorizam a PÁGINA (padrão: só a instituição). */
      scopes?: readonly RoleScope[];
      /** Regra própria de visibilidade; quando presente, substitui a permissão. */
      visible?: boolean;
      /** Vai para o topo do grupo — a porta do papel que a pessoa tem (F185). */
      pinned?: boolean;
    }[];
  }[] = [
    {
      title: TENANT_NAV_GROUPS.geral,
      items: [
        { href: href('/dashboard'), label: 'Painel', icon: <Gauge className="size-4" aria-hidden />, exact: true },
        {
          href: href('/explorar'),
          label: 'Eventos',
          icon: <CalendarDays className="size-4" aria-hidden />,
          permission: PERMISSIONS.EVENT_READ,
        },
        /** A central de ajuda (F189): de todo mundo, nos dois modos do menu. */
        { href: href('/ajuda'), label: 'Ajuda', icon: <LifeBuoy className="size-4" aria-hidden /> },
      ],
    },
    {
      title: TENANT_NAV_GROUPS.participacao,
      items: [
        {
          href: href('/minhas-inscricoes'),
          label: 'Minhas inscrições',
          icon: <ClipboardCheck className="size-4" aria-hidden />,
          permission: PERMISSIONS.REGISTRATION_READ_OWN,
        },
        {
          /**
           * Crachá online (FASE 31): a pessoa mostra o QR na tela do celular quando não
           * tem a etiqueta em mão. É a MESMA permissão da inscrição própria — quem vê as
           * próprias inscrições vê o próprio crachá.
           */
          href: href('/meu-cracha'),
          label: 'Meu crachá',
          icon: <IdCard className="size-4" aria-hidden />,
          permission: PERMISSIONS.REGISTRATION_READ_OWN,
        },
        {
          href: href('/submissoes'),
          label: 'Minhas submissões',
          icon: <FileText className="size-4" aria-hidden />,
          permission: PERMISSIONS.SUBMISSION_READ_OWN,
        },
        {
          href: href('/conquistas'),
          label: 'Conquistas',
          icon: <Sparkles className="size-4" aria-hidden />,
          badge: achievementsBadge,
          permission: PERMISSIONS.XP_READ_OWN,
        },
        {
          /**
           * Caixa de entrada do participante (FASE 32): os recados que a instituição
           * mandou. A porta é PESSOAL (a mesma permissão das próprias inscrições) e a
           * posse é conferida na consulta — a permissão abre a tela, o `userId` da
           * sessão decide o que aparece nela.
           */
          href: href('/minhas-mensagens'),
          label: 'Minhas mensagens',
          icon: <Inbox className="size-4" aria-hidden />,
          permission: PERMISSIONS.REGISTRATION_READ_OWN,
        },
        {
          /**
           * Meus compartilhamentos (FASE 42): onde a pessoa vê o que autorizou aos
           * patrocinadores e revoga quando quiser. A porta é PESSOAL — a mesma das
           * próprias inscrições — e a consulta filtra por `userId` da sessão.
           */
          href: href('/meus-compartilhamentos'),
          label: 'Meus compartilhamentos',
          icon: <ShieldCheck className="size-4" aria-hidden />,
          permission: PERMISSIONS.REGISTRATION_READ_OWN,
        },
        {
          /**
           * Área do patrocinador (FASE 42). Mesmo desenho do portal do palestrante:
           * duas portas, um item.
           */
          href: href('/patrocinador'),
          label: isSponsor ? 'Área do patrocinador' : 'Convite de patrocinador',
          icon: <Handshake className="size-4" aria-hidden />,
          visible: isSponsor || hasPendingSponsorInvite,
          pinned: true,
        },
        {
          /**
           * Meu perfil público (FASE 44): a vitrine da pessoa — o que ela escolheu
           * mostrar. A porta é PESSOAL (`profile:manage:own`) e a posse é a própria
           * sessão: ninguém edita o perfil de outra pessoa.
           */
          href: href('/meu-perfil-publico'),
          label: 'Meu perfil público',
          icon: <Globe className="size-4" aria-hidden />,
          permission: PERMISSIONS.PROFILE_MANAGE_OWN,
        },
        {
          href: href('/cartas'),
          label: 'Cartas',
          icon: <Layers className="size-4" aria-hidden />,
          permission: PERMISSIONS.CARD_READ_OWN,
        },
        {
          href: href('/certificados'),
          label: 'Certificados',
          icon: <Award className="size-4" aria-hidden />,
          permission: PERMISSIONS.CERTIFICATE_READ_OWN,
        },
        {
          /**
           * Portal do palestrante (FASE 25, revisado).
           *
           * DUAS portas, porque são duas pessoas diferentes: quem já assumiu o perfil
           * (tem o papel, que nasce com o aceite) e quem foi convidado e ainda não
           * aceitou — este não tem papel nenhum, e é justamente quem precisa ver o
           * convite. O rótulo segue a porta: "Convite de palestrante" é o que a pessoa
           * convidada procura no menu.
           */
          href: href('/palestrante'),
          label: isSpeaker ? 'Portal do palestrante' : 'Convite de palestrante',
          icon: <Mic className="size-4" aria-hidden />,
          visible: isSpeaker || hasPendingSpeakerInvite,
          pinned: speakerDoorFirst,
        },
      ],
    },
    {
      title: TENANT_NAV_GROUPS.comite,
      items: [
        {
          href: href('/comite'),
          label: 'Pareceres e decisões',
          icon: <BookOpenCheck className="size-4" aria-hidden />,
          permission: PERMISSIONS.SUBMISSION_READ_ANY,
        },
        {
          href: href('/revisoes'),
          label: 'Minhas revisões',
          icon: <GraduationCap className="size-4" aria-hidden />,
          permission: PERMISSIONS.REVIEW_SUBMIT_OWN,
        },
      ],
    },
    {
      title: TENANT_NAV_GROUPS.operacao,
      items: [
        {
          href: href('/credenciamento'),
          label: 'Credenciamento',
          icon: <BadgeCheck className="size-4" aria-hidden />,
          permission: PERMISSIONS.REGISTRATION_CHECKIN,
          // A tela aceita a equipe do dia (papel concedido por EVENTO) — ver
          // `allowedScopes` em `credenciamento/page.tsx`.
          scopes: ['TENANT', 'EVENT'],
        },
        {
          href: href('/administracao'),
          label: 'Administração',
          icon: <Settings2 className="size-4" aria-hidden />,
          permission: PERMISSIONS.TENANT_MEMBER_INVITE,
        },
        {
          /**
           * A porta de quem trabalha em eventos sem administrar a instituição (FASE 199):
           * quem organiza, cuida do financeiro ou é da equipe de UM evento. Para quem vê
           * "Administração" ela não aparece — é o primeiro cartão de lá.
           */
          href: href('/administracao/eventos'),
          label: 'Gestão de eventos',
          icon: <CalendarCog className="size-4" aria-hidden />,
          visible:
            !allowedFor(PERMISSIONS.TENANT_MEMBER_INVITE) &&
            reachesAnyEvent(accessibleEventsForAny(principal, EVENT_AREA_PERMISSIONS)),
        },
        {
          // FASE 14: a instituição precisa distinguir EQUIPE de PARTICIPANTES. A
          // guarda é a da seção de administração (`tenant:member:invite`): o papel
          // PARTICIPANT tem `tenant:read`, e `tenant:read` aqui entregaria nome,
          // e-mail e papéis da equipe inteira ao público de qualquer evento aberto.
          href: href('/administracao/equipe'),
          label: 'Equipe',
          icon: <Users className="size-4" aria-hidden />,
          permission: PERMISSIONS.TENANT_MEMBER_INVITE,
        },
        {
          /**
           * ─────────────────────────────────────────────────────────────────────────
           *  A PÁGINA PÚBLICA DA INSTITUIÇÃO (FASE 64 · fatia 3)
           * ─────────────────────────────────────────────────────────────────────────
           *  A permissão é a MESMA da página do evento (`page:manage`), decidida pelo
           *  mesmo predicado de instituição — menu e tela têm de concordar nos dois
           *  sentidos (armadilha 44): esconder o link de quem pode abrir a tela é o
           *  mesmo defeito do link que só redireciona, invertido.
           *
           *  Nenhuma permissão nova foi criada: montar a vitrine pública é UM ofício,
           *  e `page:manage` já o nomeia desde a FASE 2.
           */
          href: href('/administracao/pagina'),
          label: 'Página pública',
          icon: <Palette className="size-4" aria-hidden />,
          permission: PERMISSIONS.PAGE_MANAGE,
        },
        {
          // FASE 15: a caixa de saída mostra o que a plataforma enviou em nome da
          // instituição. A permissão é a MESMA da página (`communication:read`),
          // decidida pelo mesmo predicado de instituição — menu e tela precisam
          // concordar nos dois sentidos (armadilha 44).
          href: href('/administracao/comunicacao'),
          label: 'Comunicação',
          icon: <Mail className="size-4" aria-hidden />,
          permission: PERMISSIONS.COMMUNICATION_READ,
        },
        {
          /**
           * Central do participante (FASE 32): quem são as pessoas da instituição e o
           * que elas viveram aqui, atravessando TODOS os eventos.
           *
           * `participant:read` é separada de `registration:read:any` de propósito:
           * operar a inscrição de um evento não pode entregar, por consequência, o
           * histórico de uma pessoa em toda a instituição.
           */
          href: href('/participantes'),
          label: 'Participantes',
          icon: <Contact className="size-4" aria-hidden />,
          permission: PERMISSIONS.PARTICIPANT_READ,
        },
        {
          /**
           * Inteligência da instituição (FASE 32): a tela que finalmente usa
           * `tenant:analytics:read` — permissão que existia desde a FASE 2 e nenhuma
           * tela consumia.
           */
          href: href('/panorama'),
          label: 'Panorama',
          icon: <ChartColumn className="size-4" aria-hidden />,
          permission: PERMISSIONS.TENANT_ANALYTICS_READ,
        },
        {
          href: href('/administracao/auditoria'),
          label: 'Auditoria',
          icon: <ShieldCheck className="size-4" aria-hidden />,
          permission: PERMISSIONS.TENANT_AUDIT_READ,
        },
      ],
    },
  ];

  return groups
    .map((group) => ({
      title: group.title,
      items: group.items
        /**
         * `visible` (quando presente) MANDA: é a regra que não vem de permissão — o
         * convite pendente que abre o portal para quem ainda não é palestrante. Sem
         * ele, a decisão é da permissão do item, sempre pelo predicado que combina com
         * o TIPO dela (`:own` por posse, o resto por escopo de instituição).
         */
        .filter((item) =>
          item.visible ?? (item.permission ? allowedFor(item.permission, item.scopes) : true),
        )
        // `sort` é estável: os fixados sobem e cada lado mantém a ordem declarada.
        .sort((a, b) => Number(b.pinned === true) - Number(a.pinned === true))
        .map((item) => ({
          href: item.href,
          label: item.label,
          icon: item.icon,
          badge: item.badge,
          exact: item.exact,
        })),
    }))
    .filter((group) => group.items.length > 0);
}

/**
 * O menu dividido nos dois modos (FASE 172 · ADR-607). "Minhas revisões" é trabalho da pessoa E do
 * comitê: aparece nos dois. Quem não tem os dois lados vê o menu inteiro, sem alternador.
 */
export function splitTenantNav(groups: readonly ShellNavGroup[]): {
  organizer: ShellNavGroup[];
  participant: ShellNavGroup[];
  organizerOnly: string[];
  participantOnly: string[];
  switchable: boolean;
} {
  const isReviews = (href: string) => href.endsWith('/revisoes');
  const pick = (title: string) => groups.filter((group) => group.title === title);
  const reviews = pick(TENANT_NAV_GROUPS.comite)
    .map((group) => ({ ...group, items: group.items.filter((item) => isReviews(item.href)) }))
    .filter((group) => group.items.length > 0);

  const organizer = [
    ...pick(TENANT_NAV_GROUPS.geral),
    ...pick(TENANT_NAV_GROUPS.operacao),
    ...pick(TENANT_NAV_GROUPS.comite),
  ];
  const participant = [
    ...pick(TENANT_NAV_GROUPS.geral),
    ...pick(TENANT_NAV_GROUPS.participacao),
    ...reviews,
  ];

  const hrefs = (titles: readonly string[]) =>
    groups
      .filter((group) => titles.includes(group.title))
      .flatMap((group) => group.items.map((item) => item.href))
      .filter((href) => !isReviews(href));
  const organizerOnly = hrefs([TENANT_NAV_GROUPS.operacao, TENANT_NAV_GROUPS.comite]);
  const participantOnly = hrefs([TENANT_NAV_GROUPS.participacao]);

  return {
    organizer,
    participant,
    organizerOnly,
    participantOnly,
    switchable: organizerOnly.length > 0 && participantOnly.length > 0,
  };
}

/** Navegação pública da instituição (fora do shell autenticado). */
export const PUBLIC_TENANT_LINKS = [
  { path: '/eventos', label: 'Programação', icon: <CalendarDays className="size-4" aria-hidden /> },
] as const;

/** Navegação da plataforma (painel de governança). */
export function buildPlatformNav(): ShellNavGroup[] {
  return [
    {
      title: 'Governança',
      items: [
        {
          // O primeiro item da trilha e o do menu são o MESMO endereço: a constante
          // do domínio evita que "métricas" mude de tela em um lugar e não no outro.
          href: PLATFORM_HOME_PATH,
          label: 'Métricas',
          icon: <Gauge className="size-4" aria-hidden />,
          exact: true,
        },
        {
          href: '/superadmin/tenants',
          label: 'Instituições',
          icon: <Layers className="size-4" aria-hidden />,
        },
        {
          href: '/superadmin/leads',
          label: 'Leads de Expansão',
          icon: <Building2 className="size-4" aria-hidden />,
        },
        {
          href: '/superadmin/governanca',
          label: 'Governança',
          icon: <Medal className="size-4" aria-hidden />,
        },
        {
          /**
           * Rotinas automáticas (FASE 36): as varreduras da plataforma — prazos,
           * presenças, confirmação de vaga, inspeção de arquivos e partições da
           * auditoria — com histórico, saúde e o pedido de execução imediata.
           *
           * É item de PLATAFORMA porque uma passada atende todas as instituições;
           * quem opera a instituição não tem o que decidir sobre o relógio da
           * plataforma.
           */
          href: '/superadmin/rotinas',
          label: 'Rotinas',
          icon: <Timer className="size-4" aria-hidden />,
        },
        {
          /**
           * Denúncias de perfil (FASE 56 · E62): a fila de moderação. É item de
           * PLATAFORMA porque o `@handle` é global — a denúncia nasce na casa em que
           * a pessoa viu o perfil, mas a decisão vale para todas as instituições.
           */
          href: '/superadmin/denuncias',
          label: 'Denúncias',
          icon: <Flag className="size-4" aria-hidden />,
        },
        {
          /**
           * Auditoria (FASE 49): duas trilhas em uma tela — as ações de governança e os
           * fatos de segurança das contas (senha, segundo fator, códigos, e-mail e
           * sessões). É item de plataforma porque a identidade é GLOBAL: a conta existe
           * sem instituição, e o fato não pertence a nenhuma casa.
           */
          href: '/superadmin/auditoria',
          label: 'Auditoria',
          icon: <Fingerprint className="size-4" aria-hidden />,
        },
      ],
    },
    {
      title: 'Referência',
      items: [
        {
          href: '/superadmin/ajuda',
          label: 'Central de ajuda',
          icon: <LifeBuoy className="size-4" aria-hidden />,
        },
        {
          href: '/superadmin/design',
          label: 'Guia de estilo',
          icon: <Compass className="size-4" aria-hidden />,
        },
        {
          href: '/organizacoes',
          label: 'Diretório público',
          icon: <CalendarDays className="size-4" aria-hidden />,
        },
      ],
    },
  ];
}
