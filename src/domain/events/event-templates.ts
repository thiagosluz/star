/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — TEMPLATES DE EVENTO (FASE 176)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O TEMPLATE É UMA COMPOSIÇÃO DO QUE JÁ EXISTE, NÃO UM MODELO NOVO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Um evento novo precisa de três decisões que o organizador iniciante não sabe
 *  tomar: quais módulos ligar (F158), que blocos a página pública terá (F17) e que
 *  desenho o certificado usa (F40). Cada uma já tem catálogo próprio — perfis de
 *  módulos, ordem recomendada de blocos e modelos prontos de certificado. O template
 *  só ESCOLHE um item de cada catálogo, por tipo de evento.
 *
 *  Por isso nada aqui é dado novo no banco: o template não é gravado como entidade e
 *  não existe "evento do tipo Simpósio". Depois de aplicado, o evento é um evento
 *  como outro qualquer, e cada escolha pode ser desfeita onde sempre foi feita.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O TEMPLATE PREENCHE O VAZIO — NUNCA SOBRESCREVE
 *  ─────────────────────────────────────────────────────────────────────────────
 *  `planEventTemplate` decide, peça por peça, o que aplicar. Página que já tem
 *  bloco e modelo de certificado que já existe ficam como estão: o template é ponto
 *  de partida, e um ponto de partida que apaga trabalho feito é armadilha.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { EVENT_MODULE_PRESETS, type EventModulesConfig } from '@/domain/events/event-modules-rules';
import type { PageBlockType } from '@/domain/events/landing-page';

export const EVENT_TEMPLATE_IDS = ['SIMPOSIO_ACADEMICO', 'SEMANA_ACADEMICA', 'WORKSHOP_RAPIDO'] as const;

export type EventTemplateId = (typeof EVENT_TEMPLATE_IDS)[number];

export interface EventTemplate {
  id: EventTemplateId;
  label: string;
  /** Para quem é, numa frase — o que a pessoa lê para escolher. */
  description: string;
  /** O que o template liga, em frases curtas; a tela mostra como lista. */
  highlights: readonly string[];
  modules: EventModulesConfig;
  /** Os blocos da página, na ordem em que nascem. */
  pageBlocks: readonly PageBlockType[];
  /**
   * O `id` de um modelo pronto de certificado (`CERTIFICATE_TEMPLATE_PRESETS`). Este
   * módulo vai para o formulário do navegador, então não importa o catálogo dos
   * modelos (2 mil linhas de desenho): o teste de unidade confere que cada `id` existe.
   */
  certificatePresetId: string;
  /**
   * A trilha com que o evento nasce quando recebe trabalhos científicos (FASE 182).
   * O envio de artigo exige trilha; o template que promete "trilhas temáticas" e cria
   * zero deixava o primeiro autor preso. Só o Simpósio tem — a Semana e o Workshop não
   * são chamada de trabalhos.
   */
  starterTrack?: { slug: string; name: string; description: string };
}

function presetModules(id: 'SIMPLE' | 'SYMPOSIUM' | 'FULL'): EventModulesConfig {
  const preset = EVENT_MODULE_PRESETS.find((candidate) => candidate.id === id);

  /** Os perfis são constantes deste código: a falta de um é defeito, e o teste a prende. */
  if (!preset) throw new Error(`Perfil de módulos inexistente: ${id}`);

  return { ...preset.modules };
}

export const EVENT_TEMPLATES: readonly EventTemplate[] = [
  {
    id: 'SIMPOSIO_ACADEMICO',
    label: 'Simpósio Acadêmico',
    description: 'Chamada de trabalhos com avaliação por pares, trilhas temáticas e anais.',
    highlights: [
      'Submissão de trabalhos, comitê e anais',
      'Página com trilhas, chamada de propostas e programação',
      'Certificado clássico institucional',
    ],
    modules: presetModules('SYMPOSIUM'),
    pageBlocks: [
      'HERO',
      'RICH_TEXT',
      'TRACKS',
      'CALL_FOR_PROPOSALS',
      'SPEAKERS',
      'SCHEDULE',
      'VENUE_MAP',
      'FAQ',
      'REGISTRATION_CTA',
    ],
    certificatePresetId: 'classico-institucional',
    starterTrack: {
      slug: 'trilha-geral',
      name: 'Trilha geral',
      description: 'Trilha inicial criada pelo template. Renomeie ou crie as trilhas temáticas do evento.',
    },
  },
  {
    id: 'SEMANA_ACADEMICA',
    label: 'Semana Acadêmica',
    description: 'Vários dias de palestras e minicursos, com equipe, patrocínio e sorteios.',
    highlights: [
      'Palestrantes, equipes, patrocínio e sorteios',
      'Página com programação, equipe, patrocinadores e galeria',
      'Certificado com faixa lateral',
    ],
    /**
     * Sem o módulo científico: semana acadêmica é programação, não chamada de
     * trabalhos. Quem tiver os dois liga o módulo depois, em Dados do evento.
     */
    modules: {
      scientific: false,
      sponsors: true,
      finance: false,
      speakers: true,
      demands: true,
      raffles: true,
      survey: true,
      api: false,
    },
    pageBlocks: [
      'HERO',
      'RICH_TEXT',
      'SCHEDULE',
      'SPEAKERS',
      'TEAM',
      'SPONSORS',
      'GALLERY',
      'FAQ',
      'REGISTRATION_CTA',
    ],
    certificatePresetId: 'faixa-lateral',
  },
  {
    id: 'WORKSHOP_RAPIDO',
    label: 'Workshop Rápido',
    description: 'Um encontro curto, com inscrição, presença e certificado — sem o resto.',
    highlights: [
      'Painel enxuto: inscrições, programação, crachás e pesquisa',
      'Página curta com contagem regressiva e local',
      'Certificado minimalista',
    ],
    modules: presetModules('SIMPLE'),
    pageBlocks: ['HERO', 'RICH_TEXT', 'SCHEDULE', 'VENUE_MAP', 'COUNTDOWN', 'REGISTRATION_CTA'],
    certificatePresetId: 'minimalista',
  },
];

export function findEventTemplate(id: string): EventTemplate | null {
  return EVENT_TEMPLATES.find((template) => template.id === id) ?? null;
}

/**
 * O valor do formulário. Vazio é "começar em branco" (`null`) — escolha legítima,
 * e não erro. Um valor que não é template nenhum também é `null`: o evento nasce,
 * só que sem template, e a resposta não inventa um.
 */
export function parseEventTemplateId(raw: unknown): EventTemplateId | null {
  if (typeof raw !== 'string') return null;

  return findEventTemplate(raw.trim())?.id ?? null;
}

/** O nome do modelo de certificado que o template cria (3 a 120 caracteres). */
export function templateCertificateName(template: EventTemplate, eventTitle: string): string {
  return `${template.label} — ${eventTitle.trim()}`.slice(0, 120);
}

// ───────────────────────────────────────────────────────────────────────────────
//  O que aplicar
// ───────────────────────────────────────────────────────────────────────────────
export type TemplatePagePlan = 'CREATE' | 'SKIP_NOT_EMPTY' | 'SKIP_NO_PERMISSION';
export type TemplateCertificatePlan = 'CREATE' | 'SKIP_EXISTS' | 'SKIP_NO_PERMISSION';
/** `SKIP_NOT_APPLICABLE`: o template não tem trilha, ou o evento não recebe trabalhos. */
export type TemplateTrackPlan = 'CREATE' | 'SKIP_EXISTS' | 'SKIP_NO_PERMISSION' | 'SKIP_NOT_APPLICABLE';

export interface EventTemplateState {
  /** Blocos que a página do evento já tem; `0` também quando a página não existe. */
  pageBlockCount: number;
  /** Já existe modelo de certificado do PRÓPRIO evento (qualquer tipo). */
  eventCertificateTemplateExists: boolean;
  /** `page:manage` — a mesma permissão de quem monta a página à mão. */
  canManagePage: boolean;
  /** `event:manage` — a mesma permissão do editor de modelos de certificado. */
  canManageCertificates: boolean;
  /** FASE 182: o template tem trilha inicial E o evento marcou "recebe trabalhos". */
  wantsStarterTrack?: boolean;
  /** Trilhas que o evento já tem. */
  trackCount?: number;
  /** `track:manage` — a mesma permissão de quem cria a trilha à mão. */
  canManageTracks?: boolean;
}

export interface EventTemplatePlan {
  page: TemplatePagePlan;
  certificate: TemplateCertificatePlan;
  track: TemplateTrackPlan;
}

/**
 * A permissão vem ANTES do estado: quem não pode montar a página não deve nem saber,
 * pela resposta, se ela tem blocos. E o template não é atalho para o que a pessoa
 * não poderia fazer à mão — criar o evento exige `event:update`, e montar a página e
 * desenhar o certificado exigem as permissões deles.
 */
export function planEventTemplate(state: EventTemplateState): EventTemplatePlan {
  return {
    page: !state.canManagePage ? 'SKIP_NO_PERMISSION' : state.pageBlockCount > 0 ? 'SKIP_NOT_EMPTY' : 'CREATE',
    certificate: !state.canManageCertificates
      ? 'SKIP_NO_PERMISSION'
      : state.eventCertificateTemplateExists
        ? 'SKIP_EXISTS'
        : 'CREATE',
    track: !state.wantsStarterTrack
      ? 'SKIP_NOT_APPLICABLE'
      : !state.canManageTracks
        ? 'SKIP_NO_PERMISSION'
        : (state.trackCount ?? 0) > 0
          ? 'SKIP_EXISTS'
          : 'CREATE',
  };
}

export interface EventTemplateOutcome {
  template: EventTemplateId;
  /** Blocos criados na página (`0` quando a página foi pulada). */
  pageBlocks: number;
  certificateCreated: boolean;
  /** FASE 182: a trilha inicial foi criada. */
  trackCreated?: boolean;
  plan: EventTemplatePlan;
  /** Peça que deveria ter sido aplicada e falhou (o evento continua criado). */
  failed: readonly ('page' | 'certificate' | 'track')[];
}

/**
 * A frase que acompanha "Evento criado." — diz o que o template fez e o que deixou
 * de fazer, e por quê. Nunca afirma uma peça que não foi aplicada.
 */
export function eventTemplateSummary(
  outcome: EventTemplateOutcome,
  options: { modulesFromTemplate: boolean },
): string {
  const template = findEventTemplate(outcome.template);
  /**
   * Os módulos vêm do FORMULÁRIO (o template só os pré-marca na tela). Se a pessoa
   * mudou algum, a frase não pode dizer que o template os definiu.
   */
  const partes: string[] = [options.modulesFromTemplate ? 'módulos do template' : 'módulos como você escolheu'];

  if (outcome.pageBlocks > 0) {
    partes.push(`página em rascunho com ${outcome.pageBlocks} ${outcome.pageBlocks === 1 ? 'bloco' : 'blocos'}`);
  }
  if (outcome.certificateCreated) partes.push('modelo de certificado criado');
  if (outcome.trackCreated) partes.push('trilha inicial "Trilha geral" criada (renomeie nas chamadas)');

  const avisos: string[] = [];
  if (outcome.plan.page === 'SKIP_NO_PERMISSION') avisos.push('a página fica para quem pode editá-la');
  if (outcome.plan.certificate === 'SKIP_NO_PERMISSION') {
    avisos.push('o modelo de certificado fica para quem gerencia o evento');
  }
  if (outcome.plan.track === 'SKIP_NO_PERMISSION') avisos.push('a trilha temática fica para quem gerencia trilhas');
  if (outcome.failed.length > 0) {
    avisos.push(
      `não foi possível preparar ${outcome.failed
        .map((peca) =>
          peca === 'page' ? 'a página' : peca === 'track' ? 'a trilha inicial' : 'o modelo de certificado',
        )
        .join(' nem ')} agora — faça pelo painel do evento`,
    );
  }

  const nome = template?.label ?? 'template';
  const feito = `Template ${nome}: ${juntar(partes)}.`;

  return avisos.length > 0 ? `${feito} Atenção: ${juntar(avisos)}.` : feito;
}

function juntar(itens: readonly string[]): string {
  if (itens.length <= 1) return itens.join('');

  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
}

/**
 * Serializa apenas tokens estruturados na query pós-redirect de criação de evento,
 * sem nunca refletir texto livre da URL na tela.
 */
export function buildEventCreatedQuery(
  outcome: EventTemplateOutcome | null,
  modulesFromTemplate: boolean,
): URLSearchParams {
  const query = new URLSearchParams({ criado: '1' });
  if (!outcome) return query;

  query.set('tpl', outcome.template);
  query.set('mod', modulesFromTemplate ? '1' : '0');
  if (outcome.pageBlocks > 0) query.set('blocos', String(outcome.pageBlocks));
  if (outcome.certificateCreated) query.set('cert', '1');
  if (outcome.trackCreated) query.set('trilha', '1');

  const skips: string[] = [];
  if (outcome.plan.page === 'SKIP_NO_PERMISSION') skips.push('page');
  if (outcome.plan.certificate === 'SKIP_NO_PERMISSION') skips.push('certificate');
  if (outcome.plan.track === 'SKIP_NO_PERMISSION') skips.push('track');
  if (skips.length > 0) query.set('skip', skips.join(','));
  if (outcome.failed.length > 0) query.set('fail', outcome.failed.join(','));

  return query;
}

const VALID_FAILED_PARTS = new Set<'page' | 'certificate' | 'track'>(['page', 'certificate', 'track']);

/** Reconstrói com segurança a frase de confirmação da criação a partir de tokens validados. */
export function parseEventCreatedNotice(params: Record<string, string | undefined>): string | null {
  if (params.criado !== '1') return null;

  const templateId = parseEventTemplateId(params.tpl);
  if (!templateId) return 'Evento criado.';

  const rawBlocks = Number(params.blocos ?? '0');
  const pageBlocks = Number.isInteger(rawBlocks) && rawBlocks > 0 ? Math.min(rawBlocks, 50) : 0;
  const skips = new Set((params.skip ?? '').split(',').filter(Boolean));
  const failed = (params.fail ?? '')
    .split(',')
    .filter((item): item is 'page' | 'certificate' | 'track' =>
      VALID_FAILED_PARTS.has(item as 'page' | 'certificate' | 'track'),
    );

  const outcome: EventTemplateOutcome = {
    template: templateId,
    pageBlocks,
    certificateCreated: params.cert === '1',
    trackCreated: params.trilha === '1',
    plan: {
      page: skips.has('page') ? 'SKIP_NO_PERMISSION' : pageBlocks > 0 ? 'CREATE' : 'SKIP_NOT_EMPTY',
      certificate: skips.has('certificate')
        ? 'SKIP_NO_PERMISSION'
        : params.cert === '1'
          ? 'CREATE'
          : 'SKIP_EXISTS',
      track: skips.has('track')
        ? 'SKIP_NO_PERMISSION'
        : params.trilha === '1'
          ? 'CREATE'
          : 'SKIP_NOT_APPLICABLE',
    },
    failed,
  };

  return `Evento criado. ${eventTemplateSummary(outcome, { modulesFromTemplate: params.mod === '1' })}`;
}
