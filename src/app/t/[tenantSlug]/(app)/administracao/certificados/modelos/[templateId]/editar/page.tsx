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
import { tenantScreen, tenantTrail } from '@/components/shell/screens';
import { PageHeader } from '@/components/ui';
import { backgroundUploadNotice } from '@/domain/certificates/background-upload-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { requirePagePermission } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';

export const metadata = { title: 'Estúdio de certificado padrão' };
export const dynamic = 'force-dynamic';

export default async function EditInstitutionalCertificateTemplatePage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; templateId: string }>;
  searchParams: Promise<{ salvo?: string; arte?: string | string[] }>;
}) {
  const resolvedParams = await params;
  const templateId = requireUuidParam(resolvedParams, 'templateId');
  const { tenantSlug } = resolvedParams;
  const query = await searchParams;

  const { tenantId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.EVENT_MANAGE,
  });

  const loaded = await loadCertificateTemplateEditorModel({
    tenantId,
    tenantSlug,
    templateId,
    eventId: null,
  });
  if (!loaded) notFound();


  return (
    <main className="page-bancada space-y-6">
      <PageHeader
        {...tenantScreen('modelosCertificado')}
        title={`Editando: ${loaded.name}`}
        description="Envie a arte de fundo, posicione os blocos no palco e confira a prévia do documento."
        breadcrumbs={tenantTrail(tenantSlug, ['administracao', 'emissoes', 'modelosCertificado'], { label: loaded.name })}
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
        eventTitle={null}
        kinds={CERTIFICATE_TEMPLATE_KIND_OPTIONS}
        saveAction={saveCertificateTemplateAction}
        previewAction={previewCertificateTemplateAction}
        uploadNotice={backgroundUploadNotice(query.arte)}
        clearBackgroundAction={clearTemplateBackgroundAction}
      />
    </main>
  );
}
