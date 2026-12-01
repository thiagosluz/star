import { BarChart3 } from 'lucide-react';

import type { ContemplatedPreviewSummary } from '@/domain/certificates/certificate-preview-rules';
import {
  policyPercent,
  type CertificatePolicy,
} from '@/domain/certificates/certificate-policy-rules';
import { formatWorkload } from '@/domain/certificates/certificate-rules';

/**
 * Gráfico de 3 barras "Prévia de contemplados" (FASE 149 · ADR-548).
 *
 * Mostra o funil da regra ativa antes do disparo em lote:
 *   1. Total de inscritos confirmados no evento;
 *   2. Pessoas com presença registrada;
 *   3. Contemplados pela regra em vigor.
 *
 * Renderizado 100% em SSR com tokens semânticos do Design System (sem cores
 * literais) e altura proporcional segura quando não há inscritos.
 */
export function ContemplatedPreviewChart({
  summary,
  policy,
}: {
  summary: ContemplatedPreviewSummary;
  policy: CertificatePolicy;
}) {
  const ruleLabel =
    policy.mode === 'ALL_REGISTERED'
      ? `Todos os inscritos confirmados · carga padrão ${formatWorkload(policy.defaultWorkloadMinutes)}`
      : `Por frequência (${policyPercent(policy.minRatio)} % · ${
          policy.requireCheckOut ? 'check-out obrigatório' : 'apenas check-in'
        } · ${policy.aggregateBy === 'EVENT' ? 'total no evento' : 'por atividade'})`;

  const thirdLabel =
    policy.mode === 'ALL_REGISTERED' ? 'Todos os inscritos' : 'Pela regra ativa';

  const bars = [
    {
      key: 'registered',
      testId: 'contemplated-bar-registered',
      count: summary.totalRegistered,
      percent: null as number | null,
      heightPct: summary.bars.registeredHeightPct,
      label: 'Total de inscritos',
      barClass: 'bg-muted-foreground/45',
      valueClass: 'text-foreground',
    },
    {
      key: 'attendance',
      testId: 'contemplated-bar-attendance',
      count: summary.withAttendance,
      percent: summary.withAttendancePercent,
      heightPct: summary.bars.attendanceHeightPct,
      label: 'Com presença',
      barClass: 'bg-warning',
      valueClass: 'text-warning-strong',
    },
    {
      key: 'eligible',
      testId: 'contemplated-bar-eligible',
      count: summary.contemplated,
      percent: summary.contemplatedPercent,
      heightPct: summary.bars.contemplatedHeightPct,
      label: thirdLabel,
      barClass: 'bg-brand',
      valueClass: 'text-brand',
    },
  ];

  return (
    <section
      className="space-y-4 rounded-xl border border-border bg-card p-5"
      aria-labelledby="contemplated-preview-title"
      data-testid="contemplated-preview-chart"
      data-mode={policy.mode}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h2
            id="contemplated-preview-title"
            className="flex items-center gap-2 text-base font-semibold text-foreground"
          >
            <BarChart3 className="size-4 text-brand" aria-hidden />
            Prévia de contemplados
          </h2>
          <p className="text-xs text-muted-foreground">
            Impacto da regra atual sobre o público do evento antes de disparar a emissão.
          </p>
        </div>

        <span
          className="inline-flex items-center rounded-full border border-border bg-background/60 px-2.5 py-1 text-xs font-medium text-muted-foreground"
          data-testid="contemplated-preview-rule"
        >
          {ruleLabel}
        </span>
      </header>

      <div
        className="grid grid-cols-3 items-end gap-4 rounded-lg border border-border bg-background/40 px-4 pb-4 pt-6 sm:gap-8 sm:px-8"
        role="img"
        aria-label={`Prévia de contemplados: ${summary.totalRegistered} inscritos confirmados, ${summary.withAttendance} com presença registrada e ${summary.contemplated} contemplados pela regra ativa.`}
      >
        {bars.map((bar) => (
          <div
            key={bar.key}
            className="flex flex-col items-center gap-2 text-center"
            data-testid={bar.testId}
            data-value={String(bar.count)}
          >
            <div className="flex flex-wrap items-baseline justify-center gap-1 text-sm font-semibold tabular-nums">
              <span className={bar.valueClass}>{bar.count}</span>
              {bar.percent !== null ? (
                <span className="text-xs font-normal text-muted-foreground">
                  ({bar.percent}%)
                </span>
              ) : null}
            </div>

            <div className="flex h-28 w-full max-w-32 items-end justify-center">
              {bar.heightPct > 0 ? (
                <div
                  className={`w-full rounded-t-md transition-all ${bar.barClass}`}
                  style={{ height: `${bar.heightPct}%` }}
                />
              ) : (
                <div className="h-1 w-full rounded-full bg-border" />
              )}
            </div>

            <p className="text-xs font-medium text-muted-foreground">{bar.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
