import { notFound, redirect } from 'next/navigation';

import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { can } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import { PageHeader } from '@/components/ui';
import { eventAreaCrumb, eventScreen, eventTrail } from '@/components/shell/screens';
import {
  CertificateTemplatesScreen,
  loadCertificateTemplatesScreen,
} from '@/components/admin/certificate-templates-screen';

export const metadata = { title: 'Modelos de certificado do evento' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  OS MODELOS DE CERTIFICADO SÃO DO EVENTO (FASE 86 · fatia 4)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ESTA ROTA EXISTE
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O dado sempre soube ser por evento: `CertificateTemplate.eventId` é nulável, a
 *  precedência (EVENTO+TIPO → EVENTO → INSTITUIÇÃO+TIPO → INSTITUIÇÃO → padrão) é
 *  domínio testado e os índices únicos parciais garantem UM modelo por combinação.
 *  O que faltava era ENDEREÇO: a única tela de modelos era a da instituição, e o
 *  organizador criava ali um modelo "do evento" escolhendo no `<select>` — sem que
 *  nada conferisse que o evento era desta instituição, e sem uma tela que dissesse
 *  qual desenho o evento realmente usa.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A ORDEM DA GUARDA É CONTRATO (F70/F76/F72)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  1. `requireUuidParam` ANTES de tudo: um id malformado é 404, não `P2023` → 500;
 *  2. `EVENT_MANAGE` é a PRIMEIRA e ÚNICA `requireEventPage` — desenhar o
 *     documento é ato de configuração, e quem só emite (`CERTIFICATE_ISSUE`) não
 *     muda a cara do certificado;
 *  3. o pertencimento do evento vem da CONSULTA (`getAdminEvent` com `tenantId` no
 *     `where` e `deletedAt`), e evento de outra instituição é o mesmo 404.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function EventCertificateTemplatesPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
  searchParams: Promise<{ modelo?: string; novo?: string; salvo?: string }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const { tenantSlug } = resolvedParams;
  const query = await searchParams;

  const { tenantId, principal } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.EVENT_MANAGE,
  });

  /**
   * O pertencimento é conferido pela própria consulta (`tenantId` no `where`) e a
   * exclusão lógica também: evento de outra instituição e evento apagado são, para
   * quem está aqui, o mesmo 404.
   */
  const event = await getAdminEvent(tenantId, eventId);
  if (!event) notFound();

  const data = await loadCertificateTemplatesScreen({
    tenantId,
    tenantSlug,
    event: { id: event.id, title: event.title },
    query,
  });

  if (data.legacyRedirect) {
    redirect(data.legacyRedirect);
  }

  /**
   * A emissão é a tela irmã — o link de volta é a MATERIALIZAÇÃO do caminho
   * "editei o modelo e quero emitir". A trilha declara o mesmo destino, e a volta
   * do `PageHeader` é derivada do penúltimo item (F78).
   */

  return (
    <main className="page-tabela space-y-8">
      <PageHeader
        {...eventScreen('certificados', event.title)}
        title="Modelos de certificado"
        description="O desenho que vale primeiro neste evento. Documento já emitido não muda."
        breadcrumbs={eventTrail(tenantSlug, { id: eventId, title: event.title }, eventAreaCrumb(tenantSlug, eventId, 'certificados'), { label: 'Modelos do evento' })}
      />

      <CertificateTemplatesScreen
        data={data}
        canManageInstitution={can(principal, PERMISSIONS.EVENT_MANAGE, { scope: 'TENANT' })}
      />
    </main>
  );
}
