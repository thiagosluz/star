import Link from 'next/link';
import { Award, Download, ExternalLink, Lock, MessageSquareHeart, QrCode, ShieldCheck } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { can } from '@/domain/rbac/authorization';
import { getRequestContext } from '@/lib/auth/session';
import { tenantPath } from '@/domain/tenancy/resolution';
import { CERTIFICATE_KIND_LABELS } from '@/domain/certificates/certificate-rules';
import { evaluateCertificateSurveyGate } from '@/domain/surveys/survey-rules';
import { listCertificates } from '@/lib/certificates/certificate-service';
import { listRequestableCertificates } from '@/lib/certificates/certificate-requestable-service';
import { getUserEventSurveyGates } from '@/lib/surveys/survey-service';
import { withTenant } from '@/lib/db/tenant-client';
import { RequestCertificateForm } from '@/components/certificates/request-form';
import { RevokeCertificateForm } from '@/components/certificates/issue-panel';
import { EmptyState, PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { requestMyCertificateAction, revokeCertificateAction } from '@/app/actions/certificate-actions';

export const metadata = { title: 'Meus certificados' };
export const dynamic = 'force-dynamic';

const STATUS_LABEL: Record<string, string> = {
  QUEUED: 'Na fila',
  GENERATING: 'Gerando',
  ISSUED: 'Emitido',
  REVOKED: 'Revogado',
  FAILED: 'Falhou',
  EXPIRED: 'Expirado',
};

/**
 * Certificados do participante (+ a revogação de quem administra).
 *
 * A tela mostra o código de validação e o link público de cada documento: é o que
 * permite a quem recebeu o certificado conferir que ele é verdadeiro antes de
 * apresentá-lo — e é a única forma de descobrir uma revogação.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  A EMISSÃO EM LOTE NÃO MORA MAIS AQUI (FASE 85)
 * ─────────────────────────────────────────────────────────────────────────────
 *  O painel de lote emite para o EVENTO inteiro, mas esta tela responde outra
 *  pergunta ("os MEUS documentos") e era o endereço do cartão de RESULTADO da raiz
 *  do evento. Ele passou para `/administracao/eventos/<id>/certificados`, junto do
 *  escopo que a Server Action sempre teve. Ficaram aqui: o pedido individual, a
 *  lista dos próprios certificados e a revogação para quem pode.
 */
export default async function CertificatesPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;

  const { tenantId, userId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.CERTIFICATE_READ_OWN,
  });

  const context = await getRequestContext();
  const canRevoke = can(context?.principal, PERMISSIONS.CERTIFICATE_REVOKE, { scope: 'TENANT' });

  const [mineResult, requestable, registeredEventIds] = await Promise.all([
    listCertificates({ tenantId, userId }),
    listRequestableCertificates({ tenantId, userId }),
    /**
     * F184 (P4): a pesquisa "Como foi o evento?" saía para os 30 eventos da casa —
     * inclusive para quem tinha 0 inscrições. Ela pergunta a quem ESTEVE lá: entra
     * só o evento com inscrição confirmada (ou com certificado, logo abaixo).
     */
    withTenant(tenantId, async (tx) =>
      (
        await tx.registration.findMany({
          where: { tenantId, userId, deletedAt: null, status: { in: ['CONFIRMED', 'ATTENDED'] } },
          distinct: ['eventId'],
          select: { eventId: true },
        })
      ).map((row) => row.eventId),
    ),
  ]);

  const certificates = mineResult.ok ? mineResult.certificates : [];

  const surveyEventIds = [...new Set([...certificates.map((c) => c.eventId), ...registeredEventIds])];
  const surveyGates = await getUserEventSurveyGates(tenantId, userId, surveyEventIds);
  const softPromptSurveys = Array.from(surveyGates.values()).filter(
    (s) =>
      evaluateCertificateSurveyGate({
        surveyStatus: s.surveyStatus,
        certificateGate: s.certificateGate,
        hasResponded: s.hasResponded,
      }) === 'SOFT_PROMPT',
  );

  /**
   * O formulário oferece só o que a emissão aceitaria (ADR-656): os eventos com algo
   * a emitir e, neles, os tipos possíveis. Com um evento só — o caso comum — a lista
   * de tipos é exatamente a dele; com vários, é a união, e a recusa do servidor
   * continua explicando o motivo se a combinação não servir.
   */
  const requestableEvents = [
    ...new Map(requestable.map((item) => [item.eventId, { id: item.eventId, title: item.eventTitle }])).values(),
  ];
  const kindOptions = [...new Set(requestable.map((item) => item.kind))].map((kind) => ({
    value: kind,
    label: CERTIFICATE_KIND_LABELS[kind],
  }));
  const hasReady = certificates.some((certificate) => certificate.hasFile && !certificate.revokedAt);

  return (
    <main className="max-w-5xl space-y-8">
      <PageHeader
        title="Meus certificados"
        eyebrow={TENANT_NAV_GROUPS.participacao}
        icon={<Award className="size-6 text-primary" aria-hidden />}
        description={
          <>
            Cada certificado tem um código público de validação: qualquer pessoa pode conferir a
            autenticidade em <span className="code-data">/validar/&lt;código&gt;</span> ou lendo o QR
            Code impresso no documento.
          </>
        }
      />

      {softPromptSurveys.length > 0 ? (
        <section className="space-y-2.5" aria-label="Pesquisas de satisfação abertas">
          {softPromptSurveys.map((survey) => (
            <div
              key={survey.eventId}
              data-testid={`certificate-survey-prompt-${survey.eventSlug}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/30 bg-primary-soft/30 p-4"
            >
              <div className="flex items-start gap-3">
                <MessageSquareHeart className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-foreground">
                    Como foi o evento {survey.eventTitle}?
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Conte em menos de 1 minuto o que achou da experiência
                    {survey.xpReward > 0 ? ` e ganhe +${survey.xpReward} XP` : ''}. Seu feedback é
                    opcional e não bloqueia o certificado.
                  </p>
                </div>
              </div>
              <Link
                href={tenantPath(tenantSlug, `/eventos/${survey.eventSlug}/pesquisa`)}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground transition hover:opacity-90"
              >
                <MessageSquareHeart className="size-3.5" aria-hidden />
                Responder pesquisa
              </Link>
            </div>
          ))}
        </section>
      ) : null}


      <section className="space-y-3" aria-labelledby="lista">
        <h2 id="lista" className="text-lg font-semibold tracking-tight">
          Documentos
        </h2>

        {certificates.length === 0 ? (
          <EmptyState
            data-testid="certificates-empty"
            icon={Award}
            title="Nenhum certificado emitido ainda"
            description="Você ainda não tem certificados. Faça o credenciamento no evento (a presença precisa atingir 75 % da carga da atividade) e emita no formulário abaixo."
            action={
              requestableEvents.length === 0 ? undefined : (
              <a
                href="#emitir"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
              >
                Emitir um certificado abaixo
              </a>
              )
            }
          />
        ) : (
          <ul className="space-y-3" data-testid="certificate-list">
            {certificates.map((certificate) => (
              <li
                key={certificate.id}
                className="space-y-3 rounded-lg border border-border bg-card p-4"
                data-testid={`certificate-${certificate.validationCode}`}
                data-status={certificate.status}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-medium">{certificate.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {certificate.eventTitle}
                      {certificate.workloadMinutes > 0
                        ? ` · ${certificate.workloadLabel} de carga horária`
                        : ''}
                    </p>
                    <p className="flex items-center gap-2 code-data text-muted-foreground">
                      <QrCode className="size-3" aria-hidden />
                      {certificate.validationCode}
                    </p>
                  </div>

                  <span
                    className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
                      certificate.revokedAt
                        ? 'border-destructive/50 text-destructive'
                        : certificate.status === 'ISSUED'
                          ? 'border-success/40 text-success-strong'
                          : 'border-border text-muted-foreground'
                    }`}
                  >
                    {certificate.revokedAt ? 'Revogado' : (STATUS_LABEL[certificate.status] ?? certificate.status)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {(() => {
                    const surveyInfo = surveyGates.get(certificate.eventId);
                    const gateDecision = surveyInfo
                      ? evaluateCertificateSurveyGate({
                          surveyStatus: surveyInfo.surveyStatus,
                          certificateGate: surveyInfo.certificateGate,
                          hasResponded: surveyInfo.hasResponded,
                        })
                      : 'ALLOW';

                    if (certificate.hasFile && gateDecision === 'LOCKED_UNTIL_SURVEY' && surveyInfo) {
                      return (
                        <Link
                          href={tenantPath(tenantSlug, `/eventos/${surveyInfo.eventSlug}/pesquisa`)}
                          data-testid={`survey-lock-${certificate.validationCode}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-warning/40 bg-warning-soft px-3 py-1.5 font-medium text-warning-strong transition hover:opacity-90"
                        >
                          <Lock className="size-3.5" aria-hidden />
                          Responder pesquisa para liberar PDF
                        </Link>
                      );
                    }

                    if (certificate.hasFile) {
                      return (
                        <a
                          href={`/api/certificados/${certificate.validationCode}/arquivo`}
                          data-testid={`download-${certificate.validationCode}`}
                          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground transition hover:opacity-90"
                        >
                          <Download className="size-3.5" aria-hidden />
                          Baixar PDF
                        </a>
                      );
                    }

                    return (
                      <span
                        className="text-muted-foreground"
                        data-testid={`pending-${certificate.validationCode}`}
                      >
                        Arquivo em processamento…
                      </span>
                    );
                  })()}

                  <Link
                    href={`/validar/${certificate.validationCode}`}
                    target="_blank"
                    className="inline-flex items-center gap-1.5 underline underline-offset-4"
                  >
                    <ExternalLink className="size-3.5" aria-hidden />
                    Página pública de validação
                  </Link>

                  {certificate.contentHash ? (
                    <span className="flex items-center gap-1.5 code-data text-muted-foreground">
                      <ShieldCheck className="size-3" aria-hidden />
                      {certificate.contentHash.slice(0, 16)}…
                    </span>
                  ) : null}
                </div>

                {canRevoke ? (
                  <RevokeCertificateForm
                    tenantSlug={tenantSlug}
                    certificateId={certificate.id}
                    action={revokeCertificateAction}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/**
        * ── O FORMULÁRIO É A EXCEÇÃO (F184 · P3) ─────────────────────────────────────
        *  O participante espera ENCONTRAR o certificado, não emiti-lo. Com documento
        *  pronto, o pedido fica recolhido abaixo da lista; sem nenhum, ele vem aberto
        *  — é o único caminho que a pessoa tem.
        */}
      <details
        className="group rounded-lg border border-border bg-card p-4"
        open={!hasReady}
        data-testid="certificate-request"
      >
        <summary className="cursor-pointer text-sm font-semibold" id="emitir">
          {hasReady ? 'Falta algum? Emitir outro certificado' : 'Emitir um certificado'}
        </summary>
        <div className="mt-3">
          <RequestCertificateForm
            tenantSlug={tenantSlug}
            events={requestableEvents}
            kinds={kindOptions}
            action={requestMyCertificateAction}
            emptyMessage="Nada a emitir agora. O certificado fica disponível quando a presença atinge a carga exigida pelo evento (75 % da atividade, por padrão) ou quando o evento termina."
          />
        </div>
      </details>

      <nav className="text-sm">
        <Link
          href={tenantPath(tenantSlug, '/conquistas')}
          className="font-medium underline underline-offset-4"
        >
          ← Ver minhas conquistas
        </Link>
      </nav>
    </main>
  );
}
