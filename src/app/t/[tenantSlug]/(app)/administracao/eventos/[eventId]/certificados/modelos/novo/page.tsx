import { notFound } from 'next/navigation';

import { createCertificateTemplateFromPresetAction } from '@/app/actions/certificate-actions';
import { CertificateTemplateCreateStep } from '@/components/admin/certificate-template-create-step';
import {
  CERTIFICATE_TEMPLATE_KIND_OPTIONS,
  buildPresetOptionsForCreateStep,
} from '@/components/admin/certificate-templates-screen';
import { eventAreaCrumb, eventScreen, eventTrail } from '@/components/shell/screens';
import { PageHeader } from '@/components/ui';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';

export const metadata = { title: 'Novo modelo de certificado' };
export const dynamic = 'force-dynamic';

export default async function NewEventCertificateTemplatePage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
  searchParams: Promise<{ preset?: string }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const { tenantSlug } = resolvedParams;
  const query = await searchParams;

  const { tenantId } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.EVENT_MANAGE,
  });

  const event = await getAdminEvent(tenantId, eventId);
  if (!event) notFound();

  const presets = buildPresetOptionsForCreateStep();
  const selectedPreset = presets.find((item) => item.id === query.preset) ?? presets[0]!;
  const modelsHref = tenantPath(tenantSlug, `/administracao/eventos/${eventId}/certificados/modelos`);

  return (
    <main className="page-tabela space-y-8">
      <PageHeader
        {...eventScreen('certificados', event.title)}
        title="Novo modelo de certificado"
        description="Etapa 1 de 2: dê um nome e escolha o formato. Em seguida, o estúdio visual abre para a arte de fundo."
        breadcrumbs={eventTrail(tenantSlug, { id: eventId, title: event.title }, eventAreaCrumb(tenantSlug, eventId, 'certificados'), { label: 'Modelos do evento', href: modelsHref }, { label: 'Novo modelo' })}
      />

      <CertificateTemplateCreateStep
        tenantSlug={tenantSlug}
        eventId={event.id}
        eventTitle={event.title}
        basePath={modelsHref}
        selectedPreset={selectedPreset}
        presets={presets}
        kinds={CERTIFICATE_TEMPLATE_KIND_OPTIONS}
        action={createCertificateTemplateFromPresetAction}
      />
    </main>
  );
}
