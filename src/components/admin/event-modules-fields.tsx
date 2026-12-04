'use client';

import { useState } from 'react';
import { Layers, Sparkles } from 'lucide-react';

import {
  DEFAULT_EVENT_MODULES,
  EVENT_MODULE_CATALOG,
  EVENT_MODULE_KEYS,
  EVENT_MODULE_PRESETS,
  detectEventModulePreset,
  type EventModuleKey,
  type EventModulesConfig,
} from '@/domain/events/event-modules-rules';
import { EVENT_TEMPLATES, type EventTemplateId } from '@/domain/events/event-templates';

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
  const [templateId, setTemplateId] = useState<EventTemplateId | ''>('');
  const activePreset = detectEventModulePreset(modules);

  /**
   * Escolher um template PRÉ-MARCA os módulos dele — a pessoa continua podendo
   * mudar qualquer um. A página e o certificado do template o servidor aplica depois
   * de criar o evento (FASE 176); sem JavaScript, o template chega pelo rádio e os
   * módulos ficam como estiverem marcados, e a resposta diz isso.
   */
  function pickTemplate(id: EventTemplateId | '') {
    setTemplateId(id);
    const template = EVENT_TEMPLATES.find((candidate) => candidate.id === id);
    if (template) setModules({ ...template.modules });
  }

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

      <fieldset className="space-y-2" data-testid="event-create-templates">
        <legend className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Sparkles className="size-4 text-primary" aria-hidden />
          Comece por um template
        </legend>
        <p className="text-xs text-muted-foreground">
          O template liga os módulos certos e, depois de criar o evento, monta a página em
          rascunho e o modelo de certificado. Nada é publicado sozinho.
        </p>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {[{ id: '' as const, label: 'Em branco', description: 'Sem página nem certificado prontos: você monta tudo.', highlights: [] as readonly string[] }, ...EVENT_TEMPLATES].map(
            (template) => {
              const selecionado = templateId === template.id;
              return (
                <label
                  key={template.id || 'em-branco'}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${
                    selecionado ? 'border-brand bg-primary-soft/40' : 'border-border bg-background hover:bg-muted/40'
                  }`}
                  data-testid={`event-create-template-${template.id ? template.id.toLowerCase() : 'em-branco'}`}
                >
                  <input
                    type="radio"
                    name="templateId"
                    value={template.id}
                    checked={selecionado}
                    onChange={() => pickTemplate(template.id)}
                    className="mt-0.5 accent-brand"
                  />
                  <span className="min-w-0 space-y-1">
                    <span className="block text-xs font-semibold text-foreground">{template.label}</span>
                    <span className="block text-xs leading-relaxed text-muted-foreground">
                      {template.description}
                    </span>
                    {template.highlights.length > 0 ? (
                      <span className="block space-y-0.5 text-xs text-muted-foreground">
                        {template.highlights.map((item) => (
                          <span key={item} className="block">
                            · {item}
                          </span>
                        ))}
                      </span>
                    ) : null}
                  </span>
                </label>
              );
            },
          )}
        </div>
      </fieldset>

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
