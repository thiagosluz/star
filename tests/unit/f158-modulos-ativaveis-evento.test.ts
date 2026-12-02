import { describe, expect, it } from 'vitest';

import { EVENT_AREAS } from '@/domain/events/event-areas';
import {
  DEFAULT_EVENT_MODULES,
  EVENT_MODULE_CATALOG,
  EVENT_MODULE_PRESETS,
  countDisabledEventModules,
  detectEventModulePreset,
  isEventAreaEnabled,
  readEventModules,
} from '@/domain/events/event-modules-rules';

describe('FASE 158 — Módulos ativáveis por evento (ADR-564)', () => {
  it('opera em modo fail-open quando settings.modules está ausente ou malformado', () => {
    expect(readEventModules(null)).toEqual(DEFAULT_EVENT_MODULES);
    expect(readEventModules({})).toEqual(DEFAULT_EVENT_MODULES);
    expect(readEventModules({ modules: 'invalido' })).toEqual(DEFAULT_EVENT_MODULES);
    expect(readEventModules({ modules: { scientific: false, sponsors: 'sim' } })).toEqual({
      ...DEFAULT_EVENT_MODULES,
      scientific: false,
      sponsors: true,
    });
  });

  it('mapeia todas as areaIds do catálogo para áreas reais de EVENT_AREAS e nunca oculta o núcleo essencial', () => {
    const validIds = new Set(EVENT_AREAS.map((area) => area.id));
    for (const mod of EVENT_MODULE_CATALOG) {
      expect(mod.areaIds.length).toBeGreaterThan(0);
      for (const areaId of mod.areaIds) {
        expect(validIds.has(areaId), `areaId inexistente no catálogo: ${areaId}`).toBe(true);
      }
    }

    const allOff = {
      scientific: false,
      sponsors: false,
      finance: false,
      speakers: false,
      demands: false,
      raffles: false,
      survey: false,
      api: false,
    };

    for (const essential of [
      'dados',
      'formulario',
      'programacao',
      'salas',
      'pagina',
      'publico',
      'crachas',
      'confirmacoes',
      'certificados',
    ]) {
      expect(isEventAreaEnabled(essential, allOff)).toBe(true);
    }
  });

  it('oculta exatamente as áreas pertencentes aos módulos desativados', () => {
    const modules = {
      ...DEFAULT_EVENT_MODULES,
      scientific: false,
      sponsors: false,
      finance: false,
    };

    expect(isEventAreaEnabled('chamadas', modules)).toBe(false);
    expect(isEventAreaEnabled('anais', modules)).toBe(false);
    expect(isEventAreaEnabled('reconhecimento', modules)).toBe(false);
    expect(isEventAreaEnabled('patrocinadores', modules)).toBe(false);
    expect(isEventAreaEnabled('midiakit', modules)).toBe(false);
    expect(isEventAreaEnabled('financeiro', modules)).toBe(false);
    expect(isEventAreaEnabled('pesquisa', modules)).toBe(true);
    expect(countDisabledEventModules(modules)).toBe(3);
  });

  it('identifica os 3 perfis prontos (SIMPLE, SYMPOSIUM, FULL) e CUSTOM', () => {
    for (const preset of EVENT_MODULE_PRESETS) {
      expect(detectEventModulePreset(preset.modules)).toBe(preset.id);
    }

    const custom = { ...DEFAULT_EVENT_MODULES, raffles: false };
    expect(detectEventModulePreset(custom)).toBe('CUSTOM');
  });

  it('perfil Workshop / Evento Simples reduz substancialmente a quantidade de cartões na raiz', () => {
    const simple = EVENT_MODULE_PRESETS.find((p) => p.id === 'SIMPLE')!;
    const visibleInSimple = EVENT_AREAS.filter((area) =>
      isEventAreaEnabled(area.id, simple.modules),
    );
    expect(visibleInSimple.length).toBeLessThan(EVENT_AREAS.length);
    expect(countDisabledEventModules(simple.modules)).toBe(6);
  });
});
