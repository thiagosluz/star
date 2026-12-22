'use client';

import { useOptimistic, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, Layers, Loader2, Save } from 'lucide-react';

import type { EventModulesActionState } from '@/app/actions/event-modules-actions';
import {
  EVENT_MODULE_CATALOG,
  EVENT_MODULE_KEYS,
  EVENT_MODULE_PRESETS,
  detectEventModulePreset,
  type EventModuleKey,
  type EventModulesConfig,
} from '@/domain/events/event-modules-rules';
import { Button, toast } from '@/components/ui';

export function EventModulesPanel({
  tenantSlug,
  eventId,
  initialModules,
  action,
}: {
  tenantSlug: string;
  eventId: string;
  initialModules: EventModulesConfig;
  action: (
    prev: EventModulesActionState | null,
    formData: FormData,
  ) => Promise<EventModulesActionState>;
}) {
  const router = useRouter();
  const [modules, setModules] = useState<EventModulesConfig>(initialModules);
  const [optimisticModules, setOptimisticModules] = useOptimistic(modules);
  const [state, setState] = useState<EventModulesActionState | null>(null);
  const [isPending, startTransition] = useTransition();

  const activePreset = detectEventModulePreset(optimisticModules);

  function toggleModule(key: EventModuleKey, checked: boolean) {
    setModules((prev) => ({ ...prev, [key]: checked }));
  }

  function applyPreset(next: EventModulesConfig) {
    setModules({ ...next });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submittedModules = { ...modules };
    const formData = new FormData();
    formData.set('tenantSlug', tenantSlug);
    formData.set('eventId', eventId);
    for (const key of EVENT_MODULE_KEYS) {
      formData.set(`module_${key}`, String(submittedModules[key]));
    }

    startTransition(async () => {
      setOptimisticModules(submittedModules);
      const next = await action(state, formData);
      setState(next);
      if (next.ok) {
        setModules(next.modules);
        toast.success(next.message);
        router.refresh();
      } else {
        toast.error(next.message);
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" data-testid="event-modules-form">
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
                data-testid={`event-modules-preset-${preset.id.toLowerCase()}`}
                onClick={() => applyPreset(preset.modules)}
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
                checked={optimisticModules[mod.key]}
                onChange={(e) => toggleModule(mod.key, e.target.checked)}
                className="mt-0.5 accent-brand"
                data-testid={`event-module-toggle-${mod.key}`}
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
          Desativar um módulo apenas limpa o painel do evento — nenhum dado já cadastrado é apagado.
        </p>
      </div>

      {state ? (
        <div
          role={state.ok ? 'status' : 'alert'}
          data-testid="event-modules-feedback"
          className={`flex items-start gap-2 rounded-lg border border-border bg-background p-3 text-xs ${
            state.ok ? 'text-success-strong' : 'text-destructive'
          }`}
        >
          {state.ok ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          ) : (
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          )}
          <span className="font-medium">{state.message}</span>
        </div>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" size="sm" variant="outline" disabled={isPending} data-testid="event-modules-save">
          {isPending ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
          ) : (
            <Save className="size-3.5" aria-hidden />
          )}
          {isPending ? 'Salvando módulos…' : 'Salvar módulos do evento'}
        </Button>
      </div>
    </form>
  );
}
