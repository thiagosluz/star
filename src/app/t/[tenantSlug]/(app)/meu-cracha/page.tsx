import Link from 'next/link';
import QRCode from 'qrcode';
import { CalendarDays, IdCard, QrCode } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { getRequestContext } from '@/lib/auth/session';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { withTenant } from '@/lib/db/tenant-client';
import { getOwnCredential } from '@/lib/events/credential-service';
import { resolveEventQuerySelection } from '@/domain/validation/query-filter-rules';
import { Alert, GetSearchForm, PageHeader } from '@/components/ui';
import { formatZonedDateTime } from '@/domain/events/scheduling-rules';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { OwnBadge } from '@/components/credentials/own-badge';
import { generateOwnCredentialAction } from '@/app/actions/credential-actions';

export const metadata = { title: 'Meu crachá' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  MEU CRACHÁ (FASE 31)
 *  `/t/<slug>/meu-cracha?evento=<eventId>`
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE O PARTICIPANTE TEM ESTA TELA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O crachá de papel resolve quem chegou cedo e passou pela secretaria. Quem se
 *  inscreveu na véspera, ou perdeu a etiqueta, ou entrou por outra porta, não tem
 *  crachá nenhum — e é justamente quem trava a fila do balcão.
 *
 *  Aqui a própria pessoa abre o PRÓPRIO crachá e mostra o QR na tela do celular. Três
 *  decisões sustentam isso:
 *
 *    1. o código nasce na primeira ABERTURA (idempotente: um por pessoa por evento),
 *       então a organização não precisa emitir antes para a pessoa ter o dela;
 *    2. a autorização é a POSSE: só a pessoa vê o próprio crachá, e o serviço confere
 *       que ela tem inscrição no evento — não é uma tela de balcão;
 *    3. o código aparece por EXTENSO embaixo do QR: leitor que não enxerga tela (ou
 *       câmera embaçada) ainda consegue digitar.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function OwnBadgePage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ evento?: string }>;
}) {
  const { tenantSlug } = await params;
  const { evento } = await searchParams;

  const { tenantId, tenantName, userId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.REGISTRATION_READ_OWN,
  });

  const context = await getRequestContext();
  const personId = context?.user?.id ?? userId;

  /**
   * Os eventos que a PESSOA tem: onde ela se inscreveu (evento ou atividade) ou onde
   * já existe crachá. É a lista da própria participação, e não o catálogo da
   * instituição — ninguém abre "meu crachá" de um evento em que não está.
   */
  const events = await withTenant(tenantId, (tx) =>
    tx.event.findMany({
      where: {
        tenantId,
        deletedAt: null,
        OR: [
          { registrations: { some: { userId: personId, deletedAt: null, status: { not: 'CANCELED' } } } },
          { eventCredentials: { some: { userId: personId } } },
        ],
      },
      orderBy: { startsAt: 'desc' },
      take: 30,
      select: { id: true, title: true, slug: true, startsAt: true, timezone: true },
    }),
  );

  const eventSelection = resolveEventQuerySelection({
    value: evento,
    events,
    fallback: 'first',
  });
  const { selectedEventId } = eventSelection;

  const badge = selectedEventId
    ? await getOwnCredential({ tenantId, userId: personId, eventId: selectedEventId })
    : null;

  return (
    <main className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title="Meu crachá"
        eyebrow={TENANT_NAV_GROUPS.participacao}
        icon={<IdCard className="size-6 text-primary" aria-hidden />}
        description="Mostre este QR Code no balcão para registrar a sua presença. Ele é o mesmo crachá em todas as atividades do evento — quem escolhe a atividade é o monitor, na leitura."
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Minhas inscrições', href: tenantPath(tenantSlug, '/minhas-inscricoes') },
          { label: 'Meu crachá' },
        ]}
      />

      {eventSelection.discardedNotice ? (
        <Alert tone="warning" data-testid="own-badge-event-notice">
          {eventSelection.discardedNotice}
        </Alert>
      ) : null}

      {events.length === 0 ? (
        <div
          className="space-y-4 rounded-xl border border-border bg-card p-6 shadow-sm"
          data-testid="own-badge-empty"
        >
          <p className="text-sm text-muted-foreground">
            Você não tem inscrição em nenhum evento desta instituição. Inscreva-se no evento ou em uma
            atividade para receber o seu crachá.
          </p>
          <Link
            href={tenantPath(tenantSlug, '/eventos')}
            data-testid="own-badge-empty-cta"
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90"
          >
            <CalendarDays className="size-4" aria-hidden />
            Ver eventos disponíveis
          </Link>
        </div>
      ) : (
        <>
          <GetSearchForm className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="min-w-0 flex-1 space-y-1 text-xs font-medium">
              Evento
              <select
                name="evento"
                defaultValue={selectedEventId ?? ''}
                aria-label="Evento"
                data-testid="own-badge-event"
                className="block min-h-11 w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal"
              >
                {events.map((event) => (
                  <option key={event.id} value={event.id}>
                    {event.title} · {formatZonedDateTime(event.startsAt, event.timezone)}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="submit"
              className="min-h-11 w-full rounded-md border border-border bg-card px-4 py-2 text-sm font-medium transition hover:bg-muted sm:w-auto"
            >
              Ver
            </button>
          </GetSearchForm>

          {badge && !badge.ok ? (
            <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft p-4 text-sm text-warning-strong">
              <QrCode className="mt-0.5 size-4 shrink-0" aria-hidden />
              {badge.message}
            </p>
          ) : null}

          {badge?.ok === true ? (
            <OwnBadge
              tenantSlug={tenantSlug}
              eventId={badge.eventId}
              eventTitle={badge.eventTitle}
              tenantName={tenantName}
              eventSlug={badge.eventSlug}
              startsAtLabel={badge.startsAt.toLocaleString('pt-BR', {
                timeZone:
                  events.find((item) => item.id === badge.eventId)?.timezone || 'America/Sao_Paulo',
                dateStyle: 'long',
                timeStyle: 'short',
              })}
              code={badge.code}
              qrSvg={await QRCode.toString(badge.qrPayload, {
                type: 'svg',
                margin: 1,
                width: 220,
              })}
              state={badge.state}
              registered={badge.registrations.length > 0}
              activities={badge.registrations.map((row) => row.activityTitle ?? 'Inscrição no evento')}
              attendedActivities={badge.attendedActivities}
              minutesAttended={badge.minutesAttended}
              /*
                A identidade visual chega PRONTA do servidor: o rótulo vem do
                catálogo do domínio (a mesma régua do PDF, das etiquetas e do ZPL) e
                o TOM é do primitivo `Badge` — o componente não escolhe cor, que é o
                que a trava do design system exige (FASE 51 · E42).
              */
              categoryLabel={badge.category.label}
              categoryTone={badge.category.tone}
              eventTone={badge.theme.primaryColor ? 'event' : null}
              badgeBack={badge.badgeBack}
              generateAction={generateOwnCredentialAction}
            />
          ) : null}
        </>
      )}
    </main>
  );
}
