'use client';

import { useEffect, useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { ArrowRight, CheckCircle2, Clock, Gift, Loader2, Lock, Target } from 'lucide-react';

import type { CardPalette } from '@/domain/gamification/card-rules';
import { RARITY_LABELS } from '@/domain/gamification/card-rules';
import { missionTextView, splitMissionBoard } from '@/domain/gamification/achievements-view-rules';
import type { CardRarity } from '@/domain/gamification/types';
import { AppLink } from '@/components/ui/app-link';

import type { GamificationActionState } from '@/app/actions/gamification-actions';
import { celebrate } from '@/components/gamification/celebration';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Painel de missões
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE O RESGATE É UM BOTÃO, E NÃO AUTOMÁTICO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A recompensa automática é invisível: o participante cumpre uma meta e nada
 *  acontece na tela. O resgate explícito transforma o cumprimento em um momento —
 *  com confete, XP aparecendo e carta sendo revelada. É o retorno que faz o
 *  sistema valer a pena para quem participa.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export interface MissionItem {
  taskDefinitionId: string;
  name: string;
  description: string | null;
  kindLabel: string;
  triggerLabel: string;
  xpReward: number;
  rewardCardSlug: string | null;
  /** A carta-prêmio com a cor dela: "+ carta Veterano do Evento" diz mais que um slug. */
  rewardCard?: { name: string; rarity: CardRarity; palette: CardPalette } | null;
  /** O botão "ir fazer" — `href` já completo, montado no servidor (FASE 178 · B4). */
  destination?: { label: string; href: string } | null;
  /** "Até 12/12, 23:59" — só quando a missão tem prazo. */
  deadlineLabel?: string | null;
  progress: number;
  target: number;
  ratio: number;
  status: string;
  claimable: boolean;
  statusLabel: string;
  /** "Libera ao concluir “X”" enquanto a anterior trava esta (FASE 180 · ADR-636). */
  lockedLabel?: string | null;
}

function ClaimButton({ label }: { label: string }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      data-testid="mission-claim"
      className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
      ) : (
        <Gift className="size-3.5" aria-hidden />
      )}
      {pending ? 'Resgatando…' : label}
    </button>
  );
}

function MissionRow({
  mission,
  tenantSlug,
  action,
}: {
  mission: MissionItem;
  tenantSlug: string;
  action: (prev: GamificationActionState | null, formData: FormData) => Promise<GamificationActionState>;
}) {
  const [state, formAction] = useActionState<GamificationActionState | null, FormData>(action, null);

  useEffect(() => {
    if (state?.ok && state.data) {
      const leveledUp = Boolean(state.data.leveledUp) || Boolean(state.data.prestiged);
      const cards = Array.isArray(state.data.cards) ? state.data.cards.length : 0;
      celebrate({ intensity: leveledUp ? 'high' : cards > 0 ? 'medium' : 'low' });
    }
  }, [state]);

  const percent = Math.round(mission.ratio * 100);
  /** O botão de ir fazer só faz sentido enquanto a missão ainda pede algo. */
  const locked = Boolean(mission.lockedLabel);
  const open = !locked && (mission.status === 'NOT_STARTED' || mission.status === 'IN_PROGRESS');

  const text = missionTextView({ description: mission.description, instruction: mission.triggerLabel });
  const done = mission.status === 'CLAIMED' || mission.status === 'EXPIRED';
  /** Contador só quando há o que contar: "0 de 1" ao lado de uma missão que nem começou é ruído. */
  const showCount = !done && (mission.target > 1 || mission.progress > 0);
  /** Barra vazia repete "não começou"; a cheia da resgatada repete o selo "Resgatada". */
  const showBar = mission.claimable || (!done && mission.progress > 0);

  return (
    <li
      className={`space-y-2 rounded-lg border bg-card p-4 ${locked ? 'border-dashed border-border' : 'border-border'} ${
        mission.claimable ? 'border-warning/60' : ''
      }`}
      data-testid={`mission-${mission.taskDefinitionId}`}
      data-status={mission.status}
      data-locked={locked ? 'true' : undefined}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {locked ? (
              <Lock className="size-3.5 text-muted-foreground" aria-hidden />
            ) : done ? (
              <CheckCircle2 className="size-3.5 text-success-strong" aria-hidden />
            ) : (
              <Target className="size-3.5 text-muted-foreground" aria-hidden />
            )}
            {mission.name}
            <span
              className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"
              data-testid={`mission-kind-${mission.taskDefinitionId}`}
            >
              {mission.kindLabel}
            </span>
          </p>
          {text.description ? <p className="text-xs text-muted-foreground">{text.description}</p> : null}
          {text.instruction ? (
            <p className="text-xs text-muted-foreground" data-testid={`mission-instruction-${mission.taskDefinitionId}`}>
              {text.description ? 'Como cumprir: ' : ''}
              {text.instruction}
            </p>
          ) : null}
          {mission.deadlineLabel && open ? (
            <p
              className="flex items-center gap-1 text-xs font-medium text-warning-strong"
              data-testid={`mission-deadline-${mission.taskDefinitionId}`}
            >
              <Clock className="size-3" aria-hidden />
              {mission.deadlineLabel}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {showCount ? (
            <span className="text-xs tabular-nums text-muted-foreground" data-testid={`mission-count-${mission.taskDefinitionId}`}>
              {mission.progress} de {mission.target}
            </span>
          ) : null}

          {mission.xpReward > 0 ? (
            <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium tabular-nums">
              +{mission.xpReward} XP
            </span>
          ) : null}

          {mission.rewardCard ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-xs font-medium"
              data-testid={`mission-reward-card-${mission.taskDefinitionId}`}
              title={`Carta ${RARITY_LABELS[mission.rewardCard.rarity]}`}
            >
              <span
                aria-hidden
                className="inline-block size-3 rounded-sm"
                style={{
                  backgroundImage: `linear-gradient(160deg, ${mission.rewardCard.palette.secondary}, ${mission.rewardCard.palette.primary})`,
                }}
              />
              + carta {mission.rewardCard.name}
            </span>
          ) : null}

          {locked ? (
            <span
              className="text-xs font-medium text-muted-foreground"
              data-testid={`mission-locked-${mission.taskDefinitionId}`}
            >
              {mission.lockedLabel}
            </span>
          ) : mission.claimable ? (
            <form action={formAction}>
              <input type="hidden" name="tenantSlug" value={tenantSlug} />
              <input type="hidden" name="taskDefinitionId" value={mission.taskDefinitionId} />
              <ClaimButton label="Resgatar" />
            </form>
          ) : done ? (
            <span
              className="text-xs font-medium text-muted-foreground"
              data-testid={`mission-status-${mission.taskDefinitionId}`}
            >
              {mission.statusLabel}
            </span>
          ) : null}
        </div>
      </div>

      {showBar ? (
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${
            mission.status === 'CLAIMED'
              ? 'bg-success'
              : mission.claimable
                ? 'bg-warning'
                : 'bg-primary'
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
      ) : null}

      {open && mission.destination ? (
        <AppLink
          href={mission.destination.href}
          className="inline-flex min-h-6 items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
          data-testid={`mission-destination-${mission.taskDefinitionId}`}
        >
          {mission.destination.label}
          <ArrowRight className="size-3" aria-hidden />
        </AppLink>
      ) : null}

      {state ? (
        <p
          role={state.ok ? undefined : 'alert'}
          className={`flex items-center gap-1.5 text-xs ${
            state.ok ? 'text-success-strong' : 'text-destructive'
          }`}
          data-testid={`mission-feedback-${mission.taskDefinitionId}`}
        >
          {state.ok ? <CheckCircle2 className="size-3.5" aria-hidden /> : null}
          {state.message}
        </p>
      ) : null}
    </li>
  );
}

export function MissionList({
  missions,
  tenantSlug,
  action,
}: {
  missions: readonly MissionItem[];
  tenantSlug: string;
  action: (prev: GamificationActionState | null, formData: FormData) => Promise<GamificationActionState>;
}) {
  if (missions.length === 0) {
    return (
      <p className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
        Nenhuma missão disponível no momento. Participe das atividades do evento para desbloquear
        novas metas.
      </p>
    );
  }

  const row = (mission: MissionItem) => (
    <MissionRow key={mission.taskDefinitionId} mission={mission} tenantSlug={tenantSlug} action={action} />
  );
  const board = splitMissionBoard(missions.map((mission) => ({ ...mission, locked: Boolean(mission.lockedLabel) })));

  /** Um grupo só: o título dele repetiria o da seção. */
  if (board.length <= 1) {
    return (
      <ul className="space-y-3" data-testid="mission-list">
        {missions.map(row)}
      </ul>
    );
  }

  /**
   * Os grupos seguem a ordem da ação (FASE 194 · ADR-693): resgatar, continuar, começar e,
   * recolhido no fim, o que já acabou — no celular a lista era a página inteira.
   */
  return (
    <div className="space-y-5" data-testid="mission-list">
      {board.map((group) =>
        group.section === 'DONE' ? (
          <details key={group.section} className="group" data-testid="mission-section-DONE">
            <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {group.label} ({group.missions.length})
            </summary>
            <ul className="mt-2 space-y-3">{group.missions.map(row)}</ul>
          </details>
        ) : (
          <section key={group.section} className="space-y-2" data-testid={`mission-section-${group.section}`}>
            <h3
              className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide ${
                group.section === 'READY' ? 'text-warning-strong' : 'text-muted-foreground'
              }`}
            >
              {group.section === 'READY' ? <Gift className="size-3.5" aria-hidden /> : null}
              {group.label} ({group.missions.length})
            </h3>
            <ul className="space-y-3">{group.missions.map(row)}</ul>
          </section>
        ),
      )}
    </div>
  );
}
