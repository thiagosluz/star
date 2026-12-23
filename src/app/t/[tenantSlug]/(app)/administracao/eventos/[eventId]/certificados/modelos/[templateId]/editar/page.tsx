import { notFound } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';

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
import { eventAreaCrumb, eventScreen, eventTrail } from '@/components/shell/screens';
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

  const modelsHref = tenantPath(tenantSlug, `/administracao/eventos/${eventId}/certificados/modelos`);

  return (
    <main className="page-bancada space-y-6">
      <PageHeader
        {...eventScreen('certificados', event.title)}
        title={`Editando: ${loaded.name}`}
        description="Envie a arte de fundo, posicione os blocos no palco e confira a prévia do documento."
        breadcrumbs={eventTrail(tenantSlug, { id: eventId, title: event.title }, eventAreaCrumb(tenantSlug, eventId, 'certificados'), { label: 'Modelos do evento', href: modelsHref }, { label: loaded.name })}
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
