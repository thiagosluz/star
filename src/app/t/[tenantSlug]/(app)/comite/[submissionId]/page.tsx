import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Ban, CalendarPlus, ShieldCheck, Star, UserPlus } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { can } from '@/domain/rbac/authorization';
import { buildAssignmentBoard, getSubmissionReviewPanel } from '@/lib/review/review-service';
import {
  assignmentStatusTone,
  formatAffinitySummary,
  formatAssignmentStatusLabel,
  formatRecommendationLabel,
  formatScorePtBr,
  decisionRecordedMessage,
  formatSubmissionStatusLabel,
  submissionStatusTone,
  type AssignmentStatusTone,
  type SubmissionStatusTone,
} from '@/domain/review/review-ux-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { ACTIVITY_TYPES, ACTIVITY_TYPE_LABELS } from '@/domain/events/activity-rules';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import { getAcceptanceContext } from '@/lib/proposals/acceptance-service';
import { acceptProposalAction } from '@/app/actions/call-actions';
import { assignReviewerAction, recordDecisionAction } from '@/app/actions/review-actions';
import { DecisionForm } from '@/components/review/decision-form';
import { AssignReviewerButton } from '@/components/review/assign-reviewer-button';
import { ProposalAcceptancePanel } from '@/components/proposals/proposal-acceptance-panel';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

const STATUS_TONE_CLASS: Record<SubmissionStatusTone | AssignmentStatusTone, string> = {
  success: 'border-success/40 bg-success-soft/60 text-success-strong',
  warning: 'border-warning/40 bg-warning-soft/60 text-warning-strong',
  info: 'border-secondary/50 bg-secondary-soft/60 text-secondary-strong',
  destructive: 'border-destructive/40 bg-destructive/10 text-destructive',
  neutral: 'border-border text-muted-foreground',
};

export const metadata: Metadata = { title: 'Análise da submissão' };
export const dynamic = 'force-dynamic';

/**
 * Painel de análise de uma submissão (comitê).
 *
 * Duas seções com propósitos distintos:
 *   1. DISTRIBUIÇÃO — quem pode avaliar, quem está bloqueado e por quê;
 *   2. PARECERES — o que foi dito, como o comitê está dividido e a decisão.
 *
 * Os revisores BLOQUEADOS aparecem com o motivo. Esconder seria pior: o comitê
 * precisa conseguir explicar a um revisor por que não foi designado, e precisa
 * perceber quando o bloqueio foi um falso positivo (ex.: homônimo).
 *
 * Exige `submission:assign-reviewer`: a tela mostra a lista nominal de revisores,
 * o motivo dos bloqueios e o conteúdo dos pareceres — nada disso é público.
 */
export default async function ChairSubmissionPage({
  params,
}: {
  params: Promise<{ tenantSlug: string; submissionId: string }>;
}) {
  const resolvedParams = await params;
  const submissionId = requireUuidParam(resolvedParams, 'submissionId');
  const { tenantSlug } = resolvedParams;

  const { tenantId, principal } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.SUBMISSION_ASSIGN_REVIEWER,
    fallbackPath: '/comite',
  });

  const [boardResult, panelResult] = await Promise.all([
    buildAssignmentBoard(tenantId, submissionId),
    getSubmissionReviewPanel(tenantId, submissionId),
  ]);
  if (!boardResult.ok && boardResult.code === 'NOT_FOUND') notFound();
  if (!panelResult.ok && panelResult.code === 'NOT_FOUND') notFound();

  const board = boardResult.ok ? boardResult.board : null;
  const panel = panelResult.ok ? panelResult.panel : null;

  if (!board || !panel) {
    return (
      <main className="page-tabela">
        <p className="rounded-lg border border-destructive/40 bg-card p-5 text-sm text-destructive">
          {boardResult.ok ? panelResult.ok === false && panelResult.message : boardResult.message}
        </p>
      </main>
    );
  }

  const assignedIds = new Set(board.assigned.map((a) => a.reviewerId));
  const availableEligible = board.eligible.filter((r) => !assignedIds.has(r.userId));

  /**
   * ── O protocolo de aceite (FASE 33) ─────────────────────────────────────────
   * A leitura do contexto é SEPARADA do painel do comitê porque só a proposta de
   * chamada tem o que ele mostra (tipo da atividade, carga horária declarada,
   * proponente, evento e fuso). O `principal` vem da guarda da página (sem 2ª
   * resolução de `getRequestContext()` — FASE 112).
   */
  const canDecide = can(principal, PERMISSIONS.SUBMISSION_DECIDE, {
    scope: 'TENANT',
  });

  const acceptance = canDecide ? await getAcceptanceContext({ tenantId, submissionId }) : null;
  const acceptanceContext = acceptance?.ok ? acceptance.context : null;

  /** Já decidida: o aceite não se repete — a decisão está na auditoria. */
  const isDecided = panel.status === 'ACCEPTED' || panel.status === 'REJECTED';

  /** Opções do formulário de aceite: tipo de atividade e salas do evento. */
  const event = acceptanceContext ? await getAdminEvent(tenantId, acceptanceContext.eventId) : null;

  const activityTypeOptions = ACTIVITY_TYPES.map((type) => ({
    value: type,
    label: ACTIVITY_TYPE_LABELS[type],
  }));

  const roomOptions = [
    { value: '', label: 'Sem sala definida' },
    ...(event?.rooms ?? []).map((room) => ({
      value: room.id,
      label: room.capacity === null ? room.name : `${room.name} (${room.capacity} lugares)`,
    })),
  ];

  return (
    <main className="page-tabela space-y-8">
      <PageHeader
        title={board.title}
        eyebrow={TENANT_NAV_GROUPS.comite}
        badge={
          <>
            <span className="rounded border border-border px-2 py-0.5 code-data text-muted-foreground">
              {board.protocol}
            </span>
            <span
              className={`rounded border px-2 py-0.5 text-xs font-medium ${STATUS_TONE_CLASS[submissionStatusTone(panel.status)]}`}
              data-testid="panel-submission-status"
            >
              {formatSubmissionStatusLabel(panel.status)}
            </span>
            <span
              className={`rounded border px-2 py-0.5 text-xs ${
                panel.quorum.satisfied
                  ? 'border-success/40 text-success-strong'
                  : 'border-warning/40 text-warning-strong'
              }`}
              data-testid="panel-quorum"
            >
              {panel.quorum.message}
            </span>
          </>
        }
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: TENANT_NAV_GROUPS.comite, href: tenantPath(tenantSlug, '/comite') },
          { label: board.title },
        ]}
      />

      {/* ── Distribuição de revisores ─────────────────────────────────────── */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-medium">Distribuição de revisores</h2>
          <p className="text-xs text-muted-foreground">
            Conflitos de interesse já foram removidos da lista de elegíveis. A
            atribuição é uma decisão do comitê.
          </p>
        </div>

        {/* Já atribuídos */}
        {board.assigned.length > 0 ? (
          <div className="space-y-2">
            <h3 className="text-xs font-medium text-muted-foreground">
              Atribuídos ({board.assigned.length})
            </h3>
            <ul className="space-y-2" data-testid="assigned-reviewers">
              {board.assigned.map((assignment) => (
                <li
                  key={assignment.reviewerId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-success/30 bg-card p-3 text-sm"
                >
                  <span className="font-medium">{assignment.reviewerName}</span>
                  <span
                    className={`rounded border px-2 py-0.5 text-xs font-medium ${STATUS_TONE_CLASS[assignmentStatusTone(assignment.status)]}`}
                  >
                    {formatAssignmentStatusLabel(assignment.status)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Elegíveis */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-xs font-medium text-muted-foreground">
              Elegíveis para atribuição ({availableEligible.length})
            </h3>
            <span className="text-xs text-muted-foreground">
              Afinidade (0–100) considera trilha, palavras-chave e carga atual.
            </span>
          </div>

          {availableEligible.length === 0 ? (
            <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
              {board.assigned.length > 0
                ? 'Todos os revisores elegíveis já foram atribuídos a esta submissão.'
                : 'Nenhum revisor elegível. Verifique se há revisores ativos na instituição sem conflito de interesse.'}
            </p>
          ) : (
            <ul className="space-y-2" data-testid="eligible-reviewers">
              {availableEligible.map((reviewer) => (
                <li
                  key={reviewer.userId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{reviewer.name}</span>
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs ${
                          reviewer.band === 'EXCELLENT'
                            ? 'border-success/40 text-success-strong'
                            : reviewer.band === 'GOOD'
                              ? 'border-secondary/50 text-secondary-strong'
                              : 'border-border text-muted-foreground'
                        }`}
                        title="Score de afinidade (0–100): trilha declarada, palavras-chave de especialidade, experiência e penalidade por pareceres em andamento."
                        data-testid="affinity-band"
                      >
                        <Star className="size-3" aria-hidden />
                        {formatAffinitySummary(reviewer.band, reviewer.score)}
                      </span>
                      {reviewer.institution ? (
                        <span className="text-xs text-muted-foreground">
                          {reviewer.institution}
                        </span>
                      ) : null}
                      {!reviewer.available ? (
                        <span className="text-xs text-warning-strong">indisponível</span>
                      ) : null}
                    </div>

                    {/* Por que este revisor foi sugerido — rastreável. */}
                    {reviewer.notes.length > 0 ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {reviewer.notes.join(' ')}
                      </p>
                    ) : null}
                  </div>

                  <AssignReviewerButton
                    tenantSlug={tenantSlug}
                    submissionId={submissionId}
                    reviewerId={reviewer.userId}
                    reviewerName={reviewer.name}
                    action={assignReviewerAction}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Bloqueados — com motivo */}
        {board.blocked.length > 0 ? (
          <details className="rounded-lg border border-border bg-card p-4">
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
              Bloqueados por conflito de interesse ({board.blocked.length})
            </summary>
            <ul className="mt-3 space-y-2" data-testid="blocked-reviewers">
              {board.blocked.map((entry) => (
                <li key={entry.userId} className="flex items-start gap-2 text-xs">
                  <Ban className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-hidden />
                  <span>
                    <span className="font-medium">{entry.name}</span>
                    <span className="block text-muted-foreground">{entry.reason}</span>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      {/* ── Pareceres recebidos ───────────────────────────────────────────── */}
      <section className="space-y-4">
        <h2 className="text-sm font-medium">
          Pareceres recebidos ({panel.reviews.filter((r) => r.submittedAt).length})
        </h2>

        {panel.reviews.length === 0 ? (
          <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
            Nenhum parecer recebido ainda.
          </p>
        ) : (
          <ul className="space-y-3" data-testid="received-reviews">
            {panel.reviews.map((review) => (
              <li key={review.reviewId} className="space-y-3 rounded-lg border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">{review.reviewerName}</span>
                  <span className="flex items-center gap-2 text-xs">
                    {review.recommendation ? (
                      <span className="rounded border border-border px-2 py-0.5 text-muted-foreground">
                        {formatRecommendationLabel(review.recommendation)}
                      </span>
                    ) : null}
                    {review.weightedScore !== null ? (
                      <span className="font-semibold tabular-nums">
                        {formatScorePtBr(review.weightedScore)}
                      </span>
                    ) : null}
                  </span>
                </div>

                {/* Notas por critério */}
                <dl className="grid gap-1 text-xs sm:grid-cols-2">
                  {panel.rubric.map((criterion) => (
                    <div key={criterion.key} className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">{criterion.label}</dt>
                      <dd className="tabular-nums">
                        {String(review.scores[criterion.key] ?? '—')} / {criterion.maxScore}
                      </dd>
                    </div>
                  ))}
                </dl>

                {review.feedbackToAuthor ? (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">
                      Comentários ao autor
                    </p>
                    <p className="whitespace-pre-line text-sm">{review.feedbackToAuthor}</p>
                  </div>
                ) : null}

                {review.confidentialComments ? (
                  <div className="space-y-1 rounded border border-warning/30 bg-warning-soft p-3">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-warning-strong">
                      <ShieldCheck className="size-3.5" aria-hidden />
                      Confidencial ao comitê
                    </p>
                    <p className="whitespace-pre-line text-sm text-warning-strong">
                      {review.confidentialComments}
                    </p>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Decisão ───────────────────────────────────────────────────────── */}
      <section className="space-y-4 rounded-lg border border-border bg-card p-5">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <UserPlus className="size-4" aria-hidden />
          Decisão do comitê
        </h2>

        {/*
          Decidida, a tela diz a decisão em vez de oferecer o formulário de novo (F185 ·
          ADR-664). A ação revalida esta rota, e o MESMO texto da confirmação passa a vir
          do servidor — o retorno da ação não some no re-render (armadilha 76).
        */}
        {isDecided ? (
          <div
            className="space-y-1 rounded-lg border border-success/40 bg-card p-4"
            data-testid="decision-recorded"
          >
            <p className="font-medium text-success-strong">{decisionRecordedMessage(panel.status)}</p>
            <p className="text-xs text-muted-foreground">
              A decisão é definitiva para o autor e fica registrada para auditoria.
            </p>
          </div>
        ) : (
          <>
            {acceptanceContext ? (
              <p className="rounded-md border border-border bg-surface-low/60 px-3 py-2 text-xs text-muted-foreground">
                Esta proposta veio de uma chamada: o <strong className="text-foreground">aceite</strong> é
                pelo <strong className="text-foreground">Protocolo de aceite</strong>, logo abaixo, que
                também cria a atividade e convida o proponente. Aqui você solicita revisão ou rejeita.
              </p>
            ) : null}

            <DecisionForm
              tenantSlug={tenantSlug}
              submissionId={submissionId}
              consensus={panel.consensus}
              quorumSatisfied={panel.quorum.satisfied}
              quorumMessage={panel.quorum.message}
              suggested={panel.suggestedRecommendation}
              acceptViaProtocol={acceptanceContext !== null}
              action={recordDecisionAction}
            />
          </>
        )}
      </section>

      {/*
        ── PROTOCOLO DE ACEITE (FASE 33) ───────────────────────────────────────
        Aparece só para a proposta que VEIO DE UMA CHAMADA: submissão de artigo não tem
        tipo de atividade nem proponente a convidar.

        ─────────────────────────────────────────────────────────────────────────
        POR QUE A SEÇÃO CONTINUA NA TELA DEPOIS DA DECISÃO (armadilha 76)
        ─────────────────────────────────────────────────────────────────────────
        A primeira versão escondia a seção quando a proposta já tinha decisão. O efeito
        era o pior possível: o organizador clicava em "Registrar aceite", o Server
        Component re-renderizava com o status novo, a seção desaparecia — e o retorno da
        própria ação ia junto, sem nenhuma confirmação na tela. Agora o painel recebe a
        situação atual e MOSTRA o que aconteceu; decidir de novo não é oferecido porque
        o status decidido troca o formulário por um aviso (e o motor de decisão recusaria
        a transição de qualquer forma).
      */}
      {acceptanceContext ? (
        <section className="space-y-4 rounded-lg border border-border bg-card p-5">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            <CalendarPlus className="size-4" aria-hidden />
            Protocolo de aceite
          </h2>

          <p className="text-xs text-muted-foreground">
            Registrar o aceite é a decisão do comitê (a mesma permissão, o mesmo motor de
            quórum e a mesma trilha). Criar a atividade na programação e convidar o
            proponente são escolhas SUAS, marcadas abaixo.
          </p>

          <ProposalAcceptancePanel
            tenantSlug={tenantSlug}
            eventSlug={acceptanceContext.eventSlug}
            eventId={acceptanceContext.eventId}
            submissionId={submissionId}
            eventTimeZone={acceptanceContext.eventTimeZone}
            kindLabel={acceptanceContext.kindLabel}
            callTitle={acceptanceContext.callTitle}
            proposedTitle={acceptanceContext.proposedTitle}
            workloadMinutes={acceptanceContext.workloadMinutes}
            authorName={acceptanceContext.authorName}
            authorEmail={acceptanceContext.authorEmail}
            activityType={acceptanceContext.activityType}
            activityTypeOptions={activityTypeOptions}
            roomOptions={roomOptions}
            decidedStatus={isDecided ? acceptanceContext.status : null}
            decidedAt={isDecided ? acceptanceContext.decidedAt : null}
            action={acceptProposalAction}
          />
        </section>
      ) : null}
    </main>
  );
}
