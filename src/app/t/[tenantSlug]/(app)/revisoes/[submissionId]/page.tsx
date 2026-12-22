import type { Metadata } from 'next';
import { redirect, notFound } from 'next/navigation';
import { Download, EyeOff, ShieldAlert } from 'lucide-react';

import { getRequestContext } from '@/lib/auth/session';
import { requireUuidParam } from '@/lib/validation/id';
import { withTenant } from '@/lib/db/tenant-client';
import { resolveRubric } from '@/lib/review/submission-service';
import { isScanningEnabled } from '@/lib/storage/scan-service';
import { canServeFile } from '@/domain/review/file-scan-rules';
import { canAccessSubmissionFile, reviewerFacingFileName } from '@/domain/review/review-rules';
import { formatSubmissionFileKindLabel } from '@/domain/review/review-ux-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { submitReviewAction } from '@/app/actions/review-actions';
import { ReviewForm } from '@/components/review/review-form';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { dateTimeFormat } from '@/domain/shared/intl-format';

export const metadata: Metadata = { title: 'Parecer' };
export const dynamic = 'force-dynamic';

/**
 * Página de avaliação de uma submissão.
 *
 * ─── A REVISÃO CEGA É APLICADA AQUI ──────────────────────────────────────────
 * Os artefatos são filtrados ANTES de chegar ao componente, usando
 * `canAccessSubmissionFile` do domínio. Em revisão cega, o revisor recebe apenas
 * o PDF cego — a versão identificada e os dados dos autores não são sequer
 * consultados, muito menos enviados ao navegador.
 *
 * O acesso é verificado pela existência da ATRIBUIÇÃO: só quem foi designado
 * revisor consegue abrir a página.
 */
export default async function ReviewSubmissionPage({
  params,
}: {
  params: Promise<{ tenantSlug: string; submissionId: string }>;
}) {
  const resolvedParams = await params;
  const submissionId = requireUuidParam(resolvedParams, 'submissionId');
  const { tenantSlug } = resolvedParams;

  const context = await getRequestContext();
  if (!context) {
    redirect(
      `/login?redirectTo=${encodeURIComponent(
        tenantPath(tenantSlug, `/revisoes/${submissionId}`),
      )}`,
    );
  }

  if (!context.activeTenant || context.activeTenant.tenantSlug !== tenantSlug) {
    redirect('/selecionar-instituicao');
  }

  const tenantId = context.activeTenant.tenantId;
  const reviewerId = context.user.id;

  const data = await withTenant(tenantId, async (tx) => {
    const assignment = await tx.reviewAssignment.findFirst({
      where: {
        submissionId,
        reviewerId,
        status: { notIn: ['DECLINED', 'RECUSED'] },
      },
      select: { id: true, isBlind: true, dueAt: true, status: true },
    });

    if (!assignment) return null;

    const submission = await tx.submission.findFirst({
      where: { id: submissionId, deletedAt: null },
      select: {
        id: true,
        protocol: true,
        title: true,
        abstract: true,
        keywords: true,
        language: true,
        trackId: true,
        /** A rubrica da CHAMADA vence a da trilha (FASE 33). */
        callId: true,
        call: { select: { reviewRubric: true } },
        track: { select: { name: true, requiresBlindReview: true, reviewRubric: true } },
        event: { select: { title: true } },
        // A AUTORIA SÓ É CARREGADA QUANDO A REVISÃO NÃO É CEGA.
        authors: true,
        files: {
          where: { isCurrent: true, deletedAt: null },
          select: {
            id: true,
            kind: true,
            fileName: true,
            sizeBytes: true,
            scanStatus: true,
          },
        },
      },
    });

    if (!submission) return null;

    const review = await tx.review.findFirst({
      where: { submissionId, reviewerId },
      select: {
        id: true,
        submittedAt: true,
        weightedScore: true,
        recommendation: true,
        scores: true,
        feedbackToAuthor: true,
        confidentialComments: true,
      },
    });

    return { assignment, submission, review };
  });

  if (!data) notFound();

  const { assignment, submission, review } = data;

  /**
   * Filtro de artefatos pela regra de revisão cega.
   *
   * `viewerRole: 'REVIEWER'` é o que ativa a restrição. O resultado é aplicado
   * aqui, no servidor — o cliente nunca recebe o que não pode ver.
   */
  const visibleFiles = submission.files.filter((file) =>
    canAccessSubmissionFile({
      kind: file.kind as never,
      viewerRole: 'REVIEWER',
      isBlind: assignment.isBlind,
    }),
  );

  const rubric = await resolveRubric(tenantId, {
    trackId: submission.trackId,
    callId: submission.callId,
  });

  /**
   * ─── O ARQUIVO Bloqueado PRECISA DIZER POR QUÊ (FASE 36) ─────────────────────
   *  Desde a inspeção de arquivos, um artefato pode estar listado e NÃO ter link: o
   *  portão recusa o que ainda não foi inspecionado e o que tem ameaça detectada. Sem
   *  guardar o motivo, a tela mostrava o arquivo, escondia o botão e deixava o revisor
   *  sem saber se era permissão, arquivo ausente ou bloqueio — o "botão que não
   *  existe" da armadilha 72, na versão que ninguém percebe.
   *
   *  FASE 182 (ADR-643): o link é a rota da aplicação, não a URL assinada — a chave
   *  do objeto carrega o nome que o autor deu ao arquivo. O portão continua sendo
   *  `canServeFile`, decidido aqui para a tela e de novo na rota a cada clique.
   */
  const scanningEnabled = isScanningEnabled();
  const blockedFiles = new Map<string, string>();
  for (const file of visibleFiles) {
    const serve = canServeFile({ status: file.scanStatus, scanningEnabled });
    if (!serve.ok) blockedFiles.set(file.id, serve.message);
  }
  const downloadHref = (fileId: string) =>
    `/api/t/${tenantSlug}/revisoes/${submissionId}/arquivos/${fileId}`;

  return (
    <main className="page-leitura space-y-8">
      <PageHeader
        title={submission.title}
        eyebrow={TENANT_NAV_GROUPS.comite}
        description={
          <>
            {submission.event.title}
            {submission.track?.name ? ` · ${submission.track.name}` : ''}
            {assignment.dueAt
              ? ` · prazo ${dateTimeFormat('pt-BR', { dateStyle: 'long' }).format(assignment.dueAt)}`
              : ''}
          </>
        }
        badge={
          <>
            <span className="rounded border border-border px-2 py-0.5 code-data text-muted-foreground">
              {submission.protocol}
            </span>
            {assignment.isBlind ? (
              <span className="inline-flex items-center gap-1 rounded border border-warning/40 px-2 py-0.5 text-xs text-warning-strong">
                <EyeOff className="size-3" aria-hidden />
                Revisão cega
              </span>
            ) : null}
            {review?.submittedAt ? (
              <span className="rounded border border-success/40 px-2 py-0.5 text-xs text-success-strong">
                Parecer enviado
              </span>
            ) : null}
          </>
        }
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Minhas revisões', href: tenantPath(tenantSlug, '/revisoes') },
          { label: submission.title },
        ]}
      />

      {/* ── Aviso de revisão cega ─────────────────────────────────────────── */}
      {assignment.isBlind ? (
        <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft p-3 text-xs text-warning-strong">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Esta é uma <strong>revisão cega</strong>. A identificação dos autores não é
            exibida a você e apenas a versão sem identificação está disponível. Avalie o
            conteúdo pelo mérito.
          </span>
        </p>
      ) : null}

      {/* ── Resumo ────────────────────────────────────────────────────────── */}
      <section className="space-y-3">
        <h2 className="text-sm font-medium">Resumo</h2>
        <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
          {submission.abstract}
        </p>
        {submission.keywords.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {submission.keywords.map((keyword) => (
              <li
                key={keyword}
                className="rounded border border-border px-2 py-0.5 text-xs text-muted-foreground"
              >
                {keyword}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {/* ── Artefatos permitidos ──────────────────────────────────────────── */}
      <section className="space-y-3">
        <h2 className="text-sm font-medium">Arquivos disponíveis para avaliação</h2>

        {visibleFiles.length === 0 ? (
          <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
            Nenhum arquivo disponível para consulta nesta revisão.
          </p>
        ) : (
          <ul className="space-y-2" data-testid="reviewable-files">
            {visibleFiles.map((file) => (
              <li
                key={file.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm" data-testid={`reviewer-file-name-${file.id}`}>
                    {reviewerFacingFileName({
                      protocol: submission.protocol,
                      fileName: file.fileName,
                      isBlind: assignment.isBlind,
                    })}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatSubmissionFileKindLabel(file.kind)} · {(Number(file.sizeBytes) / 1024).toFixed(0)} KB
                  </p>
                </div>

                {!blockedFiles.has(file.id) ? (
                  <a
                    href={downloadHref(file.id)}
                    data-testid={`reviewer-file-download-${file.id}`}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium transition hover:bg-accent"
                  >
                    <Download className="size-3.5" aria-hidden />
                    Baixar
                  </a>
                ) : (
                  <p
                    className="max-w-[20rem] shrink-0 text-right text-xs text-warning-strong"
                    data-testid={`file-blocked-${file.id}`}
                  >
                    {blockedFiles.get(file.id)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}

        <p className="text-xs text-muted-foreground">
          O download passa pela plataforma e confere a sua designação a cada clique.
        </p>
      </section>

      {/* ── Formulário de parecer ─────────────────────────────────────────── */}
      <section className="space-y-4">
        <h2 className="text-sm font-medium">Seu parecer</h2>
        <ReviewForm
          tenantSlug={tenantSlug}
          submissionId={submissionId}
          rubric={rubric}
          action={submitReviewAction}
          alreadySubmitted={Boolean(review?.submittedAt)}
          submittedReview={
            review?.submittedAt
              ? {
                  weightedScore: review.weightedScore !== null ? Number(review.weightedScore) : null,
                  recommendation: review.recommendation,
                  scores:
                    review.scores && typeof review.scores === 'object' && !Array.isArray(review.scores)
                      ? Object.fromEntries(
                          Object.entries(review.scores as Record<string, unknown>)
                            .filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
                            .map(([k, v]) => [k, v as number]),
                        )
                      : {},
                  feedbackToAuthor: review.feedbackToAuthor,
                  confidentialComments: review.confidentialComments,
                }
              : null
          }
        />
      </section>
    </main>
  );
}
