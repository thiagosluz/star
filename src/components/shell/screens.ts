import {
  Award,
  BadgeCheck,
  BookOpen,
  BookOpenCheck,
  Building2,
  CalendarCheck,
  CalendarCog,
  CalendarDays,
  CalendarRange,
  ChartColumn,
  ClipboardCheck,
  ClipboardList,
  Compass,
  Contact,
  DoorOpen,
  ExternalLink,
  FileBadge,
  FileText,
  Fingerprint,
  Flag,
  FlaskConical,
  Gauge,
  Globe,
  GraduationCap,
  Handshake,
  IdCard,
  Inbox,
  KeyRound,
  Landmark,
  Layers,
  LayoutGrid,
  LifeBuoy,
  ListChecks,
  Mail,
  Medal,
  Megaphone,
  MessageSquareHeart,
  Mic,
  Palette,
  Presentation,
  ReceiptText,
  Settings2,
  ShieldCheck,
  Sparkles,
  Timer,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react';

import { PLATFORM_CRUMB, PLATFORM_NAV_GROUP, TENANT_NAV_GROUPS } from '@/components/shell/nav-groups';
import type { Crumb } from '@/components/ui/page-header';
import { EVENT_AREAS } from '@/domain/events/event-areas';
import { PLATFORM_HOME_PATH } from '@/domain/platform/platform-nav-rules';
import { tenantPath } from '@/domain/tenancy/resolution';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  A LISTA ÚNICA DE TELAS (FASE 203 · ADR-737)
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O menu dizia "Conquistas" com um ícone e a tela abria como "Minhas conquistas" com
 *  outro, em outra cor. Não era descuido de uma tela: menu, cartões e cabeçalho tinham
 *  cada um a sua cópia do nome e do ícone, e cópia envelhece separada.
 *
 *  Aqui moram o NOME, o ÍCONE e o GRUPO de cada tela. O menu, os cartões de
 *  "Administração" e do evento, a trilha e o cabeçalho leem daqui — renomear é uma edição.
 *  A trava em `f78-topo-unico.test.ts` reprova a página que escrever o próprio ícone ou
 *  grupo.
 */
interface Screen {
  label: string;
  icon: LucideIcon;
  group: keyof typeof TENANT_NAV_GROUPS;
  path: string;
}

export const TENANT_SCREENS = {
  painel: { label: 'Painel', icon: Gauge, group: 'geral', path: '/dashboard' },
  explorar: { label: 'Eventos', icon: CalendarDays, group: 'geral', path: '/explorar' },
  ajuda: { label: 'Ajuda', icon: LifeBuoy, group: 'geral', path: '/ajuda' },
  exemplo: { label: 'Evento de exemplo', icon: FlaskConical, group: 'geral', path: '/exemplo' },

  inscricoes: { label: 'Minhas inscrições', icon: ClipboardCheck, group: 'participacao', path: '/minhas-inscricoes' },
  agenda: { label: 'Minha agenda', icon: CalendarCheck, group: 'participacao', path: '/minha-agenda' },
  cracha: { label: 'Meu crachá', icon: IdCard, group: 'participacao', path: '/meu-cracha' },
  submissoes: { label: 'Minhas submissões', icon: FileText, group: 'participacao', path: '/submissoes' },
  conquistas: { label: 'Conquistas', icon: Sparkles, group: 'participacao', path: '/conquistas' },
  extrato: { label: 'Extrato de XP', icon: ReceiptText, group: 'participacao', path: '/conquistas/extrato' },
  mensagens: { label: 'Minhas mensagens', icon: Inbox, group: 'participacao', path: '/minhas-mensagens' },
  compartilhamentos: { label: 'Meus compartilhamentos', icon: ShieldCheck, group: 'participacao', path: '/meus-compartilhamentos' },
  patrocinador: { label: 'Área do patrocinador', icon: Handshake, group: 'participacao', path: '/patrocinador' },
  perfilPublico: { label: 'Meu perfil público', icon: Globe, group: 'participacao', path: '/meu-perfil-publico' },
  cartas: { label: 'Cartas', icon: Layers, group: 'participacao', path: '/cartas' },
  certificados: { label: 'Certificados', icon: Award, group: 'participacao', path: '/certificados' },
  palestrante: { label: 'Portal do palestrante', icon: Mic, group: 'participacao', path: '/palestrante' },

  comite: { label: 'Pareceres e decisões', icon: BookOpenCheck, group: 'comite', path: '/comite' },
  revisoes: { label: 'Minhas revisões', icon: GraduationCap, group: 'comite', path: '/revisoes' },

  credenciamento: { label: 'Credenciamento', icon: BadgeCheck, group: 'operacao', path: '/credenciamento' },
  crachas: { label: 'Crachás', icon: IdCard, group: 'operacao', path: '/credenciamento/crachas' },
  administracao: { label: 'Administração', icon: Settings2, group: 'operacao', path: '/administracao' },
  eventos: { label: 'Gestão de eventos', icon: CalendarCog, group: 'operacao', path: '/administracao/eventos' },
  equipe: { label: 'Equipe', icon: Users, group: 'operacao', path: '/administracao/equipe' },
  paginaPublica: { label: 'Página pública', icon: Palette, group: 'operacao', path: '/administracao/pagina' },
  comunicacao: { label: 'Comunicação', icon: Mail, group: 'operacao', path: '/administracao/comunicacao' },
  participantes: { label: 'Participantes', icon: Contact, group: 'operacao', path: '/participantes' },
  panorama: { label: 'Panorama', icon: ChartColumn, group: 'operacao', path: '/panorama' },
  auditoria: { label: 'Auditoria', icon: ShieldCheck, group: 'operacao', path: '/administracao/auditoria' },
  gestaoCartas: { label: 'Cartas colecionáveis', icon: Layers, group: 'operacao', path: '/administracao/cartas' },
  missoes: { label: 'Missões', icon: ListChecks, group: 'operacao', path: '/administracao/missoes' },
  engajamento: { label: 'Engajamento', icon: ChartColumn, group: 'operacao', path: '/administracao/missoes/engajamento' },
  emissoes: { label: 'Certificados', icon: Award, group: 'operacao', path: '/administracao/certificados' },
  modelosCertificado: {
    label: 'Modelos padrão da instituição',
    icon: FileBadge,
    group: 'operacao',
    path: '/administracao/certificados/modelos',
  },
} as const satisfies Record<string, Screen>;

export type TenantScreenKey = keyof typeof TENANT_SCREENS;

/**
 * Quem foi convidado e ainda não aceitou procura "Convite" no menu, e a tela tem de abrir
 * com o mesmo nome. É a única exceção ao rótulo fixo.
 */
export const INVITE_LABELS = {
  patrocinador: 'Convite de patrocinador',
  palestrante: 'Convite de palestrante',
} as const;

/** O ícone de cada área do evento: o domínio conhece o nome, e não conhece React. */
export const EVENT_AREA_ICONS: Readonly<Record<string, LucideIcon>> = {
  dados: CalendarDays,
  formulario: ClipboardList,
  /** A API de leitura do evento (FASE 72): a chave é uma configuração, não um arquivo. */
  api: KeyRound,
  programacao: CalendarRange,
  salas: DoorOpen,
  chamadas: Megaphone,
  equipes: Users,
  financeiro: Landmark,
  pagina: Palette,
  patrocinadores: Handshake,
  midiakit: Presentation,
  palestrantes: Mic,
  participantes: Contact,
  confirmacoes: ClipboardCheck,
  demandas: LayoutGrid,
  sorteios: Trophy,
  crachas: BadgeCheck,
  certificados: Award,
  anais: BookOpen,
  reconhecimento: GraduationCap,
  pesquisa: MessageSquareHeart,
  publico: ExternalLink,
};

export const PLATFORM_SCREENS = {
  metricas: { label: 'Métricas', icon: Gauge, path: PLATFORM_HOME_PATH },
  instituicoes: { label: 'Instituições', icon: Building2, path: '/superadmin/tenants' },
  leads: { label: 'Leads de Expansão', icon: Handshake, path: '/superadmin/leads' },
  governanca: { label: 'Governança', icon: Medal, path: '/superadmin/governanca' },
  rotinas: { label: 'Rotinas', icon: Timer, path: '/superadmin/rotinas' },
  denuncias: { label: 'Denúncias', icon: Flag, path: '/superadmin/denuncias' },
  auditoria: { label: 'Auditoria', icon: Fingerprint, path: '/superadmin/auditoria' },
  ajuda: { label: 'Central de ajuda', icon: LifeBuoy, path: '/superadmin/ajuda' },
  design: { label: 'Guia de estilo', icon: Compass, path: '/superadmin/design' },
} as const satisfies Record<string, Omit<Screen, 'group'>>;

export type PlatformScreenKey = keyof typeof PLATFORM_SCREENS;

/** O que a lista decide do cabeçalho: nome, ícone, linha de cima e o respiro até o conteúdo. */
export interface ScreenTop {
  title: string;
  icon: LucideIcon;
  eyebrow: string;
  className: string;
}

/**
 * 32 px entre o cabeçalho e o conteúdo, em toda tela. O valor mora aqui, e não no
 * `space-y-*` de cada `<main>`: era por depender dele que a distância variava entre 20, 24
 * e 32 px conforme a página.
 */
const TOP_SPACING = 'mb-8';

/**
 * O cabeçalho de uma tela da instituição: `<PageHeader {...tenantScreen('conquistas')} />`.
 * A tela interna sem item próprio usa a chave da tela-mãe e passa o seu `title` depois.
 */
export function tenantScreen(key: TenantScreenKey): ScreenTop {
  const screen = TENANT_SCREENS[key];
  return {
    title: screen.label,
    icon: screen.icon,
    eyebrow: TENANT_NAV_GROUPS[screen.group],
    className: TOP_SPACING,
  };
}

/**
 * O cabeçalho de uma tela DENTRO de um evento. A linha de cima é o nome do evento: quem
 * organiza três edições precisa saber em qual delas está, e "Operação" não respondia.
 */
export function eventScreen(areaId: string, eventTitle: string): ScreenTop {
  const area = EVENT_AREAS.find((item) => item.id === areaId);
  const icon = EVENT_AREA_ICONS[areaId];
  if (!area || !icon) throw new Error(`Área do evento sem nome ou ícone na lista de telas: ${areaId}`);
  return { title: area.label, icon, eyebrow: eventTitle, className: TOP_SPACING };
}

export function platformScreen(key: PlatformScreenKey): ScreenTop {
  const screen = PLATFORM_SCREENS[key];
  return { title: screen.label, icon: screen.icon, eyebrow: PLATFORM_NAV_GROUP, className: TOP_SPACING };
}

/**
 * A trilha de uma tela interna, do Painel até ela. `parents` são as telas do caminho, pela
 * chave — o nome sai da lista e não há como a trilha chamar a tela por outro nome.
 */
export function tenantTrail(
  tenantSlug: string,
  parents: readonly TenantScreenKey[],
  ...rest: readonly Crumb[]
): Crumb[] {
  return [
    ...(['painel', ...parents] as const).map((key) => ({
      label: TENANT_SCREENS[key].label,
      href: tenantPath(tenantSlug, TENANT_SCREENS[key].path),
    })),
    ...rest,
  ];
}

/** O endereço de uma tela do evento. */
export function eventPath(tenantSlug: string, eventId: string, suffix = ''): string {
  return tenantPath(tenantSlug, `/administracao/eventos/${eventId}${suffix}`);
}

/** A trilha de uma tela dentro do evento. O nome do evento entra sempre, e com link. */
export function eventTrail(
  tenantSlug: string,
  event: { id: string; title: string },
  ...rest: readonly Crumb[]
): Crumb[] {
  return tenantTrail(
    tenantSlug,
    ['administracao', 'eventos'],
    { label: event.title, href: eventPath(tenantSlug, event.id) },
    ...rest,
  );
}

/** O degrau de uma área do evento na trilha de uma tela abaixo dela. */
export function eventAreaCrumb(tenantSlug: string, eventId: string, areaId: string): Crumb {
  const area = EVENT_AREAS.find((item) => item.id === areaId);
  if (!area) throw new Error(`Área do evento desconhecida: ${areaId}`);
  return { label: area.label, href: area.href({ tenantSlug, eventId, eventSlug: '' }) };
}

/** A trilha de uma tela interna da plataforma. */
export function platformTrail(parents: readonly PlatformScreenKey[], ...rest: readonly Crumb[]): Crumb[] {
  return [
    PLATFORM_CRUMB,
    ...parents.map((key) => ({ label: PLATFORM_SCREENS[key].label, href: PLATFORM_SCREENS[key].path })),
    ...rest,
  ];
}
