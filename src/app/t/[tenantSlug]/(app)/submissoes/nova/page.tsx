import { redirect } from 'next/navigation';

import { getRequestContext } from '@/lib/auth/session';
import { withTenant } from '@/lib/db/tenant-client';
import { findLegacySubmissionEvents } from '@/lib/review/submission-targets';
import { tenantPath } from '@/domain/tenancy/resolution';
import { createSubmissionAction } from '@/app/actions/review-actions';
import { CreateSubmissionForm } from '@/components/review/create-submission-form';
import { PageHeader } from '@/components/ui';
import { tenantScreen, tenantTrail } from '@/components/shell/screens';

export const metadata = { title: 'Nova submissão' };
export const dynamic = 'force-dynamic';

/**
 * Página de criação de submissão.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  QUEM APARECE AQUI (FASE 68)
 * ─────────────────────────────────────────────────────────────────────────────
 *  Os eventos com chamada publicada E ABERTA ficam de fora: a proposta deles entra
 *  pelo formulário da chamada (`/eventos/<slug>/chamada/<callSlug>`), e o serviço
 *  recusa este atalho com `CFP_CLOSED`. O caminho antigo continua valendo para o
 *  evento que NÃO tem chamada — e continua SEM PRAZO, porque quem diz se a chamada
 *  está aberta é a `CallForProposals` (FASE 33), nunca mais a janela do evento.
 */
export default async function NewSubmissionPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;

  const context = await getRequestContext();
  if (!context) {
    redirect(
      `/login?redirectTo=${encodeURIComponent(tenantPath(tenantSlug, '/submissoes/nova'))}`,
    );
  }

  if (!context.activeTenant || context.activeTenant.tenantSlug !== tenantSlug) {
    redirect('/selecionar-instituicao');
  }

  const agora = new Date();
  const events = await withTenant(context.activeTenant.tenantId, (tx) =>
    findLegacySubmissionEvents(tx, agora),
  );

  const options = events
    .filter((event) => event.tracks.length > 0)
    .map((event) => ({
      id: event.id,
      title: event.title,
      tracks: event.tracks,
    }));

  return (
    <main className="page-formulario space-y-8">
      <PageHeader
        {...tenantScreen('submissoes')}
        title="Nova submissão"
        description="O rascunho é salvo na hora. Anexe o arquivo e envie quando estiver pronto."
        breadcrumbs={tenantTrail(tenantSlug, ['submissoes'], { label: 'Nova submissão' })}
      />

      <CreateSubmissionForm
        tenantSlug={tenantSlug}
        events={options}
        action={createSubmissionAction}
      />
    </main>
  );
}
