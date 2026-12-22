import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CalendarClock, ChevronRight, FileText, Megaphone, Mic, Pencil } from 'lucide-react';

import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { can } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import { listCallProposals, listCalls, type CallProposalRow } from '@/lib/proposals/call-service';
import { getCallResultPanel } from '@/lib/proposals/call-result-service';
import { formatZonedDateTime } from '@/domain/events/scheduling-rules';
import { toDatetimeLocalInput as toLocalInput } from '@/domain/shared/date-format';
import { pluralPt } from '@/domain/shared/text-rules';
import {
  CALL_STATE_LABELS,
  PROPOSAL_KINDS,
  PROPOSAL_KIND_LABELS,
  PROPOSAL_KIND_SHORT_LABELS,
  type CallState,
} from '@/domain/proposals/call-rules';
import {
  CALL_FILTER_LABELS,
  callFilterOf,
  callPanelStatus,
  callPanelSummary,
  callWindowShortLabel,
  countPendingDecisions,
  groupCallProposals,
  parseCallFilter,
  type CallFilter,
} from '@/domain/proposals/call-panel-rules';
import {
  inProgressDraftsLabel,
  receivedProposalsLabel,
} from '@/domain/proposals/proposal-receipt-rules';
import {
  deleteCallAction,
  saveCallAction,
  setCallPublishedAction,
} from '@/app/actions/call-actions';
import { Badge, PageHeader, SectionHeading, buttonClasses, type BadgeTone } from '@/components/ui';
import { Disclosure } from '@/components/ui/disclosure';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { AdminForm, Field, SelectField } from '@/components/admin/admin-form';
import { formatScorePtBr } from '@/domain/review/review-ux-rules';
import { InlineActionForm } from '@/components/admin/inline-action-form';
import { RubricEditor } from '@/components/admin/rubric-editor';
import { TrackSection } from '@/components/admin/track-section';
import { CallResultCard } from '@/components/proposals/call-result-card';
import { rubricReviewCounts } from '@/lib/review/rubric-guard';

export const metadata = { title: 'Chamadas de propostas' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CHAMADAS DE PROPOSTAS DO EVENTO (FASE 33)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE MUDOU EM RELAÇÃO À CHAMADA DE TRABALHOS
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Até a FASE 32 o evento tinha UMA chamada: a janela em `Event.cfpOpensAt`/
 *  `cfpClosesAt`, e as regras (rubrica, cegueira, limite) presas à trilha. Quem
 *  quisesse convidar PALESTRANTES ou receber propostas de MINICURSO não tinha onde:
 *  a janela era uma só e o formulário era o de artigo.
 *
 *  Agora cada chamada é uma linha própria (`call_for_proposals`), com o TIPO que ela
 *  pede, o próprio texto, a própria janela, a própria cegueira e o próprio limite por
 *  autor. A trilha continua existindo como dado científico e é ESCOLHA da chamada:
 *  chamada de palestrante não tem trilha, chamada de artigo tem.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE O PAINEL MOSTRA AS PROPOSTAS DENTRO DA CHAMADA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A lista de submissões do comitê é organizada por trilha — e a proposta de
 *  palestrante não tem trilha. Sem esta seção, o organizador que recebeu uma proposta
 *  de minicurso não teria por onde chegar até ela. Cada linha leva ao painel do
 *  comitê, que é onde o aceite acontece (com o protocolo da FASE 33).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function EventCallsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedParams = await params;
  const resolvedSearchParams = (await searchParams) ?? {};
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const { tenantSlug } = resolvedParams;

  const { tenantId, principal } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.EVENT_MANAGE,
  });

  /** Avaliar é no comitê, que é da instituição: o link só existe para quem o abre (F199). */
  const opensCommittee = can(principal, PERMISSIONS.SUBMISSION_ASSIGN_REVIEWER, { scope: 'TENANT' });

  const event = await getAdminEvent(tenantId, eventId);
  if (!event) notFound();

  /**
   * Quantos pareceres cada TRILHA já recebeu — decide se a rubrica dela está congelada.
   * A contagem das CHAMADAS já é feita logo abaixo; esta é a das trilhas, que passaram
   * a viver nesta tela na FASE 53 (antes ficavam na tela do evento).
   */
  const trackReviewCounts = (
    await rubricReviewCounts({ tenantId, trackIds: event.tracks.map((track) => track.id) })
  ).byTrack;

  /**
   * O instante vem de UMA leitura e é o mesmo para todas as chamadas: o estado de
   * cada uma (aberta, agendada, encerrada) é decidido contra ele. Duas leituras de
   * relógio no mesmo render fariam duas chamadas vizinhas discordarem por
   * milissegundos na virada do prazo.
   */
  const now = new Date();
  const callsResult = await listCalls({ tenantId, eventId, now });
  const calls = callsResult.ok ? callsResult.calls : [];

  /**
   * Quantos pareceres já existem por chamada — o que decide se a rubrica aparece
   * editável ou congelada (FASE 39). UMA consulta para todas as chamadas.
   */
  const callReviewCounts = (
    await rubricReviewCounts({ tenantId, callIds: calls.map((call) => call.id) })
  ).byCall;

  /**
   * As propostas são lidas só das chamadas que TÊM propostas — a contagem já veio na
   * lista. É uma consulta por chamada com proposta (poucas), e todas sob RLS.
   */
  const proposalsByCall = new Map(
    await Promise.all(
      calls
        .filter((call) => call.proposals > 0)
        .map(async (call) => {
          const result = await listCallProposals({ tenantId, callId: call.id });
          return [call.id, result.ok ? result.proposals : []] as const;
        }),
    ),
  );

  /**
   * ───────────────────────────────────────────────────────────────────────────────
   *  O RESULTADO DE CADA CHAMADA (FASE 73 · fatia 3)
   * ───────────────────────────────────────────────────────────────────────────────
   *  Uma leitura por chamada, e não uma global: o painel do resultado carrega a
   *  chamada, as submissões DELA e a projeção pública — tudo dentro do `withTenant`,
   *  com a RLS ligada. Não há consulta por submissão (a autoria vem aninhada), e o
   *  número de chamadas por evento já tem teto (CALL_LIST_LIMIT).
   *
   *  A leitura é feita para TODA chamada, inclusive a que nunca teve resultado e a
   *  que ainda não recebeu propostas: é exatamente nessas que o organizador precisa
   *  do formulário para começar. A falha de UMA não derruba a tela — o cartão daquela
   *  chamada mostra o aviso honesto, e as outras continuam utilizáveis.
   */
  const resultPanels = new Map(
    await Promise.all(
      calls.map(async (call) => {
        const result = await getCallResultPanel({ tenantId, callId: call.id });
        return [call.id, result] as const;
      }),
    ),
  );

  const kindOptions = PROPOSAL_KINDS.map((kind) => ({
    value: kind,
    label: PROPOSAL_KIND_LABELS[kind],
  }));

  const trackOptions = [
    { value: '', label: 'Sem trilha (chamada não científica)' },
    ...event.tracks.map((track) => ({ value: track.id, label: track.name })),
  ];

  /**
   * ───────────────────────────────────────────────────────────────────────────────
   *  OS TRÊS ESTADOS DA CEGUEIRA (FASE 74 · fatia 5)
   * ───────────────────────────────────────────────────────────────────────────────
   *  "Padrão do tipo" e "Herdar da trilha" parecem a mesma coisa ("não escolhi") e
   *  NÃO são:
   *
   *    • Padrão do tipo — grava `defaultBlindFor(tipo)` na coluna. A chamada passa a
   *      decidir sozinha com esse valor, e a trilha deixa de ser consultada.
   *    • Herdar da trilha — grava `NULL`. A chamada não se pronuncia e a TRILHA
   *      decide; sem trilha, vale o padrão do tipo.
   *
   *  O rótulo do primeiro diz qual é o padrão do tipo porque o formulário é sem
   *  JavaScript: o `kind` é outro campo e não há como o texto mudar ao trocá-lo.
   *  A frase do `hint` é a mesma nos dois formulários (criar e editar).
   */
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

  /**
   * ───────────────────────────────────────────────────────────────────────────────
   *  EM QUE PÉ CADA CHAMADA ESTÁ
   * ───────────────────────────────────────────────────────────────────────────────
   *  O próximo passo sai do domínio (`callPanelStatus`) com o que a tela JÁ leu: o
   *  estado da chamada, as propostas e o estado do resultado. A tela não decide nada
   *  — ela abre o cartão de quem pede ação e recolhe o resto.
   */
  const panels = calls.map((call) => {
    const proposals = proposalsByCall.get(call.id) ?? [];
    const pendingDecisions = countPendingDecisions(proposals);
    const status = callPanelStatus({
      state: call.state,
      isPublished: call.isPublished,
      proposals: call.proposals,
      pendingDecisions,
      resultState: call.resultState ?? null,
      countdown: call.countdown,
    });
    return { call, proposals, status, filter: callFilterOf(call) };
  });

  const filter = parseCallFilter(
    typeof resolvedSearchParams.situacao === 'string' ? resolvedSearchParams.situacao : null,
  );
  const visible = filter === 'todas' ? panels : panels.filter((panel) => panel.filter === filter);
  const filterCounts: Record<CallFilter, number> = {
    todas: panels.length,
    abertas: panels.filter((panel) => panel.filter === 'abertas').length,
    encerradas: panels.filter((panel) => panel.filter === 'encerradas').length,
    rascunhos: panels.filter((panel) => panel.filter === 'rascunhos').length,
  };
  const callsPath = `/administracao/eventos/${eventId}/chamadas`;

  return (
    <main className="page-tabela space-y-8" data-testid="calls-panel">
      <PageHeader
        title="Chamadas de propostas"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<Megaphone className="size-6 text-primary" aria-hidden />}
        description="Cada chamada é um convite com tipo próprio (artigo, palestrante, minicurso…). Publicar a torna visível; o bloco “Chamadas de propostas” da página pública decide onde ela aparece."
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          { label: event.title, href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}`) },
          { label: 'Chamadas de propostas' },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={tenantPath(tenantSlug, `/administracao/eventos/${eventId}/pagina`)}
              className="text-sm underline underline-offset-4 text-muted-foreground hover:text-foreground"
              data-testid="calls-to-page-editor"
            >
              Editar a página pública →
            </Link>
            <Link
              href={tenantPath(tenantSlug, `/administracao/eventos/${eventId}/chamadas/nova`)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary-hover"
              data-testid="btn-nova-chamada"
            >
              <Megaphone className="size-4" aria-hidden />
              Nova chamada
            </Link>
          </div>
        }
      />

      {/* ── Chamadas do evento ───────────────────────────────────────────── */}
      <section className="space-y-4" aria-labelledby="lista-chamadas">
        <div className="space-y-2">
          <h2 id="lista-chamadas" className="text-lg font-semibold tracking-tight">
            Chamadas deste evento ({calls.length})
          </h2>
          {calls.length > 0 ? (
            <>
              <p className="text-sm text-muted-foreground" data-testid="calls-summary">
                {callPanelSummary(panels.map((panel) => ({ ...panel.call, status: panel.status })))}
              </p>
              {/**
               * O filtro é LINK (GET), não estado de cliente: funciona sem JavaScript,
               * volta com o botão do navegador e pode ser compartilhado.
               */}
              <nav aria-label="Filtrar chamadas por situação" className="flex flex-wrap gap-2" data-testid="calls-filter">
                {CALL_FILTERS.map((option) => {
                  const active = option === filter;
                  return (
                    <Link
                      key={option}
                      href={tenantPath(
                        tenantSlug,
                        option === 'todas' ? callsPath : `${callsPath}?situacao=${option}`,
                      )}
                      aria-current={active ? 'page' : undefined}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card text-muted-foreground hover:text-foreground'
                      }`}
                      data-testid={`calls-filter-${option}`}
                    >
                      {CALL_FILTER_LABELS[option]} ({filterCounts[option]})
                    </Link>
                  );
                })}
              </nav>
            </>
          ) : null}
        </div>

        {calls.length === 0 ? (
          <div
            className="rounded-xl border border-border bg-card p-8 text-center shadow-sm space-y-3"
            data-testid="calls-empty"
          >
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Megaphone className="size-6" aria-hidden />
            </div>
            <h3 className="text-base font-semibold text-foreground">Nenhuma chamada criada</h3>
            <p className="mx-auto max-w-lg text-sm text-muted-foreground">
              Crie uma chamada para receber artigos, pôsteres, minicursos ou convites de
              palestrantes com prazo e critérios próprios.
            </p>
            <div className="pt-2">
              <Link
                href={tenantPath(tenantSlug, `/administracao/eventos/${eventId}/chamadas/nova`)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary-hover"
              >
                Criar primeira chamada
              </Link>
            </div>
          </div>
        ) : visible.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground" data-testid="calls-filter-empty">
            Nenhuma chamada nesta situação.{' '}
            <Link href={tenantPath(tenantSlug, callsPath)} className="underline underline-offset-4">
              Ver todas
            </Link>
          </p>
        ) : (
          <ul className="space-y-4" data-testid="calls-list">
            {visible.map(({ call, proposals, status }) => {
              const resultPanel = resultPanels.get(call.id);
              const groups = groupCallProposals(proposals);
              /**
               * Abre sozinho o cartão que pede algo da organização (ou o único da
               * lista). O resto nasce recolhido: a pessoa lê a linha do próximo passo
               * e só abre o que vai trabalhar.
               */
              const initialOpen =
                visible.length === 1 || status.actionable || status.next === 'AWAIT_DECISIONS';

              return (
                <li
                  key={call.id}
                  className="space-y-3 rounded-xl border border-border bg-card p-5 shadow-sm"
                  data-testid={`call-row-${call.id}`}
                  data-call-state={call.state}
                  data-call-published={String(call.isPublished)}
                  data-call-next={status.next}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {call.title}
                        <Badge tone={STATE_TONE[call.state]} size="sm">
                          {CALL_STATE_LABELS[call.state]}
                        </Badge>
                        <span className="text-xs font-normal text-muted-foreground">
                          {PROPOSAL_KIND_SHORT_LABELS[call.kind]}
                        </span>
                      </p>

                      <p
                        className={`text-sm ${status.actionable ? 'font-medium text-primary-text' : 'text-foreground'}`}
                        data-testid={`call-next-${call.id}`}
                      >
                        {status.nextLabel}
                      </p>

                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5" title={call.windowLabel}>
                          <CalendarClock className="size-3" aria-hidden />
                          {callWindowShortLabel({
                            opensAt: call.opensAt,
                            closesAt: call.closesAt,
                            timeZone: event.timezone,
                          })}
                        </span>
                        {/**
                        * ── O SELO FALA DE PROPOSTA RECEBIDA, E SÓ DISSO (F74) ────
                        *  O número e a frase saem da MESMA régua da lista logo
                        *  abaixo (`proposal-receipt-rules`), então o selo não pode
                        *  anunciar uma proposta que a lista não mostra.
                        */}
                        <span data-testid={`call-proposals-selo-${call.id}`}>
                          {receivedProposalsLabel(call.proposals)} ·{' '}
                          {pluralPt(call.decided, 'decidida', 'decididas')}
                        </span>
                        {call.proposalsInProgress !== null && call.proposalsInProgress > 0 ? (
                          <span data-testid={`call-proposals-in-progress-${call.id}`}>
                            {inProgressDraftsLabel(call.proposalsInProgress)}
                          </span>
                        ) : null}
                        {call.trackName ? <Chip>Trilha: {call.trackName}</Chip> : null}
                        {/**
                        * A frase diz o que VALE, e quando a chamada herda ela diz de
                        * quem (FASE 74 · fatia 5). Sem trilha apontada, "herdar" não
                        * tem de quem herdar e quem decide é o tipo.
                        */}
                        <Chip testId={`call-blind-${call.id}`}>
                          {call.requiresBlindReview === null
                            ? call.trackId === null
                              ? `Sem trilha — padrão do tipo (${call.effectiveRequiresBlindReview ? 'cega' : 'aberta'})`
                              : `Herdar da trilha (${call.effectiveRequiresBlindReview ? 'cega' : 'aberta'})`
                            : call.effectiveRequiresBlindReview
                              ? 'Revisão cega'
                              : 'Revisão aberta'}
                        </Chip>
                        <Link
                          href={tenantPath(tenantSlug, `/eventos/${event.slug}/chamada/${call.slug}`)}
                          className="underline underline-offset-4"
                          data-testid={`call-public-link-${call.id}`}
                          title="Endereço público da chamada"
                        >
                          /eventos/{event.slug}/chamada/{call.slug}
                        </Link>
                      </p>
                    </div>

                    {/**
                     * Publicar é o passo que destrava o resto, e por isso é o botão
                     * cheio enquanto a chamada é rascunho; depois vira secundário
                     * (despublicar é exceção). Excluir mora DENTRO da edição: é raro,
                     * irreversível e não deve ficar ao lado do clique do dia a dia.
                     */}
                    <div className="flex flex-wrap items-start gap-2">
                      <a
                        href={`#call-edit-${call.id}`}
                        className={buttonClasses({ variant: 'outline', size: 'sm' })}
                        data-testid={`call-edit-link-${call.id}`}
                      >
                        <Pencil className="size-3.5" aria-hidden />
                        Editar
                      </a>
                      <InlineActionForm
                        action={setCallPublishedAction}
                        submitLabel={call.isPublished ? 'Despublicar' : 'Publicar'}
                        variant={call.isPublished ? 'outline' : 'primary'}
                        testId={`publish-call-${call.id}`}
                        quietSuccess
                      >
                        <input type="hidden" name="tenantSlug" value={tenantSlug} />
                        <input type="hidden" name="eventId" value={eventId} />
                        <input type="hidden" name="eventSlug" value={event.slug} />
                        <input type="hidden" name="callId" value={call.id} />
                        <input
                          type="hidden"
                          name="isPublished"
                          value={call.isPublished ? 'off' : 'on'}
                        />
                      </InlineActionForm>
                    </div>
                  </div>

                  <Disclosure
                    initialOpen={initialOpen}
                    testId={`call-details-${call.id}`}
                    className="group/call"
                    summaryClassName="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                    summary={
                      <>
                        <ChevronRight className="size-3.5 transition group-open/call:rotate-90" aria-hidden />
                        Propostas, resultado e edição
                      </>
                    }
                  >
                    <div className="mt-3 space-y-4">
                      {call.summary ? (
                        <p className="text-sm text-muted-foreground">{call.summary}</p>
                      ) : null}

                      {/* ── 1. Propostas recebidas ─────────────────────────────── */}
                      {call.proposals > 0 ? (
                        <Disclosure
                          initialOpen
                          className="rounded-md border border-border p-3"
                          testId={`call-proposals-${call.id}`}
                          summaryClassName="text-sm font-medium"
                          summary={<>Propostas recebidas ({call.proposals})</>}
                        >
                          <div className="mt-3 space-y-4">
                            {groups.map((group) => (
                              <div key={group.key} className="space-y-2" data-testid={`call-proposals-group-${group.key}-${call.id}`}>
                                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                  {group.label} ({group.items.length})
                                </p>
                                <ul className="space-y-2">
                                  {group.items.map((proposal) => (
                                    <ProposalRow
                                      key={proposal.id}
                                      proposal={proposal}
                                      tenantSlug={tenantSlug}
                                      opensCommittee={opensCommittee}
                                    />
                                  ))}
                                </ul>
                              </div>
                            ))}

                            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Mic className="size-3" aria-hidden />
                              Aceitar (com atividade e convite ao palestrante) é feito no painel do comitê de cada proposta.
                            </p>
                          </div>
                        </Disclosure>
                      ) : null}

                      {/* ── 2. Resultado (FASE 73 · fatia 3) ───────────────────── */}
                      {/**
                       *  O painel inteiro vem do serviço (`getCallResultPanel`), que já
                       *  derivou `acoesDisponiveis` da tabela do domínio e montou a prévia
                       *  com a MESMA projeção da página pública. A tela não recalcula nada.
                       *
                       *  Sem proposta e sem resultado não há o que publicar: o editor
                       *  inteiro ocupava a tela para nada. Ele continua a um clique (um
                       *  aviso sem lista é possível), mas não é o que o cartão mostra.
                       */}
                      {resultPanel?.ok ? (
                        status.showResultEditor ? (
                          <CallResultPanelCard
                            tenantSlug={tenantSlug}
                            call={call}
                            panel={resultPanel.panel}
                            timeZone={event.timezone}
                          />
                        ) : (
                          <Disclosure
                            initialOpen={false}
                            className="rounded-md border border-dashed border-border p-3"
                            testId={`call-result-write-${call.id}`}
                            summaryClassName="text-xs text-muted-foreground"
                            summary={
                              <>
                                Sem propostas, não há resultado a publicar.{' '}
                                <span className="font-medium text-foreground underline underline-offset-4">
                                  Escrever um aviso mesmo assim
                                </span>
                              </>
                            }
                          >
                            <div className="mt-3">
                              <CallResultPanelCard
                                tenantSlug={tenantSlug}
                                call={call}
                                panel={resultPanel.panel}
                                timeZone={event.timezone}
                              />
                            </div>
                          </Disclosure>
                        )
                      ) : (
                        <p
                          role="status"
                          className="rounded-md border border-warning bg-warning-soft p-3 text-xs text-warning-strong"
                          data-testid={`call-result-unavailable-${call.id}`}
                        >
                          Não foi possível carregar o resultado desta chamada agora. A chamada e as
                          propostas continuam funcionando; recarregue a página para ver o formulário do
                          resultado.
                        </p>
                      )}

                      {/* ── 3. Edição (e a exclusão, que é rara) ───────────────── */}
                      {/**
                       * A âncora do botão "Editar" fica no CONTEÚDO, não no `<details>`: o
                       * navegador abre sozinho os `<details>` que CONTÊM o alvo do link —
                       * apontar para o próprio `<details>` abria o cartão e deixava a
                       * edição fechada. Funciona sem JavaScript.
                       */}
                      <details
                        className="rounded-md border border-border p-3"
                        data-testid={`call-edit-${call.id}`}
                      >
                        <summary className="cursor-pointer text-sm font-medium">Editar chamada</summary>
                        <div id={`call-edit-${call.id}`} className="scroll-mt-24 space-y-4 pt-3">
                          <AdminForm
                            action={saveCallAction}
                            submitLabel="Salvar chamada"
                            testId={`call-form-${call.id}`}
                            compact
                          >
                            <input type="hidden" name="tenantSlug" value={tenantSlug} />
                            <input type="hidden" name="eventId" value={eventId} />
                            <input type="hidden" name="eventSlug" value={event.slug} />
                            <input type="hidden" name="eventTimezone" value={event.timezone} />
                            <input type="hidden" name="callId" value={call.id} />

                            <div className="grid gap-3 sm:grid-cols-2">
                              <SelectField
                                label="Tipo de proposta"
                                name="kind"
                                options={kindOptions}
                                defaultValue={call.kind}
                                hint={
                                  call.proposals > 0
                                    ? 'Esta chamada já tem propostas: o tipo não pode mais mudar.'
                                    : undefined
                                }
                              />
                              <Field
                                label="Identificador na URL"
                                name="slug"
                                required
                                defaultValue={call.slug}
                                hint="Mudar o endereço quebra links já divulgados."
                              />
                              <Field label="Título da chamada" name="title" required defaultValue={call.title} />
                              <Field label="Resumo" name="summary" defaultValue={call.summary} />
                              <Field
                                label="Orientações ao proponente"
                                name="instructions"
                                defaultValue={call.instructions}
                              />
                              <Field
                                label="Abre em"
                                name="opensAt"
                                type="datetime-local"
                                defaultValue={toLocalInput(call.opensAt, event.timezone)}
                                hint={`No fuso do evento (${event.timezone}).`}
                              />
                              <Field
                                label="Encerra em"
                                name="closesAt"
                                type="datetime-local"
                                defaultValue={toLocalInput(call.closesAt, event.timezone)}
                                hint={`No fuso do evento (${event.timezone}).`}
                              />
                              <SelectField
                                label="Revisão cega"
                                name="requiresBlindReview"
                                options={blindOptions}
                                defaultValue={blindOptionValue(call.requiresBlindReview)}
                                hint={blindHint}
                              />
                              <Field
                                label="Propostas por autor"
                                name="maxSubmissionsPerAuthor"
                                type="number"
                                min={0}
                                defaultValue={call.maxSubmissionsPerAuthor}
                                hint="0 = sem limite."
                              />
                              <SelectField
                                label="Trilha"
                                name="trackId"
                                options={trackOptions}
                                defaultValue={call.trackId ?? ''}
                              />
                              <RubricEditor
                                criteria={call.reviewRubric}
                                scope="CALL"
                                scopeLabel={call.title}
                                frozen={{ reviews: callReviewCounts[call.id] ?? 0 }}
                                testId={`call-rubric-${call.id}`}
                              />
                            </div>
                          </AdminForm>

                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                            <p className="text-xs text-muted-foreground">
                              Excluir tira a chamada do painel e da página pública.
                            </p>
                            <InlineActionForm
                              action={deleteCallAction}
                              submitLabel="Excluir chamada"
                              variant="destructive"
                              testId={`delete-call-${call.id}`}
                              confirm={{
                                title: `Excluir a chamada “${call.title}”?`,
                                description:
                                  call.proposals > 0
                                    ? 'Esta chamada já recebeu propostas: a exclusão será recusada e a resposta dirá para despublicar em vez de excluir.'
                                    : /**
                                     * A tela só conhece as propostas RECEBIDAS; um rascunho
                                     * de tentativa que falhou não aparece aqui e mesmo assim
                                     * impede a exclusão (ele é o caminho de volta do autor).
                                     * Por isso o texto não promete que a exclusão passa.
                                     */
                                    'A chamada sai do painel e da página pública. Se houver rascunho de proposta ainda não enviado, a exclusão é recusada e a resposta diz o caminho.',
                                confirmLabel: 'Excluir chamada',
                              }}
                            >
                              <input type="hidden" name="tenantSlug" value={tenantSlug} />
                              <input type="hidden" name="eventId" value={eventId} />
                              <input type="hidden" name="eventSlug" value={event.slug} />
                              <input type="hidden" name="callId" value={call.id} />
                            </InlineActionForm>
                          </div>
                        </div>
                      </details>
                    </div>
                  </Disclosure>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {/**
       * ─────────────────────────────────────────────────────────────────────────
       *  AS TRILHAS MORAVAM NA TELA DO EVENTO ATÉ A FASE 53
       * ─────────────────────────────────────────────────────────────────────────
       *  A trilha é o eixo temático que a CHAMADA usa para classificar a submissão —
       *  separá-las obrigava a adivinhar onde criar cada uma. Agora as duas ficam na
       *  mesma tela, nesta ordem: primeiro a chamada (o convite), depois a trilha.
       */}
      <SectionHeading
        title="Trilhas do evento"
        description="O eixo temático de cada submissão e a rubrica que o comitê usa para avaliar."
      />

      <TrackSection
        tenantSlug={tenantSlug}
        eventId={eventId}
        tracks={event.tracks}
        reviewCounts={trackReviewCounts}
      />
    </main>
  );
}

const CALL_FILTERS: readonly CallFilter[] = ['todas', 'abertas', 'encerradas', 'rascunhos'];

/** O tom do selo do estado da chamada — apresentação; o rótulo vem do domínio. */
const STATE_TONE: Readonly<Record<CallState, BadgeTone>> = {
  DRAFT: 'neutral',
  SCHEDULED: 'info',
  OPEN: 'success',
  CLOSED: 'neutral',
};

function Chip({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <span
      className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground"
      data-testid={testId}
    >
      {children}
    </span>
  );
}

function ProposalRow({
  proposal,
  tenantSlug,
  opensCommittee,
}: {
  proposal: CallProposalRow;
  tenantSlug: string;
  opensCommittee: boolean;
}) {
  const acao = proposal.action;
  return (
    <li
      className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-border px-3 py-2"
      data-testid={`call-proposal-${proposal.id}`}
    >
      <div className="min-w-0 space-y-0.5">
        <p className="text-sm">
          <span className="code-data text-xs text-muted-foreground">{proposal.protocol}</span>{' '}
          {proposal.title}
        </p>
        <p className="text-xs text-muted-foreground">
          {proposal.authorName ?? 'Autoria não informada'}
          {proposal.authorEmail ? ` · ${proposal.authorEmail}` : ''} ·{' '}
          {/**
           * O status em português vem do serviço (domínio `SUBMISSION_STATUS_LABELS`),
           * não do enum cru do banco (FASE 74 · fatia 6).
           */}
          <span data-testid={`call-proposal-status-${proposal.id}`}>{proposal.statusLabel}</span>
          {proposal.finalScore !== null ? ` · nota ${formatScorePtBr(proposal.finalScore)}` : ''}
        </p>
        {proposal.data.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            {proposal.data.map((field) => `${field.label}: ${field.value}`).join(' · ')}
          </p>
        ) : null}
      </div>

      {opensCommittee ? (
        <Link
          href={tenantPath(tenantSlug, `/comite/${proposal.id}`)}
          className={
            acao.pending
              ? 'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition hover:bg-primary-hover'
              : 'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted'
          }
          data-testid={`call-proposal-review-${proposal.id}`}
        >
          <FileText className="size-3.5" aria-hidden />
          {acao.label}
        </Link>
      ) : null}
    </li>
  );
}

type CallResultPanelOk = Extract<Awaited<ReturnType<typeof getCallResultPanel>>, { ok: true }>['panel'];

function CallResultPanelCard({
  tenantSlug,
  call,
  panel,
  timeZone,
}: {
  tenantSlug: string;
  call: { id: string; title: string };
  panel: CallResultPanelOk;
  timeZone: string;
}) {
  return (
    <CallResultCard
      tenantSlug={tenantSlug}
      callId={call.id}
      callTitle={call.title}
      resultado={panel.resultado}
      acoesDisponiveis={panel.acoesDisponiveis}
      seletor={panel.seletor}
      publico={panel.publico}
      problems={panel.problems}
      publicadoEmLabel={
        panel.resultado.publicadoEm
          ? formatZonedDateTime(new Date(panel.resultado.publicadoEm), timeZone)
          : null
      }
    />
  );
}

/**
 * O valor do `<select>` de cegueira que representa o estado GRAVADO (FASE 74 · fatia 5).
 *
 * `null` volta como `inherit` — é a única forma de o formulário reabrir no estado em
 * que a chamada está e de o organizador ver que ela HERDA em vez de decidir. Mapear
 * `null` para `off` (o que um `? 'on' : 'off'` faz) apagaria a diferença na primeira
 * abertura da tela: bastaria salvar para a herança virar uma decisão aberta.
 */
function blindOptionValue(value: boolean | null): string {
  if (value === null) return 'inherit';

  return value ? 'on' : 'off';
}


