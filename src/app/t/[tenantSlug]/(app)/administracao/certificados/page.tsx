import Link from 'next/link';
import { Download, FileBadge, Palette, RefreshCw, ShieldAlert } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { CERTIFICATE_KIND_LABELS, type CertificateKind } from '@/domain/certificates/certificate-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { pluralPt } from '@/domain/shared/text-rules';
import { listCertificatesPaginatedForAdmin } from '@/lib/admin/gamification-admin-service';
import {
  buildCertificateAdminHref,
  parseCertificateAdminPage,
} from '@/domain/certificates/certificate-admin-filter-rules';
import { listAdminEvents } from '@/lib/admin/catalog-service';
import { AdminForm, Field } from '@/components/admin/admin-form';
import { Alert, GetSearchForm, PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { resolveUuidQueryFilter } from '@/domain/validation/query-filter-rules';
import { retryCertificateAction, revokeCertificateAdminAction } from '@/app/actions/admin-actions';

export const metadata = { title: 'Certificados' };
export const dynamic = 'force-dynamic';

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'Todos' },
  { value: 'QUEUED', label: 'Na fila' },
  { value: 'GENERATING', label: 'Gerando' },
  { value: 'ISSUED', label: 'Emitidos' },
  { value: 'FAILED', label: 'Falharam' },
];

/**
 * Certificados — visão da equipe.
 *
 * A coluna de FALHA é o motivo de a tela existir: um certificado preso em "na
 * fila" sem explicação é descoberto por reclamação do participante. Aqui o
 * operador vê `failureReason`, o número de tentativas e reprocessa com um clique.
 */
export default async function AdminCertificatesPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ situacao?: string; evento?: string; q?: string; pagina?: string }>;
}) {
  const { tenantSlug } = await params;
  const { situacao, evento, q, pagina } = await searchParams;
  const requestedPage = parseCertificateAdminPage(pagina);

  /**
   * ─── O `?evento=` É FILTRO, NÃO ENDEREÇO (FASE 76 · fatia 2) ────────────────
   * Antes, um id malformado ia direto ao Prisma e a tela respondia 500. A regra da
   * casa é outra: o filtro é DESCARTADO e a tela ANUNCIA — nunca 404 (a lista existe)
   * e nunca 500 (o texto da URL não é culpa do banco). A frase vem do domínio.
   */
  const eventFilter = resolveUuidQueryFilter({ value: evento, label: 'evento' });
  const selectedEventId = eventFilter?.kind === 'applied' ? eventFilter.value : undefined;

  const { tenantId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.CERTIFICATE_ISSUE,
  });

  const [certPage, events] = await Promise.all([
    listCertificatesPaginatedForAdmin(tenantId, {
      status: situacao,
      eventId: selectedEventId,
      query: q,
      page: requestedPage,
    }),
    listAdminEvents(tenantId),
  ]);

  const certificates = certPage.items;
  const basePath = tenantPath(tenantSlug, '/administracao/certificados');

  const eventOptions = [
    { value: '', label: 'Todos os eventos' },
    ...events.map((event) => ({ value: event.id, label: event.title })),
  ];

  return (
    <main className="page-tabela space-y-8">
      <PageHeader
        title="Certificados"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<FileBadge className="size-6 text-primary" aria-hidden />}
        description={
          <>
            {pluralPt(certPage.total, 'documento listado', 'documentos listados')}
            {certPage.failedTotal > 0 ? ` · ${certPage.failedTotal} com falha de geração` : ''}
            {certPage.totalPages > 1
              ? ` · exibindo ${certPage.startItem}–${certPage.endItem} (página ${certPage.page} de ${certPage.totalPages})`
              : ''}
          </>
        }
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Certificados' },
        ]}
        actions={
          <>
            {/*
              ─── O LOTE EM ZIP (FASE 36) ────────────────────────────────────────────
              O download é por EVENTO — é assim que a instituição entrega os documentos
              ("os certificados do congresso"), e é a única granularidade em que o lote
              faz sentido: um ZIP com a instituição inteira misturaria eventos e não
              caberia em memória nenhuma.

              Com um evento escolhido no filtro, o botão aparece e leva ao lote daquele
              evento. Sem ele, a tela diz o que fazer — em vez de oferecer um botão que
              baixaria tudo.
            */}
            {/*
              ─── O EDITOR VISUAL (FASE 40) ──────────────────────────────────────────
              A tela de modelos é a outra metade deste módulo: aqui se EMITE e se
              acompanha, lá se DESENHA. Sem este link, o editor só existia por
              endereço digitado — e funcionalidade entregue que ninguém alcança não
              existe para quem opera.
            */}
            <Link
              href={tenantPath(tenantSlug, '/administracao/certificados/modelos')}
              data-testid="certificate-templates-link"
              className="inline-flex items-center gap-2 rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
            >
              <Palette className="size-4" aria-hidden />
              Modelos padrão da instituição
            </Link>

            {selectedEventId ? (
              <a
                href={`/api/t/${tenantSlug}/certificados/zip?evento=${selectedEventId}`}
                data-testid="download-certificate-zip"
                className="inline-flex items-center gap-2 rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
              >
                <Download className="size-4" aria-hidden />
                Baixar todos em ZIP
              </a>
            ) : (
              <p className="text-xs text-muted-foreground" data-testid="zip-hint">
                Escolha um evento no filtro para baixar o lote em ZIP.
              </p>
            )}
          </>
        }
      />

      {eventFilter?.kind === 'discarded' ? (
        <Alert tone="warning" data-testid="certificate-filter-notice">
          {eventFilter.notice}
        </Alert>
      ) : null}

      <GetSearchForm className="flex flex-wrap items-end gap-3" data-testid="certificate-filters">
        <label className="space-y-1 text-xs font-medium">
          Situação
          <select
            name="situacao"
            defaultValue={situacao ?? 'ALL'}
            aria-label="Situação"
            className="block min-w-40 rounded-md border border-border bg-background px-3 py-2 text-sm"
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        {/* O <select> mede a opção mais comprida: um título de evento longo empurrava a
            tela do celular para o lado (F188 · larguras). Mesmo padrão do filtro de
            crachás: no celular a caixa ocupa a linha e corta o nome dentro dela. */}
        <label className="w-full max-w-full space-y-1 text-xs font-medium sm:w-auto">
          Evento
          <select
            name="evento"
            defaultValue={selectedEventId ?? ''}
            aria-label="Evento"
            className="block w-full max-w-full rounded-md border border-border bg-background px-3 py-2 text-sm sm:w-auto sm:min-w-56"
          >
            {eventOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs font-medium">
          Buscar
          <input
            type="search"
            name="q"
            defaultValue={q ?? ''}
            placeholder="nome ou código"
            aria-label="Buscar certificado"
            className="block min-w-56 rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
        </label>

        <button type="submit" className="rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted">
          Filtrar
        </button>
      </GetSearchForm>

      {certificates.length === 0 ? (
        <p className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground" data-testid="certificates-admin-empty">
          Nenhum certificado encontrado com esse filtro.
        </p>
      ) : (
        <ul className="space-y-3" data-testid="admin-certificate-list">
          {certificates.map((certificate) => (
            <li key={certificate.id} className="space-y-3 rounded-lg border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5 text-sm">
                  <p className="font-medium">{certificate.recipientName}</p>
                  <p className="text-xs text-muted-foreground">
                    {certificate.eventTitle} · {CERTIFICATE_KIND_LABELS[certificate.kind as CertificateKind]} ·{' '}
                    {certificate.workloadMinutes > 0 ? `${certificate.workloadMinutes} min` : 'sem carga horária'}
                  </p>
                  <p className="code-data text-muted-foreground">
                    {certificate.validationCode} ·{' '}
                    {pluralPt(certificate.validationCount, 'validação', 'validações')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
                      certificate.revokedAt
                        ? 'border-destructive/50 text-destructive'
                        : certificate.hasFile
                          ? 'border-success/40 text-success-strong'
                          : 'border-warning/50 text-warning-strong'
                    }`}
                    data-testid={`status-${certificate.validationCode}`}
                  >
                    {certificate.revokedAt ? 'revogado' : certificate.hasFile ? 'emitido' : certificate.status.toLowerCase()}
                  </span>

                  {certificate.hasFile ? (
                    <a
                      href={`/api/certificados/${certificate.validationCode}/arquivo`}
                      className="rounded-md border border-border px-2 py-1 text-xs hover:bg-muted"
                    >
                      Baixar
                    </a>
                  ) : (
                    <AdminForm
                      action={retryCertificateAction}
                      submitLabel="Reprocessar"
                      submitVariant="outline"
                      testId={`retry-${certificate.validationCode}`}
                      compact
                    >
                      <input type="hidden" name="tenantSlug" value={tenantSlug} />
                      <input type="hidden" name="certificateId" value={certificate.id} />
                      <span className="sr-only">
                        <RefreshCw aria-hidden />
                      </span>
                    </AdminForm>
                  )}
                </div>
              </div>

              {certificate.failureReason ? (
                <p className="flex items-start gap-1.5 rounded border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
                  <ShieldAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
                  Falha após {pluralPt(certificate.attempts, 'tentativa', 'tentativas')}:{' '}
                  {certificate.failureReason}
                </p>
              ) : null}

              {!certificate.revokedAt ? (
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted-foreground">Revogar certificado</summary>

                  <div className="pt-2">
                    <AdminForm
                      action={revokeCertificateAdminAction}
                      submitLabel="Confirmar revogação"
                      submitVariant="destructive"
                      testId={`revoke-${certificate.validationCode}`}
                      compact
                    >
                      <input type="hidden" name="tenantSlug" value={tenantSlug} />
                      <input type="hidden" name="certificateId" value={certificate.id} />
                      <Field
                        label="Motivo"
                        name="reason"
                        required
                        placeholder="Presença não comprovada em auditoria"
                        hint="A página pública passa a exibir o documento como inválido"
                      />
                    </AdminForm>
                  </div>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {certPage.totalPages > 1 ? (
        <nav
          aria-label="Paginação de certificados"
          data-testid="certificates-pagination"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm"
        >
          <p className="text-xs text-muted-foreground">
            Página {certPage.page} de {certPage.totalPages} ({certPage.startItem}–{certPage.endItem} de{' '}
            {certPage.total})
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {certPage.hasPrev ? (
              <Link
                href={buildCertificateAdminHref(basePath, {
                  situacao,
                  evento: selectedEventId,
                  q,
                  pagina: certPage.page - 1,
                })}
                data-testid="certificates-page-prev"
                className="rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
              >
                Anterior
              </Link>
            ) : (
              <span className="rounded-md border border-border/50 px-3 py-1.5 text-xs text-muted-foreground">
                Anterior
              </span>
            )}
            {certPage.hasNext ? (
              <Link
                href={buildCertificateAdminHref(basePath, {
                  situacao,
                  evento: selectedEventId,
                  q,
                  pagina: certPage.page + 1,
                })}
                data-testid="certificates-page-next"
                className="rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
              >
                Próxima
              </Link>
            ) : (
              <span className="rounded-md border border-border/50 px-3 py-1.5 text-xs text-muted-foreground">
                Próxima
              </span>
            )}
          </div>
        </nav>
      ) : null}
    </main>
  );
}
