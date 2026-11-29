'use client';

import { useActionState, useState } from 'react';
import { CheckCircle2, AlertCircle, SlidersHorizontal, Save } from 'lucide-react';

import type { ActionState } from '@/app/actions/review-actions';
import { Checkbox, Input, Label, SubmitButton } from '@/components/ui';

export interface ReviewerProfileTrackOption {
  id: string;
  name: string;
  eventTitle: string;
}

export interface ReviewerProfileInitial {
  declaredInstitution: string;
  expertiseKeywords: string[];
  preferredTrackIds: string[];
  maxConcurrentAssignments: number;
  isAvailable: boolean;
  configured: boolean;
}

/**
 * Cartão recolhível "Meu perfil de avaliador" em `/revisoes` (FASE 139 · ADR-536).
 *
 * Permite ao revisor informar instituição (prevenção de conflito de interesse),
 * palavras-chave de especialidade, trilhas de atuação, teto de pareceres e
 * disponibilidade — alimentando diretamente o motor de afinidade do comitê.
 */
export function ReviewerProfileCard({
  tenantSlug,
  initial,
  tracks,
  action,
}: {
  tenantSlug: string;
  initial: ReviewerProfileInitial;
  tracks: ReviewerProfileTrackOption[];
  action: (prev: ActionState | null, formData: FormData) => Promise<ActionState>;
}) {
  const [state, formAction] = useActionState<ActionState | null, FormData>(action, null);
  const [institution, setInstitution] = useState(initial.declaredInstitution);
  const [keywordsText, setKeywordsText] = useState(initial.expertiseKeywords.join(', '));
  const [selectedTracks, setSelectedTracks] = useState<string[]>(initial.preferredTrackIds);
  const [maxConcurrent, setMaxConcurrent] = useState(String(initial.maxConcurrentAssignments));
  const [isAvailable, setIsAvailable] = useState(initial.isAvailable);

  const toggleTrack = (trackId: string) => {
    setSelectedTracks((prev) =>
      prev.includes(trackId) ? prev.filter((id) => id !== trackId) : [...prev, trackId],
    );
  };

  return (
    <details
      open={!initial.configured}
      className="rounded-lg border border-border bg-card p-5"
      data-testid="reviewer-profile-card"
    >
      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 list-none">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="size-4 text-primary" aria-hidden />
          <span className="text-sm font-semibold text-foreground">
            Meu perfil de avaliador
          </span>
        </div>
        <span
          className={`rounded border px-2 py-0.5 text-xs font-medium ${
            !isAvailable
              ? 'border-warning/40 bg-warning-soft/60 text-warning-strong'
              : initial.configured || state?.ok
                ? 'border-success/40 bg-success-soft/60 text-success-strong'
                : 'border-secondary/50 bg-secondary-soft/60 text-secondary-strong'
          }`}
        >
          {!isAvailable
            ? 'Indisponível no momento'
            : initial.configured || state?.ok
              ? 'Perfil configurado'
              : 'Preencha suas áreas para melhorar as atribuições'}
        </span>
      </summary>

      <form action={formAction} className="mt-4 space-y-4 border-t border-border pt-4">
        <input type="hidden" name="tenantSlug" value={tenantSlug} />

        <p className="text-xs text-muted-foreground">
          Esses dados ajudam o comitê científico a atribuir trabalhos alinhados à sua área e a
          bloquear automaticamente conflitos de interesse por instituição.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="reviewer-institution">Instituição principal</Label>
            <Input
              id="reviewer-institution"
              name="declaredInstitution"
              maxLength={200}
              value={institution}
              onChange={(event) => setInstitution(event.target.value)}
              placeholder="Ex.: Universidade Federal da Bahia (UFBA)"
            />
            <p className="text-xs text-muted-foreground">
              Usada para detectar conflito de interesse com autores da mesma instituição.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reviewer-max-concurrent">Limite de pareceres simultâneos</Label>
            <Input
              id="reviewer-max-concurrent"
              name="maxConcurrentAssignments"
              type="number"
              min={0}
              max={30}
              value={maxConcurrent}
              onChange={(event) => setMaxConcurrent(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">0 = sem limite.</p>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="reviewer-keywords">Palavras-chave de especialidade</Label>
            <Input
              id="reviewer-keywords"
              name="expertiseKeywords"
              maxLength={600}
              value={keywordsText}
              onChange={(event) => setKeywordsText(event.target.value)}
              placeholder="Ex.: inteligência artificial, educação inclusiva, saúde pública"
            />
            <p className="text-xs text-muted-foreground">
              Separe por vírgula (até 20 termos). Aumentam sua afinidade com trabalhos do tema.
            </p>
          </div>
        </div>

        {tracks.length > 0 ? (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">
              Trilhas em que pode avaliar
            </legend>
            <p className="text-xs text-muted-foreground">
              Deixe tudo desmarcado se puder avaliar qualquer trilha.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {tracks.map((track) => {
                const checked = selectedTracks.includes(track.id);
                return (
                  <label
                    key={track.id}
                    className="flex items-start gap-2 rounded-md border border-border bg-surface-low/50 px-3 py-2 text-xs"
                  >
                    <input
                      type="checkbox"
                      name="preferredTrackIds"
                      value={track.id}
                      checked={checked}
                      onChange={() => toggleTrack(track.id)}
                      className="mt-0.5"
                    />
                    <span>
                      <span className="font-medium text-foreground">{track.name}</span>
                      <span className="block text-muted-foreground">{track.eventTitle}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : null}

        <div className="flex items-center gap-2">
          <Checkbox
            id="reviewer-available"
            name="isAvailable"
            checked={isAvailable}
            onChange={(event) => setIsAvailable(event.target.checked)}
          />
          <Label htmlFor="reviewer-available">
            Estou disponível para receber novas atribuições de parecer
          </Label>
        </div>

        {state && !state.ok ? (
          <p
            role="alert"
            className="flex items-center gap-1.5 text-xs text-destructive"
            data-testid="reviewer-profile-error"
          >
            <AlertCircle className="size-3.5 shrink-0" aria-hidden />
            {state.message}
          </p>
        ) : null}

        {state?.ok ? (
          <p
            role="status"
            className="flex items-center gap-1.5 text-xs font-medium text-success-strong"
            data-testid="reviewer-profile-saved"
          >
            <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
            {state.message}
          </p>
        ) : null}

        <div>
          <SubmitButton
            label="Salvar perfil de avaliador"
            pendingLabel="Salvando…"
            icon={<Save className="size-4" aria-hidden />}
            showSpinner={false}
          />
        </div>
      </form>
    </details>
  );
}
