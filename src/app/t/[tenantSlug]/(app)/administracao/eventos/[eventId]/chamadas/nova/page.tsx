import { notFound } from 'next/navigation';
import { Megaphone } from 'lucide-react';

import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import { saveCallAction } from '@/app/actions/call-actions';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { AdminForm } from '@/components/admin/admin-form';
import { CallCreateFields } from '@/components/admin/call-create-fields';
import { RubricEditor } from '@/components/admin/rubric-editor';

export const metadata = { title: 'Nova chamada de propostas' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  NOVA CHAMADA DE PROPOSTAS (FASE 93 · ADR-400)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE UMA PÁGINA DEDICADA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Criar uma chamada é um processo estruturado de 11 campos mais um editor
 *  aninhado de rubrica (critérios, pesos, notas máximas). Manter esse formulário
 *  dentro de um `<details>` retrátil no topo da listagem de chamadas gerava
 *  sobrecarga visual severa e empurrava a gestão para baixo.
 *
 *  A FASE 93 separou o cadastro em rota própria (/chamadas/nova), transformando
 *  /chamadas em um cockpit limpo e executivo.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function EventNewCallPage({
  params,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const { tenantSlug } = resolvedParams;

  const { tenantId } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.EVENT_MANAGE,
  });

  const event = await getAdminEvent(tenantId, eventId);
  if (!event) notFound();

  const trackOptions = [
    { value: '', label: 'Sem trilha (chamada não científica)' },
    ...event.tracks.map((track) => ({ value: track.id, label: track.name })),
  ];

  const blindOptions = [
    { value: '', label: 'Padrão do tipo (cego para artigo e pôster)' },
    { value: 'inherit', label: 'Herdar da trilha' },
    { value: 'on', label: 'Sim — os revisores não veem a autoria' },
    { value: 'off', label: 'Não — revisão aberta' },
  ];

  const blindHint =
    '“Padrão do tipo” grava o default do tipo na chamada (cego para artigo e pôster). ' +
    '“Herdar da trilha” deixa a chamada sem opinião: é o que faz uma trilha cega valer ' +
    'aqui — sem trilha, volta o padrão do tipo.';

  return (
    <main className="page-formulario space-y-8" data-testid="new-call-page">
      <PageHeader
        title="Nova chamada de propostas"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<Megaphone className="size-6 text-primary" aria-hidden />}
        description="Defina as regras, prazos, critérios e formato da proposta para convidar palestrantes, artigos ou oficinas."
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          { label: event.title, href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}`) },
          {
            label: 'Chamadas de propostas',
            href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}/chamadas`),
          },
          { label: 'Nova chamada' },
        ]}
      />

      <section
        className="rounded-xl border border-border bg-card p-6 shadow-sm space-y-6"
        data-testid="create-call-section"
      >
        <div className="border-b border-border pb-4">
          <h2 className="text-base font-semibold text-foreground">Configuração da chamada</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Preencha as informações básicas, janela de submissão e a rubrica de avaliação do comitê.
          </p>
        </div>

        <AdminForm
          action={saveCallAction}
          submitLabel="Criar chamada"
          testId="create-call"
          backHref={tenantPath(tenantSlug, `/administracao/eventos/${eventId}/chamadas`)}
          backLabel="Ver chamadas"
        >
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="eventSlug" value={event.slug} />
          <input type="hidden" name="eventTimezone" value={event.timezone} />

          <div className="space-y-4">
            <CallCreateFields
              eventTimezone={event.timezone}
              trackOptions={trackOptions}
              blindOptions={blindOptions}
              blindHint={blindHint}
            />
            <div className="pt-2 border-t border-border">
              <RubricEditor criteria={[]} scope="CALL" scopeLabel="Nova chamada" testId="call-rubric" />
            </div>
          </div>
        </AdminForm>
      </section>
    </main>
  );
}

