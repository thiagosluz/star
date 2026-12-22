import { FileBadge } from 'lucide-react';

import { createCertificateTemplateFromPresetAction } from '@/app/actions/certificate-actions';
import { CertificateTemplateCreateStep } from '@/components/admin/certificate-template-create-step';
import {
  CERTIFICATE_TEMPLATE_KIND_OPTIONS,
  buildPresetOptionsForCreateStep,
} from '@/components/admin/certificate-templates-screen';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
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
        title="Novo modelo padrão de certificado"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<FileBadge className="size-6 text-brand" aria-hidden />}
        description="Etapa 1 de 2: defina a identidade e o formato do modelo padrão da instituição para abrir o estúdio visual já com arte de fundo liberada."
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Certificados', href: tenantPath(tenantSlug, '/administracao/certificados') },
          { label: 'Modelos padrão da instituição', href: modelsHref },
          { label: 'Novo modelo' },
        ]}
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
