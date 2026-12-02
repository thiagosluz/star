'use client';

import { useState } from 'react';
import { Layers } from 'lucide-react';

import {
  DEFAULT_EVENT_MODULES,
  EVENT_MODULE_CATALOG,
  EVENT_MODULE_KEYS,
  EVENT_MODULE_PRESETS,
  detectEventModulePreset,
  type EventModuleKey,
  type EventModulesConfig,
} from '@/domain/events/event-modules-rules';

/**
 * Seletor de perfil e módulos opcionais para o formulário de criação de evento.
 *
 * Emite campos ocultos `modulesConfigured=1` e `module_<key>=true|false` dentro
 * do `<AdminForm>` de `/administracao/eventos/novo` para que o evento já nasça
 * com o painel limpo e ajustado ao porte escolhido (FASE 158).
 */
export function EventModulesCreateFields({
  initialModules = DEFAULT_EVENT_MODULES,
}: {
  initialModules?: EventModulesConfig;
}) {
  const [modules, setModules] = useState<EventModulesConfig>(initialModules);
  const activePreset = detectEventModulePreset(modules);

  function toggleModule(key: EventModuleKey, checked: boolean) {
    setModules((prev) => ({ ...prev, [key]: checked }));
  }

  return (
    <div
      className="space-y-4 border-t border-border pt-5"
      data-testid="event-create-modules-section"
    >
      <input type="hidden" name="modulesConfigured" value="1" />
      {EVENT_MODULE_KEYS.map((key) => (
        <input key={key} type="hidden" name={`module_${key}`} value={String(modules[key])} />
      ))}

      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-foreground">Módulos ativos do evento</h3>
        <p className="text-xs text-muted-foreground">
          Escolha um perfil pronto ou ligue apenas o que este evento utiliza para já nascer com o
          painel limpo e focado.
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Perfis prontos em 1 clique
        </p>
        <div className="grid gap-2.5 sm:grid-cols-3">
          {EVENT_MODULE_PRESETS.map((preset) => {
            const isSelected = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`event-create-preset-${preset.id.toLowerCase()}`}
                onClick={() => setModules({ ...preset.modules })}
                className={`rounded-lg border p-3 text-left transition ${
                  isSelected
                    ? 'border-brand bg-primary-soft/40'
                    : 'border-border bg-background hover:bg-muted/40'
                }`}
              >
                <p className="text-xs font-semibold text-foreground">{preset.label}</p>
                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Módulos opcionais visíveis no painel do evento
        </p>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {EVENT_MODULE_CATALOG.map((mod) => (
            <label
              key={mod.key}
              className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-background p-3 transition hover:border-primary/40"
            >
              <input
                type="checkbox"
                checked={modules[mod.key]}
                onChange={(e) => toggleModule(mod.key, e.target.checked)}
                className="mt-0.5 accent-brand"
                data-testid={`event-create-module-${mod.key}`}
              />
              <span className="min-w-0 space-y-0.5">
                <span className="block text-xs font-semibold text-foreground">{mod.label}</span>
                <span className="block text-xs text-muted-foreground leading-relaxed">
                  {mod.description}
                </span>
              </span>
            </label>
          ))}
        </div>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Layers className="size-3.5 shrink-0" aria-hidden />
          Você pode ligar ou desligar qualquer módulo depois em Dados do evento sem perder dados.
        </p>
      </div>
    </div>
  );
}
