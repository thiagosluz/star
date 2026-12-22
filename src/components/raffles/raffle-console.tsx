'use client';

import { useActionState, useEffect, useMemo, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { AlertTriangle, Eye, Loader2, MonitorPlay, Radio, Sparkles, Trophy, UserCheck, Users } from 'lucide-react';

import type { RaffleActionState } from '@/app/actions/raffle-actions';
import { celebrate } from '@/components/gamification/celebration';
import { ConfirmDraw } from '@/components/raffles/confirm-draw';
import {
  DEFAULT_ALTERNATES,
  DEFAULT_ANNOUNCE_MODE,
  drawConfirmationText,
  eligibilityShortfall,
  type RaffleAnnounceMode,
} from '@/domain/raffles/raffle-screen-rules';
import { concordarPt } from '@/domain/shared/text-rules';
import { PLATFORM_TIME_ZONE } from '@/domain/shared/intl-format';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Console de sorteio
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O FLUXO EM DOIS PASSOS, E POR QUE ELE É ASSIM
 *  ─────────────────────────────────────────────────────────────────────────────
 *      1. CONFERIR  → mostra quem é elegível e com quantos minutos
 *      2. SORTEAR   → executa e revela, um a um
 *
 *  O passo 1 não é enfeite: descobrir no palco que a lista estava errada (o piso
 *  de minutos alto demais, a data trocada, o credenciamento incompleto) não tem
 *  volta — o resultado já foi anunciado. Conferir antes é a única defesa.
 *
 *  A REVELAÇÃO É ESCALONADA e usa a preferência de movimento do sistema: quem
 *  pediu `prefers-reduced-motion` vê a lista completa de uma vez, sem suspense.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

interface EligibleEntry {
  userId: string;
  userName: string;
  minutes: number;
}

interface WinnerEntry {
  position: number;
  userId: string;
  userName: string;
  minutes: number;
  kind?: 'WINNER' | 'ALTERNATE';
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  PRÉVIA AO VIVO DO CREDENCIAMENTO (item G7 · FASE 22, item G13)
 * ─────────────────────────────────────────────────────────────────────────────
 *  A contagem de elegíveis era calculada uma vez, no carregamento. No palco, com
 *  gente entrando pela catraca, o número envelhecia em segundos e a única saída era
 *  recarregar a página no meio da apresentação.
 *
 *  A contagem vem da rota `/api/events/<id>/raffle-live` — a MESMA função que a
 *  apuração usa, para que a tela nunca mostre um número diferente do que o sorteio
 *  vai considerar.
 *
 *  O transporte é SSE, com o polling de 5 s como CAMINHO DE VOLTA: o servidor manda
 *  o número quando ele muda, e a tela não pergunta nada. Se o navegador não tiver
 *  `EventSource` ou um proxy derrubar o fluxo, a tela volta a perguntar — em vez de
 *  congelar o número no meio da apresentação. O atributo `data-transport` diz qual
 *  dos dois está em uso, e o texto também ("ao vivo" × "consultado"), para ninguém
 *  confundir um número vivo com um número parado (ADR-138).
 */
function LiveEligibility({
  tenantSlug,
  eventId,
  query,
  winners,
  alternates,
  onCount,
}: {
  tenantSlug: string;
  eventId: string;
  query: string;
  winners: string;
  alternates: string;
  /** A confirmação da apuração repete a contagem: o pai precisa dela (FASE 195). */
  onCount?: (count: number | null) => void;
}) {
  const [state, setState] = useState<{
    eligibleCount: number;
    lastCheckInAt: string | null;
    sampledAt: string;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [live, setLive] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let source: EventSource | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let controller: AbortController | null = null;

    const url = `/api/events/${eventId}/raffle-live?tenantSlug=${encodeURIComponent(tenantSlug)}&${query}`;

    const apply = (payload: {
      ok: boolean;
      eligibleCount?: number;
      lastCheckInAt?: string | null;
      sampledAt?: string;
    }) => {
      if (cancelled) return;

      if (!payload.ok) {
        setFailed(true);
        return;
      }

      setFailed(false);
      onCount?.(payload.eligibleCount ?? 0);
      setState({
        eligibleCount: payload.eligibleCount ?? 0,
        lastCheckInAt: payload.lastCheckInAt ?? null,
        sampledAt: payload.sampledAt ?? new Date().toISOString(),
      });
    };

    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  O CAMINHO DE VOLTA: POLLING QUANDO O FLUXO NÃO ESTÁ DISPONÍVEL (FASE 22)
     * ─────────────────────────────────────────────────────────────────────────────
     *  A tela vive no PALCO: se o `EventSource` não existir no navegador ou o fluxo
     *  for derrubado por um proxy que não o suporta, é melhor voltar a perguntar de
     *  5 em 5 segundos do que deixar o organizador com um número congelado. O caminho
     *  antigo continua existindo na rota (`Accept` sem `text/event-stream`), então a
     *  degradação é só de transporte — e o rótulo diz qual dos dois está em uso.
     */
    const startPolling = () => {
      const load = async () => {
        try {
          controller = controller ?? new AbortController();

          const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
          apply((await response.json()) as { ok: boolean });
        } catch {
          if (!cancelled) setFailed(true);
        }
      };

      void load();
      pollTimer = setInterval(() => void load(), 5_000);
    };

    if (typeof EventSource === 'undefined') {
      startPolling();
    } else {
      source = new EventSource(url);

      source.addEventListener('open', () => {
        if (!cancelled) setLive(true);
      });

      source.addEventListener('live', (event) => {
        try {
          apply(JSON.parse((event as MessageEvent<string>).data) as { ok: boolean });
        } catch {
          // Evento malformado não pode derrubar a tela do palco.
        }
      });

      source.addEventListener('error', () => {
        if (cancelled) return;

        /**
         * `CONNECTING` = o próprio `EventSource` está reconectando (o caso normal de
         * uma rede instável). Só quando ele desiste (`CLOSED`) é que vale trocar de
         * transporte — senão os dois caminhos rodariam ao mesmo tempo.
         */
        if (source?.readyState === EventSource.CLOSED) {
          setLive(false);
          source.close();
          source = null;
          startPolling();
        }
      });
    }

    return () => {
      cancelled = true;
      source?.close();
      if (pollTimer) clearInterval(pollTimer);
      controller?.abort();
    };
  }, [tenantSlug, eventId, query, onCount]);

  const shortfall = eligibilityShortfall({
    eligible: state ? state.eligibleCount : null,
    winners,
    alternates,
  });

  return (
    <div className="space-y-1">
    <p
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border bg-surface-low px-3 py-2 text-xs text-muted-foreground"
      data-testid="raffle-live"
      data-eligible={state?.eligibleCount ?? -1}
      data-transport={live ? 'sse' : 'polling'}
    >
      <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
        <Radio className="size-3.5 animate-pulse text-primary" aria-hidden />
        {state ? concordarPt(`${state.eligibleCount} elegível(is) agora`) : 'Contando elegíveis…'}
      </span>
      {state?.lastCheckInAt ? (
        <span suppressHydrationWarning>
          último check-in às{' '}
          {new Date(state.lastCheckInAt).toLocaleTimeString('pt-BR', { timeZone: PLATFORM_TIME_ZONE,
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
      ) : null}
      <span suppressHydrationWarning>
        {failed
          ? 'não foi possível atualizar agora'
          : state
            ? `${live ? 'ao vivo' : 'consultado'} às ${new Date(state.sampledAt).toLocaleTimeString('pt-BR', { timeZone: PLATFORM_TIME_ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
            : '—'}
      </span>
    </p>
    {/**
     * Menos elegíveis do que vagas: a apuração é válida, mas não é o que a pessoa espera.
     * O aviso vem AQUI, enquanto ela ainda ajusta as regras — não depois do sorteio.
     */}
    {shortfall ? (
      <p className="flex items-center gap-1.5 text-xs text-warning-strong" data-testid="raffle-live-shortfall">
        <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
        {shortfall}
      </p>
    ) : null}
    </div>
  );
}

function SubmitButton({
  label,
  pendingLabel,
  testId,
  icon,
  variant = 'primary',
}: {
  label: string;
  pendingLabel: string;
  testId: string;
  icon: React.ReactNode;
  variant?: 'primary' | 'outline';
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      data-testid={testId}
      className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition disabled:opacity-60 ${
        variant === 'primary'
          ? 'bg-primary text-primary-foreground hover:opacity-90'
          : 'border border-border hover:bg-muted'
      }`}
    >
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {pending ? pendingLabel : label}
    </button>
  );
}

/** Revelação escalonada dos vencedores. */
function WinnerReveal({ winners }: { winners: readonly WinnerEntry[] }) {
  const reduced = prefersReducedMotion();

  /**
   * O estado inicial já considera a preferência de movimento: quem pediu
   * `prefers-reduced-motion` vê a lista completa de imediato, sem suspense.
   *
   * A animação é disparada por TIMERS (assíncronos), e não por `setState` síncrono
   * dentro do efeito — o React Compiler recusa o segundo padrão, e o motivo é
   * bom: setState síncrono em efeito provoca render em cascata.
   *
   * Um novo sorteio REMONTA o componente (a página usa `key` com o hash do
   * resultado), então não é preciso zerar o contador aqui.
   */
  const [revealed, setRevealed] = useState(reduced ? winners.length : 0);

  useEffect(() => {
    if (reduced || winners.length === 0) return;

    const timers = winners.map((_, index) =>
      setTimeout(
        () => {
          setRevealed(index + 1);
          celebrate({ intensity: index + 1 === winners.length ? 'high' : 'low' });
        },
        450 * (index + 1),
      ),
    );

    return () => timers.forEach(clearTimeout);
  }, [reduced, winners]);

  if (winners.length === 0) return null;

  return (
    <ol className="space-y-2" data-testid="winner-reveal">
      {winners.map((winner, index) => (
        <li
          key={winner.userId}
          data-testid={`winner-${winner.position}`}
          data-revealed={index < revealed ? 'true' : 'false'}
          className={`flex items-center justify-between gap-3 rounded-lg border p-3 transition-all duration-500 ${
            index < revealed
              ? 'border-warning/60 bg-warning-soft opacity-100'
              : 'border-border bg-card opacity-20 blur-[2px]'
          }`}
        >
          <span className="flex min-w-0 items-center gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-warning/20 code-data text-sm font-semibold text-warning-strong">
              {winner.position}º
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">
                {index < revealed ? winner.userName : 'Revelando…'}
              </span>
              {index < revealed ? (
                <span className="block text-xs text-muted-foreground">
                  {winner.minutes} min de presença comprovada
                </span>
              ) : null}
            </span>
          </span>

          {index < revealed ? (
            <Trophy className="size-4 shrink-0 text-warning" aria-hidden />
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export function RaffleConsole({
  tenantSlug,
  eventId,
  activities,
  sponsors,
  previewAction,
  drawAction,
  stageAction,
}: {
  tenantSlug: string;
  eventId: string;
  activities: readonly { id: string; title: string; startsAt: string }[];
  sponsors: readonly { id: string; name: string }[];
  previewAction: (prev: RaffleActionState | null, formData: FormData) => Promise<RaffleActionState>;
  drawAction: (prev: RaffleActionState | null, formData: FormData) => Promise<RaffleActionState>;
  stageAction: (prev: RaffleActionState | null, formData: FormData) => Promise<RaffleActionState>;
}) {
  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  ESTADO CONTROLADO — E POR QUE NÃO `defaultValue`
   * ─────────────────────────────────────────────────────────────────────────────
   *  O React 19 RESETA o formulário depois que uma action termina. Com campos não
   *  controlados, clicar em "Conferir elegíveis" apagava tudo o que o organizador
   *  tinha digitado: o piso de minutos voltava a 0 e o sorteio seguinte usava
   *  OUTRA configuração — com resultado diferente do que a prévia mostrou.
   *
   *  O defeito apareceu no E2E (a prévia dizia "1 elegível" e a apuração
   *  considerou 2). Campos controlados mantêm o que foi digitado entre as duas
   *  ações, que é o comportamento que qualquer pessoa espera de um assistente em
   *  dois passos.
   */
  const [form, setForm] = useState({
    title: 'Sorteio de brindes',
    scope: 'EVENT' as 'EVENT' | 'DAY' | 'ACTIVITY',
    activityId: activities[0]?.id ?? '',
    referenceDate: '',
    minAttendanceMinutes: '0',
    winnersCount: '1',
    alternatesCount: String(DEFAULT_ALTERNATES),
    weightByMinutes: false,
    allowPriorEventWinners: false,
    isPublic: false,
    prizeTitle: '',
    prizeDescription: '',
    sponsorId: '',
  });

  const update = (patch: Partial<typeof form>) => setForm((previous) => ({ ...previous, ...patch }));

  /** Como o resultado vai ser anunciado decide o ÚNICO botão de criar (ADR-697). */
  const [announce, setAnnounce] = useState<RaffleAnnounceMode>(DEFAULT_ANNOUNCE_MODE);
  const [liveCount, setLiveCount] = useState<number | null>(null);

  /**
   * Parâmetros da prévia ao vivo — exatamente os que definem ELEGIBILIDADE.
   *
   * Título, quantidade de vencedores e publicação ficam de fora de propósito: mudar
   * o prêmio não muda quem concorre, e reconsultar por isso só gastaria requisição.
   */
  const liveQuery = useMemo(() => {
    const params = new URLSearchParams({
      scope: form.scope,
      minAttendanceMinutes: form.minAttendanceMinutes || '0',
      allowPriorEventWinners: form.allowPriorEventWinners ? 'true' : 'false',
    });

    if (form.scope === 'ACTIVITY' && (form.activityId || activities[0]?.id)) {
      params.set('activityId', form.activityId || activities[0]!.id);
    }

    if (form.scope === 'DAY' && form.referenceDate) {
      params.set('referenceDate', form.referenceDate);
    }

    return params.toString();
  }, [form.scope, form.activityId, form.referenceDate, form.minAttendanceMinutes, form.allowPriorEventWinners, activities]);

  const [previewState, previewFormAction] = useActionState<RaffleActionState | null, FormData>(
    previewAction,
    null,
  );
  const [drawState, drawFormAction] = useActionState<RaffleActionState | null, FormData>(
    drawAction,
    null,
  );
  const [stageState, stageFormAction] = useActionState<RaffleActionState | null, FormData>(
    stageAction,
    null,
  );

  const eligible = useMemo(
    () => (Array.isArray(previewState?.data?.eligible) ? (previewState!.data!.eligible as EligibleEntry[]) : []),
    [previewState],
  );

  const rejected = useMemo(
    () =>
      Array.isArray(previewState?.data?.rejected)
        ? (previewState!.data!.rejected as { userId: string; userName: string; reason: string }[])
        : [],
    [previewState],
  );

  const winners = useMemo(
    () => (Array.isArray(drawState?.data?.winners) ? (drawState!.data!.winners as WinnerEntry[]) : []),
    [drawState],
  );

  return (
    <section className="space-y-5" data-testid="raffle-console">

      {/* ── Configuração ──────────────────────────────────────────────────── */}
      <form className="space-y-4" data-testid="raffle-form">
        <input type="hidden" name="tenantSlug" value={tenantSlug} />
        <input type="hidden" name="eventId" value={eventId} />

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-xs font-medium sm:col-span-2">
            Título do sorteio
            <input
              name="title"
              required
              minLength={3}
              value={form.title}
              onChange={(event) => update({ title: event.target.value })}
              aria-label="Título do sorteio"
              className="block w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal"
            />
          </label>

          <label className="block space-y-1 text-xs font-medium">
            Quem concorre
            <select
              name="scope"
              aria-label="Quem concorre"
              value={form.scope}
              onChange={(event) => update({ scope: event.target.value as typeof form.scope })}
              className="block w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal"
            >
              <option value="EVENT">Todo o evento (qualquer presença)</option>
              <option value="DAY">Um dia do evento</option>
              <option value="ACTIVITY">Uma atividade específica</option>
            </select>
          </label>

          {form.scope === 'ACTIVITY' ? (
            <label className="block space-y-1 text-xs font-medium">
              Atividade
              <select
                name="activityId"
                required
                aria-label="Atividade"
                value={form.activityId || activities[0]?.id || ''}
                onChange={(event) => update({ activityId: event.target.value })}
                className="block w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal"
              >
                {activities.map((activity) => (
                  <option key={activity.id} value={activity.id}>
                    {activity.title}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {form.scope === 'DAY' ? (
            <label className="block space-y-1 text-xs font-medium">
              Dia do evento
              <input
                type="date"
                name="referenceDate"
                required
                aria-label="Dia do evento"
                value={form.referenceDate}
                onChange={(event) => update({ referenceDate: event.target.value })}
                className="block w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal"
              />
            </label>
          ) : null}

          <label className="block space-y-1 text-xs font-medium">
            Mínimo de minutos de presença
            <input
              type="number"
              name="minAttendanceMinutes"
              min={0}
              max={1440}
              value={form.minAttendanceMinutes}
              onChange={(event) => update({ minAttendanceMinutes: event.target.value })}
              aria-label="Mínimo de minutos de presença"
              className="block w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal"
            />
            <span className="block text-xs font-normal text-muted-foreground">
              0 = basta ter comparecido
            </span>
          </label>
        </div>

        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            name="allowPriorEventWinners"
            checked={form.allowPriorEventWinners}
            onChange={(event) => update({ allowPriorEventWinners: event.target.checked })}
            className="mt-0.5 size-3.5"
          />
          <span>
            <span className="font-medium">Permitir quem já ganhou neste evento</span>
            <span className="block text-xs text-muted-foreground">
              Desmarcado, quem já venceu um sorteio deste evento não concorre (suplente não conta).
            </span>
          </span>
        </label>

        <LiveEligibility
          tenantSlug={tenantSlug}
          eventId={eventId}
          query={liveQuery}
          winners={form.winnersCount}
          alternates={form.alternatesCount}
          onCount={setLiveCount}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-xs font-medium">
            Quantos vencedores
            <input
              type="number"
              name="winnersCount"
              min={1}
              max={500}
              value={form.winnersCount}
              onChange={(event) => update({ winnersCount: event.target.value })}
              aria-label="Quantos vencedores"
              className="block w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal"
            />
          </label>

          <label className="block space-y-1 text-xs font-medium">
            Quantos suplentes
            <input
              type="number"
              name="alternatesCount"
              min={0}
              max={500}
              value={form.alternatesCount}
              onChange={(event) => update({ alternatesCount: event.target.value })}
              aria-label="Quantos suplentes"
              data-testid="raffle-alternates"
              className="block w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal"
            />
            <span className="block text-xs font-normal text-muted-foreground">
              Assumem, em ordem, se o sorteado não estiver presente.
            </span>
          </label>
        </div>

        {/*
          ── PRÊMIO DA RODADA (FASE 30) ─────────────────────────────────────────
          Opcional e ANUNCIADO, não sorteado: o prêmio e o patrocinador não entram na
          conta que decide quem ganha (ADR-145). Serve para o telão dizer o que está
          sendo sorteado e para o balcão saber o que entregar. Corrigir o texto depois
          não invalida o resultado já publicado.
        */}
        <fieldset className="space-y-3 rounded-lg border border-border p-3">
          <legend className="px-1 text-xs font-medium">Prêmio (opcional)</legend>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs font-medium">
              O que está sendo sorteado
              <input
                name="prizeTitle"
                maxLength={200}
                value={form.prizeTitle}
                onChange={(event) => update({ prizeTitle: event.target.value })}
                placeholder="Fone bluetooth"
                aria-label="Prêmio"
                data-testid="raffle-prize-title"
                className="block w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal"
              />
            </label>

            <label className="block space-y-1 text-xs font-medium">
              Patrocinador do prêmio
              <select
                name="sponsorId"
                value={form.sponsorId}
                onChange={(event) => update({ sponsorId: event.target.value })}
                aria-label="Patrocinador do prêmio"
                data-testid="raffle-prize-sponsor"
                className="block w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal"
              >
                <option value="">Sem patrocinador informado</option>
                {sponsors.map((sponsor) => (
                  <option key={sponsor.id} value={sponsor.id}>
                    {sponsor.name}
                  </option>
                ))}
              </select>
              {sponsors.length === 0 ? (
                <span className="block text-xs font-normal text-muted-foreground">
                  Este evento ainda não tem patrocinadores cadastrados.
                </span>
              ) : null}
            </label>

            <label className="block space-y-1 text-xs font-medium sm:col-span-2">
              Detalhe do prêmio (o telão mostra junto do nome)
              <textarea
                name="prizeDescription"
                maxLength={600}
                rows={2}
                value={form.prizeDescription}
                onChange={(event) => update({ prizeDescription: event.target.value })}
                placeholder="Uma unidade, retirada no balcão do evento"
                aria-label="Detalhe do prêmio"
                data-testid="raffle-prize-description"
                className="block w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal"
              />
            </label>
          </div>
        </fieldset>

        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            name="weightByMinutes"
            checked={form.weightByMinutes}
            onChange={(event) => update({ weightByMinutes: event.target.checked })}
            data-testid="raffle-weighted"
            className="mt-0.5 size-3.5"
          />
          <span>
            <span className="font-medium">Chance proporcional ao tempo de presença</span>
            <span className="block text-xs text-muted-foreground">
              Quem ficou 120 min tem o dobro da chance de quem ficou 60 min.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            name="isPublic"
            checked={form.isPublic}
            onChange={(event) => update({ isPublic: event.target.checked })}
            data-testid="raffle-public"
            className="mt-0.5 size-3.5"
          />
          <span>
            <span className="font-medium">Publicar o resultado na página do evento</span>
            <span className="block text-xs text-muted-foreground">
              O nome sai abreviado (Ana S.), exceto para quem tem perfil público.
            </span>
          </span>
        </label>



        {/**
         * ── COMO ANUNCIAR (FASE 195 · ADR-697) ──────────────────────────────────────
         * "Sortear agora" e "Criar para o palco" lado a lado obrigavam a ler um parágrafo
         * para entender a diferença. A pergunta vem antes, e sobra UM botão de criar.
         */}
        <fieldset className="space-y-2" data-testid="raffle-announce">
          <legend className="text-xs font-medium">Como vai anunciar o resultado?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ['STAGE', 'No telão, ao vivo', 'Cria o sorteio; você apura na frente do público.'],
                ['NOW', 'Aqui, agora', 'Sorteia na hora e mostra o resultado nesta tela.'],
              ] as const
            ).map(([value, title, hint]) => (
              <label
                key={value}
                className="flex cursor-pointer items-start gap-2 rounded-lg border border-border p-3 text-xs has-[:checked]:border-primary has-[:checked]:bg-primary/5"
              >
                <input
                  type="radio"
                  name="announce"
                  value={value}
                  checked={announce === value}
                  onChange={() => setAnnounce(value)}
                  data-testid={`raffle-announce-${value}`}
                  className="mt-0.5 size-3.5"
                />
                <span>
                  <span className="block font-medium">{title}</span>
                  <span className="block text-muted-foreground">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-start gap-3">
          <button
            type="submit"
            formAction={previewFormAction}
            formNoValidate
            data-testid="preview-raffle"
            className="inline-flex items-center gap-2 rounded-md border border-border px-4 py-2 text-sm font-medium transition hover:bg-muted"
          >
            <Eye className="size-4" aria-hidden />
            Conferir elegíveis
          </button>

          {announce === 'STAGE' ? (
            <StageButton formAction={stageFormAction} />
          ) : (
            <div className="min-w-0 flex-1">
              <ConfirmDraw
                label="Sortear agora"
                testId="draw-raffle"
                formAction={drawFormAction}
                text={drawConfirmationText({
                  winners: form.winnersCount,
                  alternates: form.alternatesCount,
                  eligible: liveCount,
                  prizeTitle: form.prizeTitle,
                })}
              />
            </div>
          )}
        </div>
      </form>

      {/* ── Sorteio criado aguardando a apuração ────────────────────────────── */}
      {stageState ? (
        <div
          role={stageState.ok ? 'status' : 'alert'}
          data-testid="raffle-stage-created"
          className={`space-y-2 rounded-lg border p-4 text-sm ${
            stageState.ok ? 'border-primary/40 bg-surface-low' : 'border-destructive/40'
          }`}
        >
          <p className={stageState.ok ? 'font-medium' : 'font-medium text-destructive'}>
            {stageState.message}
          </p>
          {stageState.ok && typeof stageState.data?.seedCommitment === 'string' ? (
            <p className="break-all code-data text-xs text-muted-foreground">
              compromisso (sha256 da semente desta rodada): {String(stageState.data.seedCommitment)}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* ── Prévia ────────────────────────────────────────────────────────── */}
      {previewState ? (
        <div
          role={previewState.ok ? 'status' : 'alert'}
          data-testid="raffle-preview"
          className={`space-y-3 rounded-lg border p-4 text-sm ${
            previewState.ok ? 'border-border' : 'border-destructive/40'
          }`}
        >
          <p className={previewState.ok ? 'font-medium' : 'font-medium text-destructive'}>
            {previewState.message}
          </p>

          {previewState.details?.length ? (
            <ul className="ml-5 list-disc text-xs text-destructive">
              {previewState.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          ) : null}

          {eligible.length > 0 ? (
            <>
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Users className="size-3.5" aria-hidden />
                {concordarPt(`${String(previewState.data?.eligibleCount ?? eligible.length)} elegível(is) ·${' '}`)}
                {concordarPt(`${String(previewState.data?.inspectedAttendances ?? 0)} presença(s) inspecionada(s)`)}
              </p>

              <ul className="max-h-56 space-y-1 overflow-y-auto text-xs" data-testid="eligible-list">
                {eligible.map((entry) => (
                  <li key={entry.userId} className="flex items-center justify-between gap-2 rounded border border-border px-2 py-1">
                    <span className="flex items-center gap-1.5 truncate">
                      <UserCheck className="size-3 text-success-strong" aria-hidden />
                      {entry.userName}
                    </span>
                    <span className="code-data text-muted-foreground">{entry.minutes} min</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          {rejected.length > 0 ? (
            <details className="text-xs">
              <summary className="cursor-pointer text-muted-foreground">
                {concordarPt(`${rejected.length} participante(s) fora do sorteio`)}
              </summary>
              <ul className="mt-2 space-y-1" data-testid="rejected-list">
                {rejected.map((entry) => (
                  <li key={entry.userId} className="text-muted-foreground">
                    <strong className="font-medium">{entry.userName}</strong>: {entry.reason}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}

      {/* ── Resultado ─────────────────────────────────────────────────────── */}
      {drawState ? (
        <div
          role={drawState.ok ? 'status' : 'alert'}
          data-testid="raffle-result"
          className={`space-y-3 rounded-lg border p-4 ${
            drawState.ok ? 'border-warning/60 bg-warning-soft' : 'border-destructive/40'
          }`}
        >
          <p className={`flex items-center gap-2 text-sm font-medium ${drawState.ok ? '' : 'text-destructive'}`}>
            <Sparkles className="size-4" aria-hidden />
            {drawState.message}
          </p>

          {drawState.ok && typeof drawState.data?.resultHash === 'string' ? (
            <p className="break-all code-data text-muted-foreground">
              Hash da apuração: {String(drawState.data.resultHash)}
            </p>
          ) : null}

          {/*
            ── PROVA DO COMMIT-REVEAL (item G4) ──────────────────────────────────
            O compromisso foi publicado na CRIAÇÃO; a semente só aparece agora. Quem
            quiser conferir recalcula `sha256(semente)` e reproduz o sorteio com ela.
          */}
          {drawState.ok && typeof drawState.data?.seedCommitment === 'string' ? (
            <div className="space-y-1 rounded-md border border-border bg-card/60 p-3 text-xs" data-testid="raffle-seed-proof">
              <p className="font-medium text-foreground">
                {drawState.data.seeded === true
                  ? 'Sorteio verificável: a semente foi comprometida antes da apuração'
                  : 'Sorteio sem semente comprometida (cofre não configurado)'}
              </p>
              <p className="break-all code-data text-muted-foreground">
                compromisso (sha256 da semente): {String(drawState.data.seedCommitment)}
              </p>
              {typeof drawState.data.seedRevealed === 'string' ? (
                <p className="break-all code-data text-muted-foreground">
                  semente revelada: {String(drawState.data.seedRevealed)}
                </p>
              ) : null}
            </div>
          ) : null}

          {/* A `key` remonta a revelação a cada apuração nova (estado zerado). */}
          <WinnerReveal
            key={String(drawState.data?.resultHash ?? 'sem-hash')}
            winners={winners}
          />
        </div>
      ) : null}
    </section>
  );
}

/**
 * Botão "Criar para o palco" (FASE 30).
 *
 * Cria o sorteio com a rodada 1 preparada e NÃO apura — é o caminho de quem vai
 * projetar o telão antes do anúncio. Precisa de `useFormStatus` pelo mesmo motivo do
 * o `ConfirmDraw`: o estado "criando…" é do formulário, não da página.
 */
function StageButton({ formAction }: { formAction: (formData: FormData) => void }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      formAction={formAction}
      data-testid="create-raffle-for-stage"
      disabled={pending}
      className="inline-flex items-center gap-2 rounded-md border border-primary px-4 py-2 text-sm font-medium text-primary transition hover:bg-primary/10 disabled:opacity-60"
    >
      {pending ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <MonitorPlay className="size-4" aria-hidden />
      )}
      {pending ? 'Criando…' : 'Criar para o palco'}
    </button>
  );
}

/** Botão isolado (usado no histórico para apurar um sorteio já configurado). */
export { SubmitButton };