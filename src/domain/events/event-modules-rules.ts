/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — MÓDULOS ATIVÁVEIS POR EVENTO (FASE 158 · ADR-564)
 *
 *  Reduz a carga cognitiva na raiz do evento permitindo ocultar módulos opcionais
 *  (ex.: Trabalhos/Anais, Patrocínio/Mídia Kit, Finanças, Sorteios) em eventos
 *  mais simples sem apagar dados nem bloquear rotas diretas.
 *
 *  Regra fail-open: eventos antigos sem `settings.modules` mantêm TODOS os
 *  módulos ligados por padrão.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export const EVENT_MODULE_KEYS = [
  'scientific',
  'sponsors',
  'finance',
  'speakers',
  'demands',
  'raffles',
  'survey',
  'api',
] as const;

export type EventModuleKey = (typeof EVENT_MODULE_KEYS)[number];

export type EventModulesConfig = Record<EventModuleKey, boolean>;

export interface EventModuleDefinition {
  key: EventModuleKey;
  label: string;
  description: string;
  /** IDs de `EVENT_AREAS` ocultados quando este módulo está desativado. */
  areaIds: readonly string[];
}

export const EVENT_MODULE_CATALOG: readonly EventModuleDefinition[] = [
  {
    key: 'scientific',
    label: 'Trabalhos, Comitê & Anais',
    description: 'Chamadas de propostas, revisão por pares, reconhecimento do comitê e publicação de Anais.',
    areaIds: ['chamadas', 'anais', 'reconhecimento'],
  },
  {
    key: 'sponsors',
    label: 'Patrocinadores & Mídia Kit',
    description: 'Cotas, logos na vitrine, leads no estande e Mídia Kit interativo com PDF.',
    areaIds: ['patrocinadores', 'midiakit'],
  },
  {
    key: 'finance',
    label: 'Finanças & Fomento',
    description: 'Orçamento, editais (CNPq/CAPES/FAPs), livro-razão e prestação de contas.',
    areaIds: ['financeiro'],
  },
  {
    key: 'speakers',
    label: 'Palestrantes',
    description: 'Perfis públicos, convites, portal do palestrante e materiais de apoio.',
    areaIds: ['palestrantes'],
  },
  {
    key: 'demands',
    label: 'Equipes & Demandas (Kanban)',
    description: 'Equipes internas do evento e quadro Kanban de tarefas com prazos.',
    areaIds: ['equipes', 'demandas'],
  },
  {
    key: 'raffles',
    label: 'Sorteios',
    description: 'Rodadas de sorteio, telão público ao vivo e trilha auditável.',
    areaIds: ['sorteios'],
  },
  {
    key: 'survey',
    label: 'Pesquisa Pós-Evento (NPS)',
    description: 'Questionário de satisfação, cálculo de NPS, gráficos e relatório PDF.',
    areaIds: ['pesquisa'],
  },
  {
    key: 'api',
    label: 'API Pública de Leitura (v1)',
    description: 'Chave de acesso e endpoints JSON para integração com sites externos.',
    areaIds: ['api'],
  },
] as const;

export const DEFAULT_EVENT_MODULES: EventModulesConfig = {
  scientific: true,
  sponsors: true,
  finance: true,
  speakers: true,
  demands: true,
  raffles: true,
  survey: true,
  api: true,
};

export type EventModulePresetId = 'SIMPLE' | 'SYMPOSIUM' | 'FULL';

export interface EventModulePreset {
  id: EventModulePresetId;
  label: string;
  description: string;
  modules: EventModulesConfig;
}

export const EVENT_MODULE_PRESETS: readonly EventModulePreset[] = [
  {
    id: 'SIMPLE',
    label: 'Workshop / Evento Simples',
    description: 'Painel enxuto: inscrições, programação, crachás, certificados, palestrantes e pesquisa.',
    modules: {
      scientific: false,
      sponsors: false,
      finance: false,
      speakers: true,
      demands: false,
      raffles: false,
      survey: true,
      api: false,
    },
  },
  {
    id: 'SYMPOSIUM',
    label: 'Simpósio / Encontro',
    description: 'Adiciona submissão de trabalhos, Anais, equipes Kanban e patrocínio.',
    modules: {
      scientific: true,
      sponsors: true,
      finance: false,
      speakers: true,
      demands: true,
      raffles: false,
      survey: true,
      api: false,
    },
  },
  {
    id: 'FULL',
    label: 'Congresso Completo',
    description: 'Todos os 8 módulos ativos: científico, patrocínio, finanças/fomento, sorteios e API.',
    modules: { ...DEFAULT_EVENT_MODULES },
  },
] as const;

const AREA_TO_MODULE: ReadonlyMap<string, EventModuleKey> = new Map(
  EVENT_MODULE_CATALOG.flatMap((mod) => mod.areaIds.map((areaId) => [areaId, mod.key] as const)),
);

/**
 * Leitor tolerante (fail-open) de `Event.settings.modules`.
 * Chaves ausentes ou inválidas assumem `true` para nunca quebrar eventos legados.
 */
export function readEventModules(settings: unknown): EventModulesConfig {
  const result: EventModulesConfig = { ...DEFAULT_EVENT_MODULES };
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    return result;
  }

  const rawModules = (settings as Record<string, unknown>).modules;
  if (!rawModules || typeof rawModules !== 'object' || Array.isArray(rawModules)) {
    return result;
  }

  const record = rawModules as Record<string, unknown>;
  for (const key of EVENT_MODULE_KEYS) {
    if (typeof record[key] === 'boolean') {
      result[key] = record[key];
    }
  }

  return result;
}

/** Verifica se uma área de `EVENT_AREAS` está visível dada a configuração de módulos. */
export function isEventAreaEnabled(areaId: string, modules: EventModulesConfig): boolean {
  const modKey = AREA_TO_MODULE.get(areaId);
  if (!modKey) return true;
  return modules[modKey];
}

/** Conta quantos módulos opcionais estão desligados no evento. */
export function countDisabledEventModules(modules: EventModulesConfig): number {
  return EVENT_MODULE_KEYS.filter((key) => !modules[key]).length;
}

/** Identifica se a configuração atual corresponde exatamente a um dos 3 perfis prontos. */
export function detectEventModulePreset(modules: EventModulesConfig): EventModulePresetId | 'CUSTOM' {
  for (const preset of EVENT_MODULE_PRESETS) {
    const matches = EVENT_MODULE_KEYS.every((key) => preset.modules[key] === modules[key]);
    if (matches) return preset.id;
  }
  return 'CUSTOM';
}
