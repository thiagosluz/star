import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  AlertTriangle,
  Award,
  BadgeCheck,
  Building2,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  DoorOpen,
  ExternalLink,
  FileText,
  GraduationCap,
  Handshake,
  IdCard,
  KeyRound,
  Landmark,
  ListChecks,
  MessageSquareHeart,
  Mic,
  Presentation,
  Settings2,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { pluralPt } from '@/domain/shared/text-rules';
import { can } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  EMPTY_EVENT_AREA_COUNTS,
  eventAreaMetric,
  findEventAreaByTestId,
  groupEventAreas,
  visibleEventAreas,
  type EventAreaGroupView,
} from '@/domain/events/event-areas';
import {
  countDisabledEventModules,
  isEventAreaEnabled,
} from '@/domain/events/event-modules-rules';
import {
  canOpenRegistrationFromGuide,
  eventLaunchPath,
  type EventLaunchStepId,
} from '@/domain/events/event-launch-path';
import { EventLaunchGuide } from '@/components/admin/event-launch-guide';
import { getEventAreaCounts } from '@/lib/events/event-area-counts';
import {
  computeEventOverviewSummary,
  EMPTY_EVENT_OVERVIEW_DB_METRICS,
} from '@/domain/events/event-overview-rules';
import { EventOverviewCharts, EventOverviewKpis } from '@/components/admin/event-overview-panel';
import {
  eventMoment,
  MOMENT_HEADING,
  MOMENT_SHORTCUTS,
  orderGroupsForMoment,
  showsEventLiveBanner,
  showsLaunchPath,
} from '@/domain/events/event-moment-rules';
import { parseEventCreatedNotice } from '@/domain/events/event-templates';
import { eventReadiness } from '@/domain/events/event-readiness';
import { canExportEventData } from '@/domain/exports/export-rules';
import { getDataExport, listRecentDataExports, type ExportRecordView } from '@/lib/exports/export-service';
import { EventExportPanel } from '@/components/exports/event-export-panel';
import { isUuid } from '@/domain/validation/id-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { formatEventPeriod } from '@/domain/events/event-rules';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import { publicBaseUrl } from '@/lib/public-url';
import { Card, CardContent, CopyButton, PageHeader, SectionHeading } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

export const metadata = { title: 'Gerenciar evento' };
export const dynamic = 'force-dynamic';

/** A raiz mostra só as últimas: o histórico inteiro está em Participantes (F172). */
const RECENT_ON_EVENT_HOME = 2;



/**
 * Gestão de UM evento: dados, salas, programação e trilhas.
 *
 * Tudo em uma página porque as quatro coisas são decididas JUNTAS na prática:
 * mudar o horário do evento afeta a programação, e criar uma atividade exige saber
 * quais salas existem. Separar em quatro telas obrigaria a navegar para conferir o
 * que já foi configurado.
 */
export default async function AdminEventDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
  /**
   * Opcional porque a página também é renderizada FORA do roteador — o teste de
   * integração da FASE 77 (caminho de partida) chama o componente com `params` só.
   * No Next, `searchParams` sempre chega.
   */
  searchParams?: Promise<{
    /** Exportação recém-criada: a tela volta com o identificador do pedido (FASE 49). */
    exportacao?: string;
    /** Motivo da recusa, quando o pedido não deu certo. */
    erro?: string;
    /** Aviso estruturado pós-criação de evento (FASE 186). */
    criado?: string;
    tpl?: string;
    blocos?: string;
    cert?: string;
    trilha?: string;
    mod?: string;
    skip?: string;
    fail?: string;
  }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const { tenantSlug } = resolvedParams;
  const resolvedSearchParams = (await searchParams) ?? {};
  const { exportacao, erro } = resolvedSearchParams;
  const createdNotice = parseEventCreatedNotice(resolvedSearchParams);

  const { tenantId, principal } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.EVENT_UPDATE,
  });

  const event = await getAdminEvent(tenantId, eventId);
  if (!event) notFound();

  /**
   * Quantos pareceres já existem por trilha — é o que decide se a rubrica aparece
   * editável ou congelada. UMA consulta para todas as trilhas, não uma por linha.
   */

  /**
   * Ranking de revisores + permissão de premiar (FASE 16, item F1).
   *
   * A leitura do ranking é do evento; a CONCESSÃO da carta exige `card:grant`. Quem
   * só administra o evento vê o ranking e entende por que o botão não está ali — em
   * vez de clicar e receber um erro.
   *
   * O principal vem da GUARDA (FASE 75 · fatia 4): ela já o resolveu para decidir
   * `event:update`, e resolver de novo aqui era a mesma transação de RLS duas vezes
   * por render — sem chance de dar resposta diferente.
   */

  /**
   * Quantas vagas estão RETIDAS esperando confirmação neste evento (FASE 34).
   *
   * Fica no topo porque é um número com prazo: cada dia sem confirmação é uma vaga
   * que a varredura vai devolver para a lista de espera — e o organizador precisa
   * saber disso ANTES, não depois de a fila se desfazer sozinha.
   */
  const pendingConfirmations = event.activities.reduce(
    (total, activity) => total + activity.pendingConfirmations,
    0,
  );

  /**
   * ───────────────────────────────────────────────────────────────────────────
   *  O PAINEL DE PRONTIDÃO E AS ÁREAS (FASE 53)
   * ───────────────────────────────────────────────────────────────────────────
   *  Os fatos vêm TODOS do que a tela já carregou: nenhuma consulta nova para
   *  dizer o que falta. E a lista de áreas é filtrada pela permissão da pessoa —
   *  o cartão esconde o que a tela por trás dele recusaria.
   */
  const areaContext = { tenantSlug, eventId: event.id, eventSlug: event.slug };

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  A CHAMADA DE TRABALHOS É OPCIONAL (FASE 68)
   * ─────────────────────────────────────────────────────────────────────────────
   *  Os dois fatos da chamada vêm da ENTIDADE da FASE 33 — chamadas publicadas e
   *  quantas delas não têm prazo —, e não mais do par `cfpOpensAt`/`cfpClosesAt`, que
   *  ninguém escrevia. Era isso que produzia o falso alarme: um evento com a janela
   *  preenchida e ZERO chamadas fazia o painel cobrar uma trilha e mandar o
   *  organizador para uma tela vazia.
   *
   *  O `usesCall` do evento OU a existência de chamada publicada ligam a cobrança: uma
   *  chamada publicada é, por si só, o evento dizendo que recebe trabalhos.
   */
  const usaChamada = event.usesCall || event.calls.published > 0;

  /**
   * O SELO DE CADA CARTÃO (FASE 54). As contagens vêm de uma leitura só; a fila de
   * confirmações entra do número que ESTA tela já calculou, para não haver duas
   * verdades sobre o mesmo fato. Se a leitura falhar, os cartões saem sem selo.
   */
  const contagensLidas = await getEventAreaCounts({ tenantId, eventId: event.id });
  const contagens = {
    ...(contagensLidas.ok ? contagensLidas.counts : EMPTY_EVENT_AREA_COUNTS),
    pendingConfirmations,
  };

  const moment = eventMoment({
    status: event.status,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    timezone: event.timezone,
    now: new Date(),
  });

  const pendencias = eventReadiness({
    moment,
    activitiesOutsidePeriod: event.activitiesOutsidePeriod,
    attendedCount: contagensLidas.ok ? contagensLidas.overview.attendedUsersCount : 0,
    certificateCount: contagens.certificates,
    status: event.status,
    activityCount: event.activityCount,
    registrationCount: event.registrationCount,
    trackCount: event.trackCount,
    pendingConfirmations,
    roomsWithoutCapacity: event.rooms.filter((room) => room.capacity === null).length,
    roomCount: event.rooms.length,
    usesCall: usaChamada,
    hasPublishedCall: event.calls.published > 0,
    hasPublishedScientificCall: event.calls.scientificPublished > 0,
    callWithoutDeadline: event.calls.withoutDeadline > 0,
    registrationHasDeadline: event.registrationClosesAt !== null,
  });

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   *  O CAMINHO DE PARTIDA (FASE 77 · fatia 1)
   * ═══════════════════════════════════════════════════════════════════════════
   *  Três fatias, os MESMOS fatos que a prontidão e o selo já carregaram: nenhuma
   *  consulta nova. O guia não é o painel — ele responde "por onde começo", e o
   *  painel responde "o que atrapalha agora" —, por isso os dois convivem na mesma
   *  seção sem que um corrija o outro.
   */
  const caminhoDePartida = eventLaunchPath({
    registrationHasDeadline: event.registrationClosesAt !== null,
    activityCount: event.activityCount,
    pagePublished: contagens.pagePublished,
    status: event.status,
  });

  /** O destino de cada passo é o cartão da área (F77); o guia só recebe o href. */
  const hrefsDaPartida = Object.fromEntries(
    caminhoDePartida.steps.map((step) => [
      step.id,
      findEventAreaByTestId(step.targetTestId)?.href(areaContext) ?? null,
    ]),
  ) as Record<EventLaunchStepId, string | null>;

  /**
   * O botão do último passo (F176): só no rascunho com os três passos dados, e só
   * para quem pode trocar o status — a mesma permissão de Dados do evento.
   */
  const podeAbrirInscricoes =
    canOpenRegistrationFromGuide(caminhoDePartida, event.status) &&
    can(principal, PERMISSIONS.EVENT_UPDATE, { scope: 'TENANT' });

  const overviewMetrics = contagensLidas.ok
    ? contagensLidas.overview
    : EMPTY_EVENT_OVERVIEW_DB_METRICS;

  const podeVerFinanceiro = can(principal, PERMISSIONS.SPONSOR_MANAGE, {
    scope: 'TENANT',
  });

  const overviewSummary = computeEventOverviewSummary({
    eventCapacity: event.capacity,
    eventConfirmedCount: event.registrationCount,
    activities: event.activities,
    areaCounts: contagens,
    overviewMetrics,
    pendingConfirmationsTotal: pendingConfirmations,
    canViewFinance: podeVerFinanceiro,
    readiness: {
      doneCount: caminhoDePartida.steps.filter((step) => step.state === 'DONE').length,
      totalCount: caminhoDePartida.steps.length,
      allReady: pendencias.length === 0,
    },
  });

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   *  A EXPORTAÇÃO DO EVENTO (FASE 77 · fatia 2)
   * ═══════════════════════════════════════════════════════════════════════════
   *  O painel da F49 existia inteiro e não tinha porta na raiz: quem queria os
   *  inscritos de UM evento saía da tela, ia ao diretório e escolhia no `<select>` —
   *  que esconde eventos em `DRAFT`. Aqui o recorte do evento já vem preenchido.
   *
   *  A LEITURA só acontece para quem pode exportar (`participant:read`): a raiz
   *  exige `event:update`, e as duas permissões não vêm juntas. Quem não tem a
   *  segunda não vê o painel e não paga a consulta.
   *
   *  A lista de recentes é filtrada pelo EVENTO (e não a da instituição): uma linha
   *  de "3 linhas · Ana" de outro evento faria o organizador achar que o arquivo
   *  dele já existe.
   */
  const podeExportarDados = canExportEventData(principal);

  let createdExport: ExportRecordView | null = null;
  let exportacoesRecentes: ExportRecordView[] = [];

  if (podeExportarDados) {
    /**
     * `?exportacao=` é consulta, não endereço: id malformado não pode derrubar a
     * tela (a régua da FASE 76) — aqui ele simplesmente não é um pedido.
     *
     * A janela de recentes é maior que a que a tela mostra (`limit: 30`) porque o
     * filtro pelo EVENTO acontece DEPOIS: pedir só as 5 últimas da instituição faria
     * a exportação deste evento sumir da lista assim que cinco outros eventos
     * exportassem. É a mesma janela que a tela de patrocínio usa.
     */
    const [recentesParticipantes, recentesPresencas, pedido] = await Promise.all([
      listRecentDataExports({ tenantId, kind: 'PARTICIPANTS_CSV', limit: 30 }),
      listRecentDataExports({ tenantId, kind: 'ATTENDANCES_CSV', limit: 30 }),
      exportacao && isUuid(exportacao)
        ? getDataExport({ tenantId, exportId: exportacao })
        : Promise.resolve(null),
    ]);

    createdExport = pedido && pedido.eventId === event.id ? pedido : null;
    exportacoesRecentes = [...recentesParticipantes, ...recentesPresencas]
      .filter((registro) => registro.eventId === event.id)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, RECENT_ON_EVENT_HOME);
  }

  const painelDeExportacao = (
    <EventExportPanel
      tenantSlug={tenantSlug}
      eventId={event.id}
      principal={principal}
      created={createdExport}
      recent={exportacoesRecentes}
      error={erro ?? null}
    />
  );

  const areasPermitidas = visibleEventAreas({
    allowed: (permission) =>
      can(principal, permission as (typeof PERMISSIONS)[keyof typeof PERMISSIONS], {
        scope: 'TENANT',
      }),
  });
  const areasAtivas = areasPermitidas.filter((area) =>
    isEventAreaEnabled(area.id, event.modules),
  );
  const disabledModulesCount = countDisabledEventModules(event.modules);
  const hiddenAreasCount = areasPermitidas.length - areasAtivas.length;
  const gruposDeAreas = orderGroupsForMoment(groupEventAreas(areasAtivas), moment);
  const atalhos = MOMENT_SHORTCUTS[moment].flatMap((id) => areasAtivas.filter((area) => area.id === id));

  /** O ícone de cada área: o domínio não conhece React, então o mapa vive aqui. */
  const AREA_ICONS: Record<string, LucideIcon> = {
    dados: Building2,
    formulario: ClipboardList,
    /** A API de leitura do evento (FASE 72): a chave é uma configuração, não um arquivo. */
    api: KeyRound,
    programacao: CalendarRange,
    salas: DoorOpen,
    chamadas: FileText,
    equipes: Users,
    financeiro: Landmark,
    pagina: Settings2,
    patrocinadores: Handshake,
    midiakit: Presentation,
    palestrantes: Mic,
    confirmacoes: BadgeCheck,
    demandas: ListChecks,
    sorteios: Trophy,
    crachas: IdCard,
    certificados: Award,
    reconhecimento: GraduationCap,
    pesquisa: MessageSquareHeart,
    publico: ExternalLink,
  };

  /**
   *  UM grupo de áreas: título, dica e os cartões. Virou função porque a ORDEM na tela
   *  não é mais a ordem dos grupos — as seções que se editam nesta tela (dados, salas,
   *  programação, reconhecimento) entram logo depois do grupo "Configurar", que é o
   *  grupo a que elas pertencem.
   *
   *  O painel de exportação morava DENTRO de "Operar" (parâmetro `extra`); desde a
   *  F183 ele fica recolhido no fim da raiz, e a função voltou a ter um parâmetro só.
   */
  const grupoDeAreas = (grupo: EventAreaGroupView) => (
        <section key={grupo.group} className="space-y-4" aria-labelledby={`areas-${grupo.group}`}>
          <SectionHeading title={grupo.label} description={grupo.hint} />

          {/**
            * F183: o cartão encolheu. No celular, duas colunas e só o nome + o selo — a
            * frase do propósito aparece a partir de `sm`. A raiz tinha 5.494 px a 375 px,
            * e quase metade era a mesma moldura repetida 21 vezes.
            */}
          <ul className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-3" data-testid={`event-areas-${grupo.group}`}>
            {grupo.areas.map((area) => {
              const Icone = AREA_ICONS[area.id] ?? Settings2;
              const selo = eventAreaMetric(area.id, contagens);

              return (
                <li key={area.id}>
                  <Link
                    href={area.href(areaContext)}
                    data-testid={area.legacyTestId ?? `event-area-${area.id}`}
                    target={area.publicView ? '_blank' : undefined}
                    rel={area.publicView ? 'noreferrer' : undefined}
                    className="block h-full"
                  >
                    <Card className="h-full transition-colors hover:border-primary/50">
                      <CardContent className="flex gap-2 p-3 sm:gap-3 sm:p-4">
                        <span className="hidden size-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary sm:flex">
                          <Icone className="size-5" aria-hidden />
                        </span>
                        <span className="min-w-0 space-y-1">
                          <span className="block text-sm font-medium text-foreground">
                            {area.label}
                            {area.publicView ? (
                              <ExternalLink className="ml-1 inline size-3.5 align-[-2px]" aria-hidden />
                            ) : null}
                          </span>
                          <span className="hidden text-xs text-muted-foreground sm:block">{area.purpose}</span>
                          {selo ? (
                            <span className="label-caps block pt-1" data-testid={`event-area-metric-${area.id}`}>
                              {selo}
                            </span>
                          ) : null}
                        </span>
                      </CardContent>
                    </Card>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
  );

  return (
    <main className="max-w-5xl space-y-8">
      {/**
        * ─────────────────────────────────────────────────────────────────────────
        *  A MESMA RÉGUA DA PÁGINA PÚBLICA (FASE 68 · fatia 4)
        * ─────────────────────────────────────────────────────────────────────────
        *  Aqui havia `toLocaleDateString('pt-BR')` colado dos DOIS lados, e isso
        *  produzia dois defeitos de uma vez: um evento de um dia virava "05/11/2026
        *  a 05/11/2026" (duas vezes a mesma data), e a conversão usava o fuso do
        *  PROCESSO — a família de defeito que já foi consertada duas vezes nesta
        *  casa. `formatEventPeriod` trata o mesmo dia e formata no fuso do EVENTO,
        *  que é o que a programação e a vitrine já usam.
        */}
      <PageHeader
        title={event.title}
        eyebrow={TENANT_NAV_GROUPS.operacao}
        description={
          <>
            {formatEventPeriod(event, event.timezone)} ·{' '}
            {pluralPt(event.registrationCount, 'inscrição', 'inscrições')} ·{' '}
            {pluralPt(event.activityCount, 'atividade', 'atividades')} ·{' '}
            {pluralPt(event.trackCount, 'trilha', 'trilhas')}
          </>
        }
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          { label: event.title },
        ]}
        actions={
          <Link
            href={tenantPath(tenantSlug, `/administracao/eventos/${event.id}/dados#modulos`)}
            data-testid="event-header-manage-modules"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
          >
            <Settings2 className="size-3.5 text-primary" aria-hidden />
            Gerenciar módulos
            {disabledModulesCount > 0 ? (
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                {disabledModulesCount} oculto{disabledModulesCount === 1 ? '' : 's'}
              </span>
            ) : null}
          </Link>
        }
      />

      {createdNotice ? (
        <div
          role="status"
          data-testid="event-created-notice"
          className="flex items-center gap-2 rounded-lg border border-success/40 bg-success-soft px-4 py-3 text-sm font-medium text-success-strong"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden />
          <span>{createdNotice}</span>
        </div>
      ) : null}

      {/**
       * ═══════════════════════════════════════════════════════════════════════
       *  O QUE FALTA PARA ESTE EVENTO FICAR PRONTO (FASE 53)
       * ═══════════════════════════════════════════════════════════════════════
       *  A tela mostrava tudo o que EXISTE e nada sobre o que FALTA: quem organiza
       *  pela primeira vez não sabe que sala sem capacidade não limita vaga, nem que
       *  a chamada publicada sem prazo aceita proposta para sempre.
       *
       *  As regras vivem no domínio (`eventReadiness`) e o teste prova cada uma sem
       *  navegador — inclusive que um evento completo sai com a lista VAZIA, porque
       *  o painel precisa saber dizer "está tudo certo".
       */}
      <section className="space-y-4" aria-labelledby="prontidao" data-testid="event-readiness">
        <SectionHeading
          title={MOMENT_HEADING[moment].title}
          description={MOMENT_HEADING[moment].description}
        />

        {atalhos.length > 0 ? (
          <div className="flex flex-wrap gap-2" data-testid="event-moment-shortcuts">
            {atalhos.map((area) => (
              <Link
                key={area.id}
                href={area.href(areaContext)}
                className="rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-foreground hover:bg-surface-high"
              >
                {area.label}
              </Link>
            ))}
          </div>
        ) : null}

        {/**
         * ───────────────────────────────────────────────────────────────────────
         *  O CAMINHO DE PARTIDA (FASE 77 · fatia 1)
         * ───────────────────────────────────────────────────────────────────────
         *  Fica DENTRO da seção de prontidão, acima da lista — não é uma 6ª seção.
         *  A raiz tem 5 `<section>` no DOM e 17 cartões; uma seção nova entre a
         *  prontidão e o mapa empurraria os cartões de Configurar para baixo da
         *  dobra, e o organizador perderia justamente o atalho que o guia promete.
         *
         *  A lista é um `<ol>` de verdade e os números são TEXTO ("1.", "2.", "3."):
         *  leitor de tela anuncia a sequência sem depender de contador de CSS, e a
         *  tela funciona sem JavaScript (são links do servidor).
         */}
        {showsLaunchPath(moment, caminhoDePartida) ? (
          <EventLaunchGuide
            path={caminhoDePartida}
            hrefs={hrefsDaPartida}
            quickOpen={
              podeAbrirInscricoes ? { tenantSlug, eventId: event.id } : null
            }
          />
        ) : showsEventLiveBanner(moment, caminhoDePartida) ? (
          <div
            data-testid="event-live-banner"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success/40 bg-success-soft px-4 py-3 text-sm text-foreground"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="flex items-center gap-2 font-medium text-success-strong">
                <CheckCircle2 className="size-4 shrink-0" aria-hidden />
                Seu evento está no ar
              </p>
              <p className="text-xs text-muted-foreground">
                Os quatro passos de partida foram concluídos: página publicada e inscrições abertas ao público.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={tenantPath(tenantSlug, `/eventos/${event.slug}`)}
                target="_blank"
                rel="noreferrer"
                data-testid="event-live-public-link"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
              >
                Ver página pública
                <ExternalLink className="size-3.5" aria-hidden />
              </Link>
              <CopyButton
                value={`${publicBaseUrl()}${tenantPath(tenantSlug, `/eventos/${event.slug}`)}`}
                label="Copiar endereço"
                toastMessage="Endereço da página copiado."
                data-testid="event-live-copy-url"
              />
            </div>
          </div>
        ) : null}

        {pendencias.length === 0 ? (
          <p
            className="flex items-center gap-2 rounded-lg border border-success/30 bg-success-soft px-4 py-3 text-sm text-foreground"
            data-testid="event-readiness-ok"
          >
            <CheckCircle2 className="size-4 shrink-0 text-success-strong" aria-hidden />
            Tudo em ordem: não há pendência que atrapalhe este evento.
          </p>
        ) : (
          <ul className="space-y-2" data-testid="event-readiness-list">
            {pendencias.map((item) => {
              /**
               * A resolução do alvo é a MESMA do cartão e do caminho de partida
               * (`eventAreaTestId`), e não uma segunda regra escrita aqui: era essa
               * duplicação que deixava uma pendência apontar para um alvo morto.
               */
              const atalho = findEventAreaByTestId(item.targetTestId);
              const bloqueante = item.severity === 'BLOCKING';

              return (
                <li
                  key={item.id}
                  className="flex gap-3 rounded-lg border border-border bg-card px-4 py-3"
                  data-testid={`event-readiness-${item.id}`}
                >
                  <AlertTriangle
                    className={
                      bloqueante
                        ? 'mt-0.5 size-4 shrink-0 text-warning-strong'
                        : 'mt-0.5 size-4 shrink-0 text-muted-foreground'
                    }
                    aria-hidden
                  />
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-medium">
                      {atalho ? (
                        <Link href={atalho.href(areaContext)} className="underline underline-offset-4">
                          {item.title}
                        </Link>
                      ) : (
                        item.title
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">{item.detail}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Pendência primeiro, número depois: o gráfico informa, a pendência pede ação (F172). */}
      <EventOverviewKpis tenantSlug={tenantSlug} eventId={event.id} summary={overviewSummary} />

      {/**
       * ═══════════════════════════════════════════════════════════════════════
       *  AS ÁREAS DE GESTÃO, NOS QUATRO GRUPOS DO TRABALHO (FASE 53)
       * ═══════════════════════════════════════════════════════════════════════
       *  Substitui a faixa de links soltos: cada área é um cartão com ícone, o que se
       *  faz ali e — quando existe — a contagem. É o MESMO desenho da tela de
       *  administração da instituição, de propósito: quem aprendeu a ler um já sabe
       *  ler o outro.
       *
       *  Os `data-testid` da faixa antiga estão preservados nos cartões
       *  (`calls-link`, `landing-link`, `confirmations-link`…): os E2E de outras fases
       *  navegam por eles, e mudar aparência não é motivo para quebrar contrato.
       */}
      {/**
       * A ordem dos grupos é do MOMENTO (F172); o painel de exportação fecha "Operar", depois dos
       * cartões, para o mapa não se mover.
       */}
      {gruposDeAreas.map((grupo) => grupoDeAreas(grupo))}

      {/**
       * ═══════════════════════════════════════════════════════════════════════
       *  O QUE SE CONSULTA DE VEZ EM QUANDO FICA RECOLHIDO (FASE 183 · ADR-647)
       * ═══════════════════════════════════════════════════════════════════════
       *  O funil repetia os números de cima ("2 presentes · 67%") e o histórico de
       *  exportações ("baixado por… +7 downloads") morava no meio do grupo Operar. Os
       *  dois continuam na raiz — a exportação PRECISA ficar no evento, porque o
       *  diretório de Participantes esconde rascunho e a F77 existe para exportar o
       *  rascunho —, mas fechados no fim. Abrem sozinhos quando a tela volta de um
       *  pedido de exportação (`?exportacao=` ou `?erro=`).
       */}
      <details className="group rounded-xl border border-border bg-card" data-testid="event-charts-details">
        <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-foreground marker:hidden">
          Gráficos do evento
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            funil de participação, ocupação da programação e caixa
          </span>
        </summary>
        <div className="border-t border-border p-4">
          <EventOverviewCharts tenantSlug={tenantSlug} eventId={event.id} summary={overviewSummary} />
        </div>
      </details>

      {podeExportarDados ? (
        <details
          className="group rounded-xl border border-border bg-card"
          data-testid="event-export-details"
          open={Boolean(exportacao || erro)}
        >
          <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-foreground marker:hidden">
            Exportar inscritos e presenças (CSV)
          </summary>
          <div className="border-t border-border p-4">{painelDeExportacao}</div>
        </details>
      ) : null}

      {disabledModulesCount > 0 ? (
        <div
          data-testid="event-modules-hidden-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card/70 px-4 py-3 text-xs text-muted-foreground"
        >
          <span>
            <strong className="text-foreground">
              {pluralPt(disabledModulesCount, 'módulo opcional oculto', 'módulos opcionais ocultos')}
            </strong>
            {hiddenAreasCount > 0
              ? ` (${pluralPt(hiddenAreasCount, 'cartão oculto', 'cartões ocultos')} neste painel)`
              : ''}{' '}
            para manter a gestão focada.
          </span>
          <Link
            href={tenantPath(tenantSlug, `/administracao/eventos/${event.id}/dados#modulos`)}
            data-testid="event-modules-manage-link"
            className="font-medium text-brand underline underline-offset-4 hover:opacity-80"
          >
            Gerenciar módulos
          </Link>
        </div>
      ) : null}

    </main>
  );
}
