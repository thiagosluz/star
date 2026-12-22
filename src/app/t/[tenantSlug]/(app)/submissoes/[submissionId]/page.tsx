import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect, notFound } from 'next/navigation';
import { CheckCircle2, Clock, FileText, AlertCircle } from 'lucide-react';

import { getRequestContext } from '@/lib/auth/session';
import { requireUuidParam } from '@/lib/validation/id';
import { loadSubmissionPageAccess } from '@/lib/review/submission-access';
import {
  canChangeSubmissionTrackOf,
  getSubmission,
  listTrackOptionsForSubmission,
  resolveRubric,
} from '@/lib/review/submission-service';
import { getSubmissionAuthors } from '@/lib/review/author-service';
import {
  canDeleteSubmission,
  canRemoveSubmissionFile,
  canUploadSubmissionFile,
  evaluateSubmissionReadiness,
  isEditableByAuthor,
  SUBMISSION_DRAFT_ARRIVAL_NOTICE,
  type SubmissionStatus,
} from '@/domain/review/submission-rules';
import {
  formatScorePtBr,
  submissionStatusTone,
  type SubmissionStatusTone,
} from '@/domain/review/review-ux-rules';
import { PROCEEDINGS_PUBLICATION_TERM_TEXT } from '@/domain/proceedings/proceedings-rules';
import { canWithdrawSubmission } from '@/domain/review/submission-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import {
  confirmUploadAction,
  deleteDraftSubmissionAction,
  recordProceedingsPermissionAction,
  removeSubmissionFileAction,
  withdrawSubmissionAction,
  requestUploadAction,
  saveSubmissionAuthorsAction,
  submitSubmissionAction,
  updateSubmissionDraftAction,
} from '@/app/actions/review-actions';
import { ProceedingsPermissionForm } from '@/components/proceedings/proceedings-permission-form';
import { SubmissionUploader, type UploadKind } from '@/components/review/submission-uploader';
import { SubmitSubmissionButton } from '@/components/review/submit-submission-button';
import { AuthorEditor } from '@/components/review/author-editor';
import { DeleteDraftButton } from '@/components/review/delete-draft-button';
import { WithdrawSubmissionButton } from '@/components/review/withdraw-submission-button';
import { SubmissionDraftForm } from '@/components/review/submission-draft-form';
import { isScientific } from '@/domain/proposals/call-rules';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { dateTimeFormat } from '@/domain/shared/intl-format';

export const metadata: Metadata = { title: 'Submissão' };
export const dynamic = 'force-dynamic';

const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Rascunho',
  SUBMITTED: 'Enviada',
  UNDER_REVIEW: 'Em avaliação',
  REVISION_REQUESTED: 'Revisão solicitada',
  ACCEPTED: 'Aceita',
  REJECTED: 'Rejeitada',
  WITHDRAWN: 'Retirada',
  CANCELED: 'Cancelada',
};

const STATUS_TONE_CLASS: Record<SubmissionStatusTone, string> = {
  success: 'border-success/40 bg-success-soft/60 text-success-strong',
  warning: 'border-warning/40 bg-warning-soft/60 text-warning-strong',
  info: 'border-secondary/50 bg-secondary-soft/60 text-secondary-strong',
  destructive: 'border-destructive/40 bg-destructive/10 text-destructive',
  neutral: 'border-border text-muted-foreground',
};

/**
 * Detalhe da submissão do autor.
 *
 * Os artefatos aparecem com o upload direto ao storage. O autor vê o status de
 * cada um; a validação de prontidão para envio acontece no servidor.
 */
export default async function SubmissionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; submissionId: string }>;
  searchParams: Promise<{ novo?: string; rascunho?: string }>;
}) {
  const resolvedParams = await params;
  const submissionId = requireUuidParam(resolvedParams, 'submissionId');
  const { tenantSlug } = resolvedParams;
  const { novo, rascunho } = await searchParams;

  const context = await getRequestContext();
  if (!context) {
    redirect(
      `/login?redirectTo=${encodeURIComponent(
        tenantPath(tenantSlug, `/submissoes/${submissionId}`),
      )}`,
    );
  }

  if (!context.activeTenant || context.activeTenant.tenantSlug !== tenantSlug) {
    redirect('/selecionar-instituicao');
  }

  const tenantId = context.activeTenant.tenantId;

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   *  A PÁGINA É DO AUTOR (FASE 74 · fatia 2)
   * ═══════════════════════════════════════════════════════════════════════════
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  O QUE ACONTECIA
   * ─────────────────────────────────────────────────────────────────────────────
   *  `getSubmission` filtra por INSTITUIÇÃO, e a página não comparava o
   *  `submittedById`: qualquer membro do tenant que tivesse o UUID lia os metadados
   *  de um trabalho alheio — resumo, autores com e-mail, arquivos, nota e decisão.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  A RESPOSTA É 404, E É A MESMA DE "NÃO EXISTE"
   * ─────────────────────────────────────────────────────────────────────────────
   *  Quem não é o autor recebe o mesmo 404 de uma submissão inexistente: dizer
   *  "esta submissão não é sua" transformaria a página num oráculo de existência
   *  (daria para varrer UUIDs e descobrir quais são reais).
   *
   *  Não há leitor legítimo que NÃO seja o autor nesta tela: o comitê trabalha em
   *  `/comite/<submissionId>` (FASE 33), com permissão própria e outro serviço, e o
   *  coautor nunca pôde agir aqui (o upload já responde `NOT_OWNER` desde a fatia 1,
   *  e a autoria só é editável por quem submeteu).
   *
   *  A conferência vem ANTES do detalhe: recusar depois de ler os metadados seria
   *  confiar que nada no caminho até o `notFound()` vaza — e a lista de bloqueios, a
   *  rubrica e a autoria já viriam carregadas.
   */
  const access = await loadSubmissionPageAccess({
    tenantId,
    submissionId,
    viewerId: context.user.id,
  });

  if (!access.ok) notFound();

  const submission = await getSubmission(tenantId, submissionId);

  if (!submission) notFound();

  const rubric = await resolveRubric(tenantId, {
    trackId: submission.trackId,
    callId: submission.callId,
  });
  const editable = isEditableByAuthor(submission.status as SubmissionStatus);
  /**
   * Só o RASCUNHO pode ser excluído (revisão da FASE 4). A decisão é do domínio —
   * depois do envio, a submissão é registro do que foi avaliado.
   */
  const deletable = canDeleteSubmission(submission.status as SubmissionStatus);

  /**
   * RETIRAR é diferente de EXCLUIR (FASE 56 · dívida E31): o trabalho sai do páreo e o
   * registro FICA. Vale enquanto o resultado não foi decidido — depois disso, quem
   * conversa com a comissão é a pessoa, e o botão nem aparece.
   */
  const withdrawable = canWithdrawSubmission(submission.status as SubmissionStatus);

  /**
   * Autoria (FASE 17, item E6).
   *
   * Lida por um serviço próprio — e não de `submission.authors` — porque o vínculo
   * de conta precisa vir junto: sem ele, editar a lista derrubaria o acesso do
   * coautor ao próprio crédito.
   */
  const authorsView = await getSubmissionAuthors({
    tenantId,
    submissionId,
    userId: context.user.id,
  });

  const currentByKind = new Map(
    submission.files
      .filter((file) => file.isCurrent)
      .map((file) => [file.kind, file]),
  );

  const uploadKinds: UploadKind[] = submission.requiresBlindReview
    ? ['BLIND_PDF', 'IDENTIFIED_PDF']
    : ['IDENTIFIED_PDF'];

  /**
   * Trilha: o seletor e a permissão de troca (FASE 51 · dívida E32).
   *
   * As dependências vêm do BANCO (parecer e atribuição), e a leitura só acontece
   * quando a tela vai mesmo oferecer a troca — não se paga uma consulta por uma
   * decisão que já está tomada pelo estado.
   */
  const trackChangeVerdict = await canChangeSubmissionTrackOf(tenantId, submissionId);
  const trackOptions = trackChangeVerdict.allowed
    ? await listTrackOptionsForSubmission(tenantId, submission.eventId)
    : [];

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   *  OS BLOQUEIOS DA TELA SÃO OS DO SERVIDOR (FASE 74 · fatia 2)
   * ═══════════════════════════════════════════════════════════════════════════
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  O DEFEITO
   * ─────────────────────────────────────────────────────────────────────────────
   *  A lista era escrita à mão aqui com TRÊS condições (autores, PDF cego, PDF
   *  identificado) e o serviço cobrava uma QUARTA: a trilha, que a chamada
   *  científica exige (`evaluateSubmissionReadiness`). Numa chamada científica sem
   *  trilha a tela dizia "Tudo pronto para o envio" e o servidor recusava — a
   *  mesma mentira do relato, só que na tela do rascunho.
   *
   *  ─────────────────────────────────────────────────────────────────────────────
   *  A CORREÇÃO É USAR A FONTE, NÃO ACRESCENTAR UMA LINHA
   * ─────────────────────────────────────────────────────────────────────────────
   *  Acrescentar "trilha" aqui consertaria este caso e deixaria o próximo: a régua
   *  é uma só (`evaluateSubmissionReadiness`, a MESMA que `submitSubmission` chama),
   *  e é ela que a tela passa a ler. Os dados vêm do detalhe da submissão, o
   *  `proposalKind` da chamada de origem (que decide se a proposta é científica).
   *  O teste de integração compara esta lista com os bloqueios que o serviço
   *  devolve — divergência ali é o defeito.
   */
  const readiness = evaluateSubmissionReadiness({
    title: submission.title,
    abstract: submission.abstract,
    keywords: submission.keywords,
    language: submission.language,
    trackId: submission.trackId,
    /**
     * Só a versão CORRENTE conta: um arquivo antigo confirmado não satisfaz o envio
     * (o serviço lê `isCurrent: true`). O checksum é a prova de integridade.
     */
    files: submission.files
      .filter((file) => file.isCurrent)
      .map((file) => ({ kind: file.kind, checksum: file.checksum })),
    requiresBlindReview: submission.requiresBlindReview,
    authorCount: submission.authors.length,
    proposalKind: access.callKind,
  });

  const blockers = readiness.blockers;

  return (
    <main className="page-leitura space-y-8">
      <PageHeader
        title={submission.title}
        eyebrow={TENANT_NAV_GROUPS.participacao}
        description={
          <>
            {submission.trackName ?? 'Sem trilha'}
            {submission.submittedAt
              ? ` · enviada em ${dateTimeFormat('pt-BR', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                }).format(submission.submittedAt)}`
              : ' · não enviada'}
          </>
        }
        badge={
          <>
            <span className="rounded border border-border px-2 py-0.5 code-data text-muted-foreground">
              {submission.protocol}
            </span>
            <span
              className={`rounded border px-2 py-0.5 text-xs font-medium ${STATUS_TONE_CLASS[submissionStatusTone(submission.status)]}`}
              data-testid="submission-status"
            >
              {STATUS_LABEL[submission.status] ?? submission.status}
            </span>
            {submission.requiresBlindReview ? (
              <span className="rounded border border-warning/40 px-2 py-0.5 text-xs text-warning-strong">
                Revisão cega
              </span>
            ) : null}
          </>
        }
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Minhas submissões', href: tenantPath(tenantSlug, '/submissoes') },
          { label: submission.title },
        ]}
        actions={
          <>
            {/* Excluir é ação sem volta, e só o rascunho a oferece. */}
            {/* Excluir é para o RASCUNHO; retirar é para o trabalho já enviado. */}
            {withdrawable ? (
              <WithdrawSubmissionButton
                tenantSlug={tenantSlug}
                submissionId={submissionId}
                title={submission.title}
                action={withdrawSubmissionAction}
              />
            ) : null}

            {deletable ? (
              <DeleteDraftButton
                tenantSlug={tenantSlug}
                submissionId={submissionId}
                title={submission.title}
                action={deleteDraftSubmissionAction}
                testId="delete-draft"
              />
            ) : null}
          </>
        }
      />

      {/*
        ─── O AVISO QUE EXPLICA A CHEGADA (FASE 74 · ajuste da fatia 2) ───
        A action redireciona para cá com `?rascunho=1` quando o envio pela página
        pública recusa por prontidão. Sem esta frase, a pessoa que acabou de
        clicar em "Enviar proposta" cairia num rascunho sem saber se o envio
        funcionou ou por que ela está ali.

        O TEXTO VEM DO DOMÍNIO (`SUBMISSION_DRAFT_ARRIVAL_NOTICE`), e não é escrito
        nesta tela: a mesma frase é o contrato do teste, e a superfície que a
        mostra não pode ter a própria versão dela.

        ELE NÃO SUBSTITUI OS BLOQUEIOS: o aviso diz por que a pessoa chegou; a
        lista de "Enviar para avaliação", logo abaixo, continua dizendo o que falta
        — e é a MESMA régua que o servidor aplica.

        O `?rascunho=1` FICA na URL depois do reload, de propósito: ele descreve o
        fato (a chegada por uma recusa), e não um evento de uso único. Consumir o
        parâmetro exigiria estado de cliente ou um cookie de "já avisei" — e a
        pessoa que recarrega a página justamente para conferir o que falta perderia
        a explicação no exato momento em que voltou a ela.
      */}
      {submission.status === 'SUBMITTED' ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success/40 bg-success-soft/60 px-4 py-3 text-sm text-success-strong"
          data-testid="submission-submitted"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden />
            <div className="space-y-0.5">
              <p className="font-semibold">Submissão enviada para avaliação.</p>
              <p className="text-xs text-foreground/80">
                Protocolo <span className="code-data font-medium">{submission.protocol}</span> — seu
                trabalho já está na fila do comitê científico.
              </p>
            </div>
          </div>
          <Link
            href={tenantPath(tenantSlug, '/submissoes')}
            className="rounded-md border border-success/40 bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
          >
            Voltar para Minhas submissões
          </Link>
        </div>
      ) : null}

      {rascunho === '1' && submission.status === 'DRAFT' ? (
        <p
          className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning-strong"
          data-testid="draft-arrival-notice"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {SUBMISSION_DRAFT_ARRIVAL_NOTICE}
        </p>
      ) : null}

      {novo && submission.status === 'DRAFT' ? (
        <p
          className="flex items-center gap-2 rounded-md border border-success/40 bg-success/10 px-3 py-2 text-sm text-success-strong"
          data-testid="draft-created"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden />
          Rascunho criado. Anexe o arquivo e envie para avaliação quando estiver pronto.
        </p>
      ) : null}

      {/* ── Resultado da avaliação ────────────────────────────────────────── */}
      {submission.finalScore !== null || submission.decisionNotes ? (
        <section className="space-y-2 rounded-lg border border-border bg-card p-5">
          <h2 className="font-medium">Resultado da avaliação</h2>
          {submission.finalScore !== null ? (
            <p className="text-sm">
              Nota final:{' '}
              <span className="font-semibold tabular-nums">
                {formatScorePtBr(submission.finalScore)}
              </span>{' '}
              / 100
            </p>
          ) : null}
          {submission.decisionNotes ? (
            <p className="whitespace-pre-line text-sm text-muted-foreground">
              {submission.decisionNotes}
            </p>
          ) : null}
        </section>
      ) : null}

      {/* ── Conteúdo: editável enquanto o autor pode editar ────────────────── */}
      {editable ? (
        /**
         * O rascunho abre com os campos PRONTOS para ajuste (revisão da FASE 4).
         * Antes, o resumo era só leitura: o autor não tinha onde corrigir uma
         * palavra-chave — e era isso que fazia o envio falhar sem saída.
         */
        <SubmissionDraftForm
          tenantSlug={tenantSlug}
          submissionId={submissionId}
          initial={{
            title: submission.title,
            abstract: submission.abstract,
            keywords: submission.keywords,
            language: submission.language,
            trackId: submission.trackId,
          }}
          tracks={trackOptions}
          /**
           * A liberação é decidida AQUI, pela regra do domínio, com as dependências
           * lidas do banco — a tela não recalcula nada (FASE 51 · dívida E32).
           */
          canChangeTrack={trackChangeVerdict.allowed}
          trackRequired={access.callKind == null || isScientific(access.callKind)}
          action={updateSubmissionDraftAction}
        />
      ) : (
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
      )}

      {/* ── Autoria (FASE 17, item E6) ────────────────────────────────────── */}
      {authorsView ? (
        <AuthorEditor
          tenantSlug={tenantSlug}
          submissionId={submissionId}
          authors={authorsView.authors.map((author) => ({
            userId: author.userId,
            name: author.name,
            email: author.email,
            institution: author.institution,
            orcidId: author.orcidId,
            isCorresponding: author.isCorresponding,
          }))}
          action={saveSubmissionAuthorsAction}
          editable={authorsView.editable}
        />
      ) : null}

      {/* ── Artefatos ─────────────────────────────────────────────────────── */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">Arquivos</h2>
          <p className="text-xs text-muted-foreground">
            Enviados direto ao armazenamento; a integridade é conferida por SHA-256.
          </p>
        </div>

        <div className="space-y-2" data-testid="submission-files">
          {uploadKinds.map((kind) => {
            const existing = currentByKind.get(kind);
            return (
              <SubmissionUploader
                key={kind}
                tenantSlug={tenantSlug}
                submissionId={submissionId}
                kind={kind}
                requestUploadAction={requestUploadAction}
                confirmUploadAction={confirmUploadAction}
                removeFileAction={removeSubmissionFileAction}
                canRemove={canRemoveSubmissionFile(submission.status as SubmissionStatus)}
                existing={
                  existing
                    ? {
                        kind,
                        fileName: existing.fileName,
                        sizeBytes: existing.sizeBytes,
                        checksum: existing.checksum,
                        version: existing.version,
                      }
                    : null
                }
                disabled={
                  !canUploadSubmissionFile({
                    status: submission.status as SubmissionStatus,
                    kind,
                  })
                }
              />
            );
          })}
        </div>
      </section>

      {submission.status === 'ACCEPTED' ? (
        <section className="space-y-4" data-testid="camera-ready-section">
          <div className="space-y-1">
            <h2 className="text-sm font-medium">
              Versão final (camera-ready) e autorização de publicação nos anais
            </h2>
            <p className="text-xs text-muted-foreground">
              Envie o PDF final identificado com o nome dos autores e registre o termo de publicação para compor o volume oficial do evento.
            </p>
          </div>

          <ProceedingsPermissionForm
            tenantSlug={tenantSlug}
            submissionId={submissionId}
            termText={PROCEEDINGS_PUBLICATION_TERM_TEXT}
            acceptedAtIso={submission.proceedingsPermissionAcceptedAt?.toISOString() ?? null}
            acceptedVersion={submission.proceedingsPermissionVersion}
            action={recordProceedingsPermissionAction}
          />

          <SubmissionUploader
            tenantSlug={tenantSlug}
            submissionId={submissionId}
            kind="CAMERA_READY"
            requestUploadAction={requestUploadAction}
            confirmUploadAction={confirmUploadAction}
            existing={
              currentByKind.get('CAMERA_READY')
                ? {
                    kind: 'CAMERA_READY',
                    fileName: currentByKind.get('CAMERA_READY')!.fileName,
                    sizeBytes: currentByKind.get('CAMERA_READY')!.sizeBytes,
                    checksum: currentByKind.get('CAMERA_READY')!.checksum,
                    version: currentByKind.get('CAMERA_READY')!.version,
                  }
                : null
            }
            disabled={false}
          />
        </section>
      ) : null}

      {/* ── Critérios de avaliação (transparência) ────────────────────────── */}
      <section className="space-y-3">
        <h2 className="text-sm font-medium">Critérios de avaliação da trilha</h2>
        <ul className="space-y-1.5">
          {rubric.map((criterion) => (
            <li key={criterion.key} className="flex items-start gap-2 text-xs">
              <FileText className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span>
                <span className="font-medium">{criterion.label}</span>
                <span className="text-muted-foreground">
                  {' '}
                  · peso {criterion.weight} · nota até {criterion.maxScore}
                </span>
                {criterion.description ? (
                  <span className="block text-muted-foreground">{criterion.description}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* ── Envio ─────────────────────────────────────────────────────────── */}
      {editable ? (
        <section className="space-y-3 rounded-lg border border-border bg-card p-5">
          <h2 className="font-medium">Enviar para avaliação</h2>

          {blockers.length > 0 ? (
            <ul className="space-y-1" data-testid="submit-blockers">
              {blockers.map((blocker) => (
                <li
                  key={blocker}
                  className="flex items-start gap-2 text-sm text-warning-strong"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {blocker}
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-2 text-sm text-success-strong">
              <CheckCircle2 className="size-4" aria-hidden />
              Tudo pronto para o envio.
            </p>
          )}

          {/*
            OS AVISOS TAMBÉM SÃO DA RÉGUA (FASE 74): são coisas que NÃO impedem o
            envio — hoje, a versão identificada que a publicação vai exigir. A tela
            não os transforma em bloqueio (o botão continua habilitado), mas também
            não os esconde: quem envia sem eles descobre a falta depois, na hora de
            publicar.
          */}
          {readiness.warnings.length > 0 ? (
            <ul className="space-y-1" data-testid="submit-warnings">
              {readiness.warnings.map((warning) => (
                <li
                  key={warning}
                  className="flex items-start gap-2 text-xs text-muted-foreground"
                >
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  {warning}
                </li>
              ))}
            </ul>
          ) : null}

          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Clock className="size-3.5" aria-hidden />
            Depois de enviada, alterações no arquivo criam uma nova versão — o parecer
            continua apontando para o que foi avaliado.
          </p>

          <SubmitSubmissionButton
            tenantSlug={tenantSlug}
            submissionId={submissionId}
            disabled={blockers.length > 0}
            action={submitSubmissionAction}
          />
        </section>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <CheckCircle2 className="size-4" aria-hidden />
          Submissão enviada. Acompanhe o andamento pela lista de submissões.
        </p>
      )}
    </main>
  );
}
