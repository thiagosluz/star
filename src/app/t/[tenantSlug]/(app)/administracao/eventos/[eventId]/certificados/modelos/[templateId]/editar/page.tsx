import { notFound } from 'next/navigation';
import { CheckCircle2, FileBadge } from 'lucide-react';

import {
  clearTemplateBackgroundAction,
  previewCertificateTemplateAction,
  saveCertificateTemplateAction,
} from '@/app/actions/certificate-actions';
import { CertificateTemplateEditor } from '@/components/admin/certificate-template-editor';
import {
  CERTIFICATE_TEMPLATE_KIND_OPTIONS,
  loadCertificateTemplateEditorModel,
} from '@/components/admin/certificate-templates-screen';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { PageHeader } from '@/components/ui';
import { backgroundUploadNotice } from '@/domain/certificates/background-upload-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';

export const metadata = { title: 'Estúdio de certificado' };
export const dynamic = 'force-dynamic';

export default async function EditEventCertificateTemplatePage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; eventId: string; templateId: string }>;
  searchParams: Promise<{ salvo?: string; arte?: string | string[] }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const templateId = requireUuidParam(resolvedParams, 'templateId');
  const { tenantSlug } = resolvedParams;
  const query = await searchParams;

  const { tenantId } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.EVENT_MANAGE,
  });

  const event = await getAdminEvent(tenantId, eventId);
  if (!event) notFound();

  const loaded = await loadCertificateTemplateEditorModel({
    tenantId,
    tenantSlug,
    templateId,
    eventId: event.id,
  });
  if (!loaded) notFound();

  const certificatesHref = tenantPath(tenantSlug, `/administracao/eventos/${eventId}/certificados`);
  const modelsHref = tenantPath(tenantSlug, `/administracao/eventos/${eventId}/certificados/modelos`);

  return (
    <main className="page-bancada space-y-6">
      <PageHeader
        title={`Editando: ${loaded.name}`}
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<FileBadge className="size-6 text-brand" aria-hidden />}
        description={`${event.title} · envie a arte de fundo, adicione ou arraste blocos no palco e confira a prévia fiel do documento.`}
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          { label: event.title, href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}`) },
          { label: 'Certificados', href: certificatesHref },
          { label: 'Modelos do evento', href: modelsHref },
          { label: loaded.name },
        ]}
      />

      {query.salvo === '1' ? (
        <p
          className="flex items-center gap-2 rounded-md border border-success bg-success-soft p-3 text-sm text-success-strong"
          data-testid="template-saved"
        >
          <CheckCircle2 className="size-4" aria-hidden /> Modelo criado. Agora você pode aplicar a arte de fundo e
          personalizar os blocos no palco.
        </p>
      ) : null}

      <CertificateTemplateEditor
        tenantSlug={tenantSlug}
        model={loaded.editorModel}
        eventTitle={event.title}
        kinds={CERTIFICATE_TEMPLATE_KIND_OPTIONS}
        saveAction={saveCertificateTemplateAction}
        previewAction={previewCertificateTemplateAction}
        uploadNotice={backgroundUploadNotice(query.arte)}
        clearBackgroundAction={clearTemplateBackgroundAction}
      />
    </main>
  );
}
