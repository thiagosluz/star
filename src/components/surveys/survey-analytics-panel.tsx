'use client';

import { useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  FileText,
  MessageSquareText,
  Search,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';

import type { SurveyAnalyticsReport } from '@/domain/surveys/survey-analytics-rules';
import { NPS_ZONE_META, type NpsSegment } from '@/domain/surveys/survey-rules';
import { Badge, Input } from '@/components/ui';
import { concordarPt } from '@/domain/shared/text-rules';
import { PLATFORM_TIME_ZONE } from '@/domain/shared/intl-format';

type SegmentFilter = 'ALL' | NpsSegment;

const SEGMENT_META: Readonly<Record<NpsSegment, { label: string; tone: 'success' | 'warning' | 'danger' }>> = {
  PROMOTER: { label: 'Promotor', tone: 'success' },
  PASSIVE: { label: 'Neutro', tone: 'warning' },
  DETRACTOR: { label: 'Detrator', tone: 'danger' },
};

/**
 * Painel Analítico Pós-Evento da Pesquisa de Satisfação (FASE 154 · ADR-558/559/560).
 *
 * Exibe:
 *   • Barra de exportação (CSV anonimizado + Relatório Executivo PDF);
 *   • Síntese executiva + temas mais citados (acertos × melhorias);
 *   • Gráficos vetoriais com tokens semânticos (NPS, 1–5 estrelas, critérios e evolução diária);
 *   • Feed de comentários abertos filtrável por perfil de NPS e busca.
 */
export function SurveyAnalyticsPanel({
  tenantSlug,
  eventId,
  anonymousResponses,
  report,
}: {
  tenantSlug: string;
  eventId: string;
  anonymousResponses: boolean;
  report: SurveyAnalyticsReport;
}) {
  const [segmentFilter, setSegmentFilter] = useState<SegmentFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const csvHref = `/api/t/${encodeURIComponent(tenantSlug)}/pesquisa/exportar?eventId=${encodeURIComponent(eventId)}`;
  const pdfHref = `/api/t/${encodeURIComponent(tenantSlug)}/pesquisa/relatorio-pdf?eventId=${encodeURIComponent(eventId)}`;

  const filteredFeedbacks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.feedbackEntries.filter((entry) => {
      if (segmentFilter !== 'ALL' && entry.segment !== segmentFilter) return false;
      if (!q) return true;
      return (
        (entry.highlightsText?.toLowerCase().includes(q) ?? false) ||
        (entry.improvementsText?.toLowerCase().includes(q) ?? false) ||
        entry.respondentLabel.toLowerCase().includes(q)
      );
    });
  }, [report.feedbackEntries, segmentFilter, searchQuery]);

  const zoneMeta = report.metrics.npsZone ? NPS_ZONE_META[report.metrics.npsZone] : null;
  const maxDailyCount = Math.max(...report.dailySeries.map((d) => d.count), 1);

  return (
    <div className="space-y-6" data-testid="survey-analytics-panel">
      {/* ── Barra de exportação e síntese executiva ─────────────────────────── */}
      <section className="space-y-4 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-brand" aria-hidden />
            <h2 className="text-sm font-semibold text-foreground">Síntese executiva pós-evento</h2>
            {zoneMeta ? (
              <Badge tone={zoneMeta.tone} size="sm">
                {zoneMeta.label}
              </Badge>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={csvHref}
              download
              data-testid="survey-export-csv"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
            >
              <Download className="size-3.5" aria-hidden />
              Exportar CSV{anonymousResponses ? ' (anônimo)' : ''}
            </a>
            <a
              href={pdfHref}
              download
              data-testid="survey-export-pdf"
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition hover:opacity-90"
            >
              <FileText className="size-3.5" aria-hidden />
              Relatório Executivo (PDF)
            </a>
          </div>
        </div>

        <p
          className="rounded-lg border border-border bg-background/70 p-3.5 text-sm leading-relaxed text-foreground"
          data-testid="survey-executive-summary"
        >
          {report.executiveSummary}
        </p>

        {/* Barra segmentada de NPS */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold uppercase tracking-wide text-muted-foreground">
              Composição do NPS (Promotores × Neutros × Detratores)
            </span>
            <span className="font-semibold text-foreground tabular-nums">
              NPS:{' '}
              {report.metrics.npsScore !== null
                ? `${report.metrics.npsScore > 0 ? '+' : ''}${report.metrics.npsScore}`
                : '—'}
            </span>
          </div>

          <div
            className="flex h-3.5 w-full overflow-hidden rounded-full bg-muted"
            role="img"
            aria-label={`Promotores ${report.promotersPct}%, Neutros ${report.passivesPct}%, Detratores ${report.detractorsPct}%`}
          >
            {report.promotersPct > 0 ? (
              <div className="bg-success" style={{ width: `${report.promotersPct}%` }} />
            ) : null}
            {report.passivesPct > 0 ? (
              <div className="bg-warning" style={{ width: `${report.passivesPct}%` }} />
            ) : null}
            {report.detractorsPct > 0 ? (
              <div className="bg-destructive" style={{ width: `${report.detractorsPct}%` }} />
            ) : null}
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-success" aria-hidden />
              Promotores (9–10):{' '}
              <strong className="text-foreground tabular-nums">
                {report.metrics.promoters} ({report.promotersPct}%)
              </strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-warning" aria-hidden />
              Neutros (7–8):{' '}
              <strong className="text-foreground tabular-nums">
                {report.metrics.passives} ({report.passivesPct}%)
              </strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-destructive" aria-hidden />
              Detratores (0–6):{' '}
              <strong className="text-foreground tabular-nums">
                {report.metrics.detractors} ({report.detractorsPct}%)
              </strong>
            </span>
          </div>
        </div>
      </section>

      {/* ── Grade de Gráficos: Estrelas + Critérios + Evolução Diária ───────── */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Histograma 1–5 estrelas */}
        <section className="space-y-3 rounded-xl border border-border bg-card p-5">
          <div className="flex items-center gap-2">
            <Star className="size-4 text-warning-strong" aria-hidden />
            <h3 className="text-sm font-semibold text-foreground">
              Distribuição da avaliação geral (1 a 5 estrelas)
            </h3>
          </div>

          <div className="space-y-2.5">
            {report.ratingDistribution.map((row) => (
              <div key={row.stars} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">{concordarPt(`${row.stars} estrela(s)`)}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {row.count} ({row.percent}%)
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${row.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Médias por critério & escolhas */}
        <section className="space-y-3 rounded-xl border border-border bg-card p-5">
          <div className="flex items-center gap-2">
            <BarChart3 className="size-4 text-brand" aria-hidden />
            <h3 className="text-sm font-semibold text-foreground">Desempenho por critério</h3>
          </div>

          {report.questionBreakdowns.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nenhuma pergunta extra configurada.</p>
          ) : (
            <div className="space-y-4">
              {report.questionBreakdowns.map((q) => (
                <div key={q.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-foreground">{q.label}</span>
                    {q.type === 'RATING_5' ? (
                      <span className="shrink-0 font-semibold text-foreground tabular-nums">
                        {q.averageRating !== null
                          ? `${q.averageRating.toLocaleString('pt-BR')} / 5`
                          : '—'}
                      </span>
                    ) : (
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        {q.answeredCount} resp.
                      </span>
                    )}
                  </div>

                  {q.type === 'RATING_5' ? (
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-success"
                        style={{ width: `${((q.averageRating ?? 0) / 5) * 100}%` }}
                      />
                    </div>
                  ) : null}

                  {q.choices.length > 0 ? (
                    <div className="space-y-1 pt-0.5">
                      {q.choices.slice(0, 4).map((choice) => (
                        <div key={choice.option} className="flex items-center justify-between text-xs text-muted-foreground">
                          <span className="truncate">{choice.option}</span>
                          <span className="tabular-nums">
                            {choice.count} ({choice.percent}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ── Curva diária + Temas recorrentes ────────────────────────────────── */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h3 className="text-sm font-semibold text-foreground">Adesão por dia</h3>
          {report.dailySeries.length === 0 ? (
            <p className="text-xs text-muted-foreground">Sem respostas registradas ainda.</p>
          ) : (
            <div className="flex h-36 items-end gap-2 pt-4">
              {report.dailySeries.map((day) => {
                const heightPct = Math.max(12, Math.round((day.count / maxDailyCount) * 100));
                return (
                  <div key={day.dateKey} className="flex flex-1 flex-col items-center gap-1">
                    <span className="text-xs font-semibold text-foreground tabular-nums">
                      {day.count}
                    </span>
                    <div className="flex h-24 w-full items-end justify-center">
                      <div
                        className="w-full max-w-10 rounded-t-md bg-primary/85"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground tabular-nums">{day.label}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="space-y-4 rounded-xl border border-border bg-card p-5">
          <h3 className="text-sm font-semibold text-foreground">Temas mais citados</h3>

          <div className="space-y-1.5">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-success-strong">
              <ThumbsUp className="size-3.5" aria-hidden />
              Onde acertamos
            </p>
            {report.highlightThemes.length === 0 ? (
              <p className="text-xs text-muted-foreground">Sem termos recorrentes ainda.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5" data-testid="survey-highlight-themes">
                {report.highlightThemes.map((t) => (
                  <Badge key={t.term} tone="success" size="sm">
                    {t.term} ({t.count})
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-warning-strong">
              <ThumbsDown className="size-3.5" aria-hidden />
              Oportunidades de melhoria
            </p>
            {report.improvementThemes.length === 0 ? (
              <p className="text-xs text-muted-foreground">Sem termos recorrentes ainda.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5" data-testid="survey-improvement-themes">
                {report.improvementThemes.map((t) => (
                  <Badge key={t.term} tone="warning" size="sm">
                    {t.term} ({t.count})
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* ── Comentários abertos filtráveis ──────────────────────────────────── */}
      <section className="space-y-4 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MessageSquareText className="size-4 text-brand" aria-hidden />
            <h3 className="text-sm font-semibold text-foreground">
              Respostas abertas ({filteredFeedbacks.length})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'ALL', label: 'Todos' },
                  { id: 'PROMOTER', label: 'Promotores' },
                  { id: 'PASSIVE', label: 'Neutros' },
                  { id: 'DETRACTOR', label: 'Detratores' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`survey-filter-${tab.id.toLowerCase()}`}
                  onClick={() => setSegmentFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    segmentFilter === tab.id
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-border bg-background text-muted-foreground hover:bg-muted'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Buscar nos comentários"
              placeholder="Buscar nos comentários…"
                className="h-8 pl-8 text-xs"
                data-testid="survey-feedback-search"
              />
            </div>
          </div>
        </div>

        {filteredFeedbacks.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
            Nenhuma resposta corresponde ao filtro atual.
          </p>
        ) : (
          <div className="space-y-3" data-testid="survey-feedback-list">
            {filteredFeedbacks.map((entry) => {
              const seg = SEGMENT_META[entry.segment];
              return (
                <article
                  key={entry.id}
                  className="space-y-2 rounded-lg border border-border bg-background p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{entry.respondentLabel}</span>
                      <Badge tone={seg.tone} size="sm">
                        {seg.label} · NPS {entry.npsScore}
                      </Badge>
                      <span className="text-muted-foreground">{entry.overallRating}/5 ★</span>
                    </div>
                    <span className="text-muted-foreground" suppressHydrationWarning>
                      {new Date(entry.submittedAtIso).toLocaleDateString('pt-BR', { timeZone: PLATFORM_TIME_ZONE })}
                    </span>
                  </div>

                  {entry.highlightsText ? (
                    <p className="text-xs leading-relaxed text-foreground">
                      <strong className="text-success-strong">Onde acertamos: </strong>
                      {entry.highlightsText}
                    </p>
                  ) : null}

                  {entry.improvementsText ? (
                    <p className="text-xs leading-relaxed text-foreground">
                      <strong className="text-warning-strong">Onde melhorar: </strong>
                      {entry.improvementsText}
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
