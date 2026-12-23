
import { createCertificateTemplateFromPresetAction } from '@/app/actions/certificate-actions';
import { CertificateTemplateCreateStep } from '@/components/admin/certificate-template-create-step';
import {
  CERTIFICATE_TEMPLATE_KIND_OPTIONS,
  buildPresetOptionsForCreateStep,
} from '@/components/admin/certificate-templates-screen';
import { tenantScreen, tenantTrail } from '@/components/shell/screens';
import { PageHeader } from '@/components/ui';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { requirePagePermission } from '@/lib/auth/guard-page';

export const metadata = { title: 'Novo modelo padrão de certificado' };
export const dynamic = 'force-dynamic';

export default async function NewInstitutionalCertificateTemplatePage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ preset?: string }>;
}) {
  const { tenantSlug } = await params;
  const query = await searchParams;

  await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.EVENT_MANAGE,
  });

  const presets = buildPresetOptionsForCreateStep();
  const selectedPreset = presets.find((item) => item.id === query.preset) ?? presets[0]!;
  const modelsHref = tenantPath(tenantSlug, '/administracao/certificados/modelos');

  return (
    <main className="page-tabela space-y-8">
      <PageHeader
        {...tenantScreen('modelosCertificado')}
        title="Novo modelo padrão de certificado"
        description="Etapa 1 de 2: dê um nome e escolha o formato. Em seguida, o estúdio visual abre para a arte de fundo."
        breadcrumbs={tenantTrail(tenantSlug, ['administracao', 'emissoes', 'modelosCertificado'], { label: 'Novo modelo' })}
      />

      <CertificateTemplateCreateStep
        tenantSlug={tenantSlug}
        eventId=""
        eventTitle={null}
        basePath={modelsHref}
        selectedPreset={selectedPreset}
        presets={presets}
        kinds={CERTIFICATE_TEMPLATE_KIND_OPTIONS}
        action={createCertificateTemplateFromPresetAction}
      />
    </main>
  );
}
