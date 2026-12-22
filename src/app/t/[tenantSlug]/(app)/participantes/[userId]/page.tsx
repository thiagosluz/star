import { Award, ChevronRight, Layers, Mail, MessagesSquare, Sparkles, UserRound } from 'lucide-react';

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
import {
  ENGAGEMENT_LABELS,
  MEMBERSHIP_STATUS_LABELS,
  PARTICIPANT_ORIGIN_LABELS,
  PROFILE_CERTIFICATE_STATUS_LABELS,
  PROFILE_REGISTRATION_STATUS_LABELS,
  certificateDeliveryLabel,
  emailSummaryLabel,
  groupProfileCards,
  groupProfileEvents,
  labelOf,
  xpReasonLabel,
} from '@/domain/participants/participant-rules';
import { conversationStateDetail, teamCanReply } from '@/domain/communication/message-thread-rules';
import { formatWorkloadHuman } from '@/domain/events/schedule-ux-rules';
import { EMAIL_STATUS_LABELS } from '@/domain/communication/email-rules';
import { EMAIL_TEMPLATE_LABELS } from '@/domain/communication/email-templates';
import { RARITY_LABELS } from '@/domain/gamification/card-rules';
import { readParticipantConversations } from '@/lib/participants/message-service';
import { TeamConversation, type TeamConversationView } from '@/components/participants/team-conversation';
import { MessageComposer } from '@/components/participants/message-composer';
import {
  replyAsTeamAction,
  sendParticipantMessageAction,
  setConversationResolvedAction,
} from '@/app/actions/participant-actions';
import { Badge, Breadcrumbs, PageHeader } from '@/components/ui';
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
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; userId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedParams = await params;
  /** `?novo=1` abre o formulário de recado — a única porta para ele (o botão do topo). */
  const composing = (await searchParams).novo === '1';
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
      <main className="page-tabela space-y-4">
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

  /**
   * As conversas são lidas DEPOIS da ficha (que confere o pertencimento): ler marca
   * as respostas da pessoa como vistas pela equipe — e só quem pode responder lê
   * (quem só consulta a ficha vê o resumo, sem marcar nada como lido por outro).
   */
  const conversationsResult = canMessage
    ? await readParticipantConversations({ tenantId, userId: profile.userId })
    : null;
  const conversations = conversationsResult?.ok ? conversationsResult.conversations : [];
  const awaiting = conversations.filter((conversation) => conversation.awaitsTeam).length;

  const conversationViews: TeamConversationView[] = conversations.map((conversation) => ({
    id: conversation.id,
    subject: conversation.subject,
    eventTitle: conversation.eventTitle,
    massSend: conversation.batchId !== null && conversation.messages.length === 1,
    state: conversation.state,
    stateDetail: conversationStateDetail({
      state: conversation.state,
      closedAtLabel: conversation.closedAt ? formatShortDatePtBr(conversation.closedAt) : null,
      closedByName: conversation.closedByName,
      idleAtLabel: conversation.idleAt ? formatShortDatePtBr(conversation.idleAt) : null,
    }),
    lastMessageLabel: formatShortDatePtBr(conversation.lastMessageAt),
    awaitsTeam: conversation.awaitsTeam,
    canReply: teamCanReply(conversation.state),
    messages: conversation.messages.map((message) => {
      const fromTeam = message.direction === 'OUTBOUND';
      const meta = fromTeam
        ? [
            message.readAt ? `lida pela pessoa em ${formatShortDatePtBr(message.readAt)}` : 'ainda não lida pela pessoa',
            message.emailStatus ? `e-mail ${labelOf(EMAIL_STATUS_LABELS, message.emailStatus).toLowerCase()}` : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : null;
      return {
        id: message.id,
        fromTeam,
        authorLabel: fromTeam ? (message.authorName ?? 'Organização') : profile.name,
        sentAtLabel: formatDateTimePtBr(message.sentAt),
        body: message.body,
        meta,
        isNew: message.isNewForTeam,
      };
    }),
  }));

  const eventGroups = groupProfileEvents(
    profile.events.map((row) => ({
      eventId: row.eventId,
      title: row.title,
      startsAt: row.startsAt,
      activityTitle: row.activityTitle,
      registrationStatus: row.registrationStatus,
      checkedInAt: row.checkedInAt,
      visits: row.visits,
      minutes: row.minutes,
    })),
  );
  const cardGroups = groupProfileCards(profile.cards);

  /** O e-mail do recado aparece DENTRO da conversa; aqui ficam só os automáticos. */
  const automaticEmails = profile.emails.filter((row) => row.template !== 'PARTICIPANT_MESSAGE');
  const emailSummary = emailSummaryLabel(automaticEmails.map((row) => row.status));

  const xpShown = profile.xpRecent.slice(0, 8);
  const profilePath = tenantPath(tenantSlug, `/participantes/${profile.userId}`);

  /** Os selos de quem é: vínculo, situação e consentimento — antes, uma frase com "vínculo" duas vezes. */
  const identityChips = [
    PARTICIPANT_ORIGIN_LABELS[profile.origin],
    profile.profile ? labelOf(MEMBERSHIP_STATUS_LABELS, profile.profile.status) : null,
    profile.isPublicProfile ? 'nome público no resultado' : 'nome mascarado no resultado',
  ].filter((chip): chip is string => chip !== null);

  const sections = [
    { id: 'conversas', label: 'Conversas' },
    { id: 'eventos', label: 'Eventos' },
    { id: 'certificados', label: 'Certificados' },
    { id: 'cartas', label: 'Cartas' },
    { id: 'xp', label: 'XP' },
    { id: 'emails', label: 'E-mails' },
  ];

  return (
    <main className="page-tabela space-y-6" data-testid="participant-profile">
      <PageHeader
        title={profile.name}
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<UserRound className="size-6 text-primary" aria-hidden />}
        descriptionTestId="profile-identity"
        description={profile.email}
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Participantes', href: tenantPath(tenantSlug, '/participantes') },
          { label: profile.name },
        ]}
        actions={
          canMessage && !composing ? (
            <a
              href={`${profilePath}?novo=1#novo-recado`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary-hover"
              data-testid="profile-new-message"
            >
              <Mail className="size-4" aria-hidden />
              Enviar recado
            </a>
          ) : undefined
        }
      />

      {/**
        * Selos de identidade (fundo, sem borda) e de engajamento (texto suave): os
        * dois NÃO são clicáveis, e a borda arredondada os fazia parecer botões.
        */}
      <ul className="flex flex-wrap items-center gap-1.5 text-xs" data-testid="profile-chips">
        {identityChips.map((chip) => (
          <li key={chip} className="rounded-full bg-muted px-2.5 py-0.5 font-medium text-foreground">
            {chip}
          </li>
        ))}
        {profile.engagement.map((tag) => (
          <li key={tag} className="rounded-full bg-primary/10 px-2.5 py-0.5 text-primary-text">
            {ENGAGEMENT_LABELS[tag]}
          </li>
        ))}
      </ul>

      {/* ── Números: uma fileira, cartões iguais ─────────────────────────────── */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5" data-testid="profile-totals">
        <Stat label="Eventos" value={String(profile.totals.events)} hint={`${profile.totals.attendedEvents} com presença`} />
        <Stat
          label="Comparecimento"
          value={profile.totals.rate.hasData ? `${profile.totals.rate.percent}%` : '—'}
          hint={`${profile.totals.attended} de ${profile.totals.confirmed} confirmadas`}
        />
        <Stat
          label="Frequência"
          value={formatWorkloadHuman(profile.totals.minutes)}
          hint={
            profile.totals.averageMinutes !== null
              ? `${pluralPt(profile.totals.visits, 'visita', 'visitas')} · média ${formatWorkloadHuman(profile.totals.averageMinutes)}`
              : 'nenhuma visita registrada'
          }
        />
        <Stat
          label="Certificados"
          value={String(profile.totals.certificates)}
          hint={certificateDeliveryLabel({
            certifiedAttendedEvents: profile.totals.certifiedAttendedEvents,
            attendedEvents: profile.totals.attendedEvents,
          })}
        />
        <Stat
          label="Gamificação"
          value={`${profile.totals.xp} XP`}
          hint={`nível ${profile.totals.level} · ${pluralPt(profile.totals.cards, 'carta', 'cartas')}`}
        />
      </section>

      {/* ── Índice: a ficha é longa, e quem volta a ela procura uma coisa só ──── */}
      <nav aria-label="Seções da ficha" className="flex flex-wrap gap-x-4 gap-y-1 border-b border-border pb-2 text-sm">
        {sections.map((section) => (
          <a
            key={section.id}
            href={`#${section.id}`}
            className="inline-flex items-center gap-1.5 text-muted-foreground transition hover:text-foreground"
          >
            {section.label}
            {section.id === 'conversas' && awaiting > 0 ? (
              <Badge tone="warning" size="sm">
                {awaiting}
              </Badge>
            ) : null}
          </a>
        ))}
      </nav>

      {/* ── Conversas ─────────────────────────────────────────────────────────── */}
      <section className="scroll-mt-24 space-y-3" id="conversas" data-testid="profile-conversations">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <MessagesSquare className="size-4 text-primary" aria-hidden />
          Conversas
          {awaiting > 0 ? (
            <Badge tone="warning" size="sm" withDot>
              {pluralPt(awaiting, 'aguardando você', 'aguardando você')}
            </Badge>
          ) : null}
        </h2>

        {canMessage && composing ? (
          /**
           * UMA porta para o recado: o botão do topo leva a `?novo=1`, e o formulário
           * aparece aqui, aberto — sem a segunda caixa tracejada que fazia o mesmo.
           */
          <div
            id="novo-recado"
            className="scroll-mt-24 space-y-3 rounded-xl border border-primary/40 bg-card p-4"
            data-testid="profile-messaging"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium">Novo recado para {profile.name}</p>
              <a href={profilePath} className="text-xs text-muted-foreground hover:text-foreground hover:underline">
                Fechar
              </a>
            </div>
            <MessageComposer
              tenantSlug={tenantSlug}
              userIds={[profile.userId]}
              action={sendParticipantMessageAction}
              label="Enviar recado"
            />
          </div>
        ) : null}

        {canMessage ? (
          conversationViews.length === 0 ? (
            <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
              Nenhum recado enviado a esta pessoa.
            </p>
          ) : (
            <ul className="space-y-2" data-testid="profile-messages">
              {conversationViews.map((conversation) => (
                <TeamConversation
                  key={conversation.id}
                  conversation={conversation}
                  tenantSlug={tenantSlug}
                  participantId={profile.userId}
                  replyAction={replyAsTeamAction}
                  resolveAction={setConversationResolvedAction}
                />
              ))}
            </ul>
          )
        ) : profile.messages.length === 0 ? (
          <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
            Nenhum recado enviado a esta pessoa.
          </p>
        ) : (
          /** Sem `participant:message`: o resumo, sem o conteúdo nem os gestos. */
          <ul className="space-y-2" data-testid="profile-messages">
            {profile.messages.map((row) => (
              <li key={row.id} className="rounded-lg border border-border bg-card p-3 text-sm">
                <p className="font-medium">{row.subject}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTimePtBr(row.sentAt)}
                  {row.sentByName ? ` · ${row.sentByName}` : ''} ·{' '}
                  {row.readAt ? `lido em ${formatShortDatePtBr(row.readAt)}` : 'não lido'}
                </p>
                <p
                  className="mt-1 text-xs"
                  data-testid={`profile-message-reply-${row.id}`}
                  data-replied={row.replyCount > 0 ? '1' : '0'}
                >
                  {row.replyCount > 0 ? (
                    <span className="text-success-strong">
                      respondeu{row.lastReplyAt ? ` em ${formatShortDatePtBr(row.lastReplyAt)}` : ''}
                      {row.replyCount > 1 ? ` · ${row.replyCount} respostas` : ''}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">ainda não respondeu</span>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Eventos ───────────────────────────────────────────────────────────── */}
      <section className="scroll-mt-24 space-y-2" id="eventos">
        <h2 className="text-sm font-semibold">Eventos e atividades</h2>

        {eventGroups.length === 0 ? (
          <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
            Esta pessoa ainda não tem inscrição nesta instituição.
          </p>
        ) : (
          <ul className="space-y-2" data-testid="profile-events">
            {eventGroups.map((group) => (
              <li
                key={group.eventId}
                className="rounded-xl border border-border bg-card p-3 text-sm"
                data-testid={`profile-event-${group.eventId}`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-medium">
                    {group.title}{' '}
                    <span className="text-xs font-normal text-muted-foreground">
                      · {formatShortDatePtBr(group.startsAt)}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {group.registrationStatus
                      ? labelOf(PROFILE_REGISTRATION_STATUS_LABELS, group.registrationStatus)
                      : 'só em atividades'}
                    {group.checkedInAt ? ` · credenciado em ${formatShortDatePtBr(group.checkedInAt)}` : ''}
                    {group.visits > 0 ? ` · ${pluralPt(group.visits, 'visita', 'visitas')}` : ''}
                    {group.minutes > 0 ? ` · ${formatWorkloadHuman(group.minutes)} no evento` : ''}
                  </p>
                </div>
                {group.activities.length > 0 ? (
                  <ul className="mt-2 space-y-1 border-l-2 border-border pl-3 text-xs text-muted-foreground">
                    {group.activities.map((activity, index) => (
                      <li key={`${activity.title}-${index}`}>
                        <span className="text-foreground">{activity.title}</span> ·{' '}
                        {labelOf(PROFILE_REGISTRATION_STATUS_LABELS, activity.registrationStatus)}
                        {activity.checkedInAt ? ` · presença em ${formatShortDatePtBr(activity.checkedInAt)}` : ''}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── Certificados | Cartas ─────────────────────────────────────────────── */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="scroll-mt-24 space-y-2" id="certificados">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Award className="size-4 text-primary" aria-hidden />
            Certificados
          </h2>

          {profile.certificates.length === 0 ? (
            <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
              Nenhum certificado emitido para esta pessoa.
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="profile-certificates">
              {profile.certificates.map((row) => (
                <li key={row.id} className="space-y-0.5 px-3 py-2.5 text-sm">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {row.title}
                    {/** "emitido" é o normal e não é notícia; o selo aparece só no que foge dele. */}
                    {row.status !== 'ISSUED' ? (
                      <Badge tone={row.status === 'REVOKED' || row.status === 'FAILED' ? 'danger' : 'neutral'} size="sm">
                        {labelOf(PROFILE_CERTIFICATE_STATUS_LABELS, row.status)}
                      </Badge>
                    ) : null}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {row.eventTitle ?? '—'}
                    {row.activityTitle ? ` · ${row.activityTitle}` : ''}
                    {row.workloadMinutes ? ` · ${formatWorkloadHuman(row.workloadMinutes)}` : ''}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Código{' '}
                    {row.status === 'ISSUED' ? (
                      <a
                        href={`/validar/${encodeURIComponent(row.validationCode)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="code-data text-primary-text hover:underline"
                      >
                        {row.validationCode}
                      </a>
                    ) : (
                      <span className="code-data">{row.validationCode}</span>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="scroll-mt-24 space-y-2" id="cartas">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Layers className="size-4 text-primary" aria-hidden />
            Cartas
          </h2>

          {cardGroups.groups.length === 0 ? (
            <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
              Nenhuma carta conquistada.
            </p>
          ) : (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="profile-cards">
              {cardGroups.groups.map((card) => (
                <li key={card.templateId} className="rounded-lg border border-border bg-card p-2.5 text-sm">
                  <p className="truncate font-medium" title={card.name}>
                    {card.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {labelOf(RARITY_LABELS, card.rarity)}
                    {card.total > 1 ? ` · ${card.total}×` : ''}
                  </p>
                  {card.foil > 0 ? (
                    <p className="text-xs text-primary-text">
                      {card.foil === card.total ? 'holográfica' : `${card.foil} holográfica${card.foil > 1 ? 's' : ''}`}
                    </p>
                  ) : null}
                  {cardGroups.showEvent && card.eventTitle ? (
                    <p className="truncate text-xs text-muted-foreground" title={card.eventTitle}>
                      {card.eventTitle}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* ── XP | E-mails automáticos ──────────────────────────────────────────── */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="scroll-mt-24 space-y-2" id="xp">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="size-4 text-primary" aria-hidden />
            XP recente
            {profile.totals.xpEntries > xpShown.length ? (
              <span className="text-xs font-normal text-muted-foreground" data-testid="profile-xp-count">
                · {xpShown.length} de {profile.totals.xpEntries} lançamentos
              </span>
            ) : null}
          </h2>
          {xpShown.length > 0 ? (
            <ul className="divide-y divide-border rounded-xl border border-border bg-card text-sm" data-testid="profile-xp">
              {xpShown.map((row) => (
                <li key={row.id} className="flex items-baseline gap-3 px-3 py-2">
                  <span
                    className={`w-16 shrink-0 text-right font-semibold tabular-nums ${row.amount >= 0 ? 'text-success-strong' : 'text-destructive'}`}
                  >
                    {row.amount > 0 ? '+' : ''}
                    {row.amount} XP
                  </span>
                  <span className="min-w-0 flex-1">{xpReasonLabel(row.reason, row.source)}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {formatShortDatePtBr(row.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
              Nenhum XP ainda.
            </p>
          )}
        </section>

        <section className="scroll-mt-24 space-y-2" id="emails">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Mail className="size-4 text-primary" aria-hidden />
            E-mails automáticos
          </h2>

          {automaticEmails.length === 0 ? (
            <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
              Nenhum e-mail automático para esta pessoa.
            </p>
          ) : (
            /**
             * É a informação menos consultada da ficha: começa recolhida, com o resumo —
             * e abre sozinha quando algum falhou, porque aí ela pede ação.
             */
            <details
              open={emailSummary.hasFailure}
              className="group/emails rounded-xl border border-border bg-card"
              data-testid="profile-emails-toggle"
            >
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-open/emails:rotate-90"
                  aria-hidden
                />
                <span className={emailSummary.hasFailure ? 'font-medium text-destructive' : 'text-muted-foreground'}>
                  {emailSummary.text}
                </span>
              </summary>
              <ul className="divide-y divide-border border-t border-border" data-testid="profile-emails">
                {automaticEmails.map((row) => (
                  <li key={row.id} className="space-y-0.5 px-3 py-2 text-sm">
                    <p className="font-medium">{row.subject}</p>
                    <p className="text-xs text-muted-foreground">
                      {labelOf(EMAIL_TEMPLATE_LABELS, row.template)} ·{' '}
                      <span className={row.status === 'FAILED' ? 'text-destructive' : undefined}>
                        {labelOf(EMAIL_STATUS_LABELS, row.status)}
                      </span>
                      {row.sentAt ? ` · ${formatDateTimePtBr(row.sentAt)}` : ''}
                      {row.error ? <span className="text-destructive"> · {row.error}</span> : null}
                    </p>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="text-xs text-muted-foreground">
            Certificados, conquistas e avisos. Os e-mails dos recados aparecem dentro de cada conversa.
          </p>
        </section>
      </div>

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

