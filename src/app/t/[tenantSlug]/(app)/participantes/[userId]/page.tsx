import { Award, Layers, Mail, Sparkles, UserRound } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { can } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { formatDateTimePtBr, formatShortDatePtBr } from '@/domain/shared/date-format';
import { pluralPt } from '@/domain/shared/text-rules';
import { getRequestContext } from '@/lib/auth/session';
import { headers } from 'next/headers';
import { extractClientIp } from '@/lib/http/request-meta';
import { getParticipantProfile } from '@/lib/participants/participant-service';
import { ENGAGEMENT_LABELS, PARTICIPANT_ORIGIN_LABELS } from '@/domain/participants/participant-rules';
import { MessageComposer } from '@/components/participants/message-composer';
import { sendParticipantMessageAction } from '@/app/actions/participant-actions';
import { Breadcrumbs, PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

export const metadata = { title: 'Ficha do participante' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FICHA DO PARTICIPANTE (FASE 32)
 *  `/t/<slug>/participantes/<userId>`
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE ESTA TELA MOSTRA, E EM QUE ORDEM
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A pergunta de quem abre a ficha é "esta pessoa veio, e o que ela levou daqui?".
 *  Por isso a ordem é: QUEM É (identificação e vínculo) → O QUE VIVEU (números,
 *  eventos e frequência) → O QUE RECEBEU (certificados, cartas, XP) → O QUE NÓS
 *  FALAMOS (mensagens e e-mails).
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A LEITURA VAI PARA A TRILHA, E A TELA DIZ ISSO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  `getParticipantProfile` grava `AuditAction.READ` com o autor. A tela avisa em voz
 *  alta: quem consulta dado pessoal precisa saber que a consulta é um fato
 *  registrado — é o que separa "conferir" de "vasculhar".
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  AUSÊNCIA DE DADO NÃO É ZERO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Taxa de comparecimento e média de minutos vêm `null` quando não há denominador, e
 *  a tela mostra "—". Inventar "0%" para quem não teve oportunidade é afirmar um fato
 *  que não aconteceu (a mesma regra do ADR-139, do outro lado do balcão).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function ParticipantProfilePage({
  params,
}: {
  params: Promise<{ tenantSlug: string; userId: string }>;
}) {
  const resolvedParams = await params;
  const userId = requireUuidParam(resolvedParams, 'userId');
  const { tenantSlug } = resolvedParams;

  const { tenantId, userId: actorId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.PARTICIPANT_READ,
    fallbackPath: '/participantes',
  });

  const [context, headerList] = await Promise.all([getRequestContext(), headers()]);

  const canMessage =
    can(context?.principal ?? null, PERMISSIONS.PARTICIPANT_MESSAGE, { scope: 'TENANT' }) === true;

  const result = await getParticipantProfile({
    tenantId,
    userId,
    actorId,
    ipAddress: extractClientIp(headerList),
    userAgent: headerList.get('user-agent'),
  });

  if (!result.ok) {
    return (
      <main className="max-w-4xl space-y-4">
        <Breadcrumbs
          items={[
            { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
            { label: 'Participantes', href: tenantPath(tenantSlug, '/participantes') },
            { label: 'Ficha do participante' },
          ]}
        />

        <p className="rounded-lg border border-border bg-card p-6 text-sm" data-testid="profile-not-found">
          {result.message}
        </p>
      </main>
    );
  }

  const { profile } = result;

  return (
    <main className="max-w-5xl space-y-6" data-testid="participant-profile">
      <PageHeader
        title={profile.name}
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<UserRound className="size-6 text-primary" aria-hidden />}
        descriptionTestId="profile-identity"
        description={
          <>
            {profile.email} · {PARTICIPANT_ORIGIN_LABELS[profile.origin]}
            {profile.profile ? ` · vínculo ${profile.profile.status.toLowerCase()}` : ''}
            {profile.isPublicProfile ? ' · autoriza o nome no resultado público' : ' · nome mascarado no resultado público'}
          </>
        }
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Participantes', href: tenantPath(tenantSlug, '/participantes') },
          { label: profile.name },
        ]}
      />

      <ul className="flex flex-wrap gap-1.5">
        {profile.engagement.map((tag) => (
          <li
            key={tag}
            className="rounded-full border border-border px-2 py-0.5 text-xs uppercase tracking-wide text-muted-foreground"
          >
            {ENGAGEMENT_LABELS[tag]}
          </li>
        ))}
      </ul>

      {/* ── Números ───────────────────────────────────────────────────────────── */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="profile-totals">
        <Stat label="Eventos" value={String(profile.totals.events)} hint={`${profile.totals.attendedEvents} com presença`} />
        <Stat
          label="Comparecimento"
          value={profile.totals.rate.hasData ? `${profile.totals.rate.percent}%` : '—'}
          hint={`${profile.totals.attended} de ${profile.totals.confirmed} confirmadas`}
        />
        <Stat
          label="Frequência"
          value={`${profile.totals.minutes} min`}
          hint={
            profile.totals.averageMinutes !== null
              ? `${pluralPt(profile.totals.visits, 'visita', 'visitas')} · média ${profile.totals.averageMinutes} min`
              : 'nenhuma visita registrada'
          }
        />
        <Stat
          label="Entrega"
          value={pluralPt(profile.totals.certificates, 'certificado', 'certificados')}
          hint={
            profile.totals.coverage !== null
              ? `cobre ${profile.totals.coverage}% dos eventos com presença`
              : 'sem evento com presença'
          }
        />
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <Stat label="Cartas" value={String(profile.totals.cards)} hint="cartas conquistadas" />
        <Stat label="XP" value={String(profile.totals.xp)} hint={`nível ${profile.totals.level}`} />
        <Stat
          label="Comunicação"
          value={pluralPt(profile.totals.messages, 'recado', 'recados')}
          hint={`${pluralPt(profile.totals.unreadMessages, 'não lido', 'não lidos')} · ${pluralPt(profile.totals.emails, 'e-mail', 'e-mails')}`}
        />
      </section>

      {/* ── Recado ────────────────────────────────────────────────────────────── */}
      {canMessage ? (
        <section className="space-y-3 rounded-xl border border-border bg-card p-4" data-testid="profile-messaging">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Mail className="size-4 text-primary" aria-hidden />
            Enviar recado para {profile.name}
          </h2>
          <MessageComposer
            tenantSlug={tenantSlug}
            userIds={[profile.userId]}
            action={sendParticipantMessageAction}
            label="Enviar recado"
          />
        </section>
      ) : null}

      {/* ── Eventos ───────────────────────────────────────────────────────────── */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Eventos e atividades</h2>

        {profile.events.length === 0 ? (
          <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
            Esta pessoa ainda não tem inscrição nesta instituição.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm" data-testid="profile-events">
              <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Evento</th>
                  <th className="px-3 py-2 text-left">Inscrição</th>
                  <th className="px-3 py-2 text-left">Presença</th>
                  <th className="px-3 py-2 text-left">Minutos</th>
                </tr>
              </thead>
              <tbody>
                {profile.events.map((row, index) => (
                  <tr key={`${row.eventId}-${row.activityTitle ?? 'evento'}-${index}`} className="border-t border-border/60">
                    <td className="px-3 py-2">
                      <p className="font-medium">{row.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatShortDatePtBr(row.startsAt)}
                        {row.activityTitle ? ` · ${row.activityTitle}` : ' · inscrição no evento'}
                      </p>
                    </td>
                    <td className="px-3 py-2 text-xs">{row.registrationStatus.toLowerCase()}</td>
                    <td className="px-3 py-2 text-xs">
                      {row.checkedInAt ? formatShortDatePtBr(row.checkedInAt) : '—'}
                      {row.visits > 0 ? ` · ${pluralPt(row.visits, 'visita', 'visitas')}` : ''}
                    </td>
                    <td className="px-3 py-2 text-xs">{row.minutes > 0 ? `${row.minutes} min` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── Certificados, cartas e XP ─────────────────────────────────────────── */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Award className="size-4 text-primary" aria-hidden />
            Certificados
          </h2>

          {profile.certificates.length === 0 ? (
            <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
              Nenhum certificado emitido para esta pessoa.
            </p>
          ) : (
            <ul className="space-y-2" data-testid="profile-certificates">
              {profile.certificates.map((row) => (
                <li key={row.id} className="rounded-lg border border-border bg-card p-3 text-sm">
                  <p className="font-medium">{row.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {row.eventTitle ?? '—'}
                    {row.activityTitle ? ` · ${row.activityTitle}` : ''} · {row.status.toLowerCase()}
                    {row.workloadMinutes ? ` · ${row.workloadMinutes} min` : ''}
                  </p>
                  <p className="text-xs text-muted-foreground">Código {row.validationCode}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Layers className="size-4 text-primary" aria-hidden />
            Cartas e XP
          </h2>

          {profile.cards.length === 0 ? (
            <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
              Nenhuma carta conquistada.
            </p>
          ) : (
            <ul className="space-y-2" data-testid="profile-cards">
              {profile.cards.map((row) => (
                <li key={row.id} className="rounded-lg border border-border bg-card p-3 text-sm">
                  <p className="font-medium">
                    {row.name} {row.isFoil ? '· foil' : ''}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {row.rarity.toLowerCase()} · {pluralPt(row.quantity, 'cópia', 'cópias')} ·{' '}
                    {row.eventTitle ?? '—'}
                  </p>
                </li>
              ))}
            </ul>
          )}

          {profile.xpRecent.length > 0 ? (
            <ul className="space-y-1 text-xs text-muted-foreground" data-testid="profile-xp">
              {profile.xpRecent.slice(0, 8).map((row) => (
                <li key={row.id} className="flex items-center gap-2">
                  <Sparkles className="size-3" aria-hidden />
                  {row.amount > 0 ? '+' : ''}
                  {row.amount} XP · {row.reason} · {formatShortDatePtBr(row.createdAt)}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>

      {/* ── Comunicação ───────────────────────────────────────────────────────── */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-2">
          <h2 className="text-sm font-semibold">Recados enviados</h2>

          {profile.messages.length === 0 ? (
            <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
              Nenhum recado enviado a esta pessoa.
            </p>
          ) : (
            <ul className="space-y-2" data-testid="profile-messages">
              {profile.messages.map((row) => (
                <li key={row.id} className="rounded-lg border border-border bg-card p-3 text-sm">
                  <p className="font-medium">{row.subject}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTimePtBr(row.sentAt)}
                    {row.sentByName ? ` · ${row.sentByName}` : ''} ·{' '}
                    {row.readAt ? `lido em ${formatShortDatePtBr(row.readAt)}` : 'não lido'}
                  {/**
                    * ───────────────────────────────────────────────────────────────
                    *  RESPONDEU — OU NÃO (FASE 56 · dívida E45)
                    * ───────────────────────────────────────────────────────────────
                    *  "Não lido" não é "não recebido", e nenhum dos dois diz se a pessoa
                    *  respondeu. Sem este indicador, a instituição falava e não sabia se tinha
                    *  sido ouvida — e a dúvida virava ligação para a secretaria, fora do registro.
                    */}
                  <p
                    className="mt-1 text-xs"
                    data-testid={`profile-message-reply-${row.id}`}
                    data-replied={row.replyCount > 0 ? '1' : '0'}
                  >
                    {row.replyCount > 0 ? (
                      <span className="text-success-strong">
                        respondeu
                        {row.lastReplyAt
                          ? ` em ${formatShortDatePtBr(row.lastReplyAt)}`
                          : ''}
                        {row.replyCount > 1 ? ` · ${row.replyCount} respostas` : ''}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">ainda não respondeu</span>
                    )}
                  </p>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-2">
          <h2 className="text-sm font-semibold">E-mails da plataforma</h2>

          {profile.emails.length === 0 ? (
            <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
              Nenhum e-mail registrado para esta pessoa.
            </p>
          ) : (
            <ul className="space-y-2" data-testid="profile-emails">
              {profile.emails.map((row) => (
                <li key={row.id} className="rounded-lg border border-border bg-card p-3 text-sm">
                  <p className="font-medium">{row.subject}</p>
                  <p className="text-xs text-muted-foreground">
                    {row.to} · {row.template.toLowerCase()} · {row.status.toLowerCase()}
                    {row.sentAt ? ` · ${formatDateTimePtBr(row.sentAt)}` : ''}
                  </p>
                  {row.error ? <p className="text-xs text-destructive">{row.error}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <p className="text-xs text-muted-foreground">
        A abertura desta ficha foi registrada na trilha de auditoria com o seu nome e o instante da
        consulta.
      </p>
    </main>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tracking-tight">{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

