import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { AlertTriangle, History, KeyRound, ShieldCheck, Trophy } from 'lucide-react';

import { requireEventPage } from '@/lib/auth/guard-page';
import { requireUuidParam } from '@/lib/validation/id';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { formatDateTimePtBr } from '@/domain/shared/date-format';
import { RAFFLE_SCOPE_LABELS } from '@/domain/raffles/raffle-rules';
import { lastDrawnRound, pendingRound } from '@/domain/raffles/round-rules';
import { newRaffleFormStartsOpen, stageLinksOutsideHistory } from '@/domain/raffles/raffle-screen-rules';
import {
  describeRaffleHistoryFilter,
  parseRaffleHistoryFilter,
  raffleFilterIsActive,
} from '@/domain/raffles/stage-rules';
import { getAdminEvent } from '@/lib/admin/catalog-service';
import { listRaffles, listStageRaffles } from '@/lib/raffles/raffle-read-service';
import { seedVaultStatus } from '@/lib/raffles/seed-vault';
import {
  raffleAuditPath,
  raffleAuditUrl,
  raffleStagePath,
  raffleStageUrl,
} from '@/lib/raffles/stage-links';
import { withTenant } from '@/lib/db/tenant-client';
import { RaffleConsole } from '@/components/raffles/raffle-console';
import { RaffleHistory } from '@/components/raffles/raffle-history';
import { NewRaffleDisclosure } from '@/components/raffles/new-raffle-disclosure';
import { StageLinkPanel, type StageLinkRaffle } from '@/components/raffles/stage-link-panel';
import {
  cancelRaffleAction,
  createAndDrawRaffleAction,
  createRaffleForStageAction,
  drawRaffleAction,
  drawRoundAction,
  markPrizeDeliveredAction,
  prepareRoundAction,
  previewRaffleAction,
  reversePrizeDeliveryAction,
  setRaffleVisibilityAction,
  updateRoundAnnouncementAction,
} from '@/app/actions/raffle-actions';
import {
  drawReplacementAction,
  markWinnerAbsentAction,
  undoWinnerAbsenceAction,
} from '@/app/actions/raffle-absence-actions';
import { setBigscreenVisibilityAction } from '@/app/actions/bigscreen-actions';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';

export const metadata = { title: 'Sorteios' };
export const dynamic = 'force-dynamic';

/**
 * Sorteios do evento.
 *
 * A tela reúne o que o organizador precisa no palco: **conferir** quem concorre (com
 * a contagem se atualizando ao vivo enquanto o credenciamento acontece), **sortear**
 * com revelação, **entregar** o prêmio pelo balcão — inclusive DESFAZENDO um registro
 * errado — e **provar** depois como foi apurado (hash, compromisso da semente e
 * trilha). A partir da FASE 22 o histórico é filtrável e a situação do cofre de
 * sementes aparece aqui, porque é nesta tela que alguém descobre que o cofre não está
 * configurado.
 */
export default async function RafflesPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; eventId: string }>;
  searchParams: Promise<{
    pagina?: string;
    situacao?: string;
    de?: string;
    ate?: string;
  }>;
}) {
  const resolvedParams = await params;
  const eventId = requireUuidParam(resolvedParams, 'eventId');
  const { tenantSlug } = resolvedParams;
  const { pagina, situacao, de, ate } = await searchParams;

  const { tenantId } = await requireEventPage({
    tenantSlug,
    eventId,
    permission: PERMISSIONS.EVENT_MANAGE,
    fallbackPath: '/administracao/eventos',
  });

  const event = await getAdminEvent(tenantId, eventId);
  if (!event) notFound();

  /**
   * O fuso vem do EVENTO, não do processo (armadilha 38): o filtro por data é o dia
   * em que a instituição viveu o sorteio, e o servidor roda em UTC.
   */
  const filterResult = parseRaffleHistoryFilter({
    status: situacao,
    from: de,
    to: ate,
    timeZone: event.timezone,
  });

  const [rafflesResult, activities, sponsors, stageRaffleRows] = await Promise.all([
    listRaffles(tenantId, eventId, {
      page: Number(pagina ?? 1) || 1,
      filter: filterResult.ok ? filterResult.filter : undefined,
    }),
    withTenant(tenantId, (tx) =>
      tx.activity.findMany({
        where: { tenantId, eventId, deletedAt: null },
        orderBy: { startsAt: 'asc' },
        take: 200,
        select: { id: true, title: true, startsAt: true },
      }),
    ),
    /**
     * Os patrocinadores do evento alimentam o campo opcional "quem deu o prêmio"
     * (FASE 30). Vêm TODOS, inclusive os ocultos na página pública: quem deu o brinde
     * é escolha da organização, e o patrocinador oculto continua sendo patrocinador.
     */
    withTenant(tenantId, (tx) =>
      tx.sponsor.findMany({
        where: { tenantId, eventId },
        orderBy: { name: 'asc' },
        take: 100,
        select: { id: true, name: true },
      }),
    ),
    /** Os telões, sem o filtro e a paginação do histórico (ver `listStageRaffles`). */
    listStageRaffles(tenantId, eventId),
  ]);

  const raffles = rafflesResult.ok ? rafflesResult.raffles : [];
  const vault = seedVaultStatus();

  /**
   * O QR Code é gerado AQUI, no servidor: o projeto já usa `qrcode` nos certificados,
   * e um serviço externo de QR faria o endereço do evento sair para terceiros.
   */
  const stageLinks: StageLinkRaffle[] = await Promise.all(
    stageRaffleRows.map(async (row) => {
      const identifiers = { tenantSlug, eventSlug: event.slug, raffleId: row.id };
      const stageUrl = raffleStageUrl(identifiers);

      /**
       * A rodada em cartaz: a que está preparada (é ela que o telão anuncia antes da
       * apuração) ou, sem nenhuma pendente, a última apurada.
       */
      const headline = pendingRound(row.rounds) ?? lastDrawnRound(row.rounds);

      return {
        raffleId: row.id,
        title: row.title,
        status: row.status as StageLinkRaffle['status'],
        stagePath: raffleStagePath(identifiers),
        stageUrl,
        auditPath: raffleAuditPath(identifiers),
        auditUrl: raffleAuditUrl(identifiers),
        qrDataUrl: await QRCode.toDataURL(stageUrl, { margin: 1, width: 220 }),
        roundNumber: headline?.roundNumber ?? null,
        prizeTitle: headline?.prizeTitle ?? null,
        seedCommitment: headline?.seedCommitment ?? null,
        bigscreenVisible: row.bigscreenVisible,
      };
    }),
  );

  const filter = filterResult.ok ? filterResult.filter : null;
  const filterActive = filter !== null && raffleFilterIsActive(filter);

  /** O filtro serializado, para a paginação e para os links não o perderem. */
  const filterQuery = [
    situacao && situacao !== 'ALL' ? `situacao=${encodeURIComponent(situacao)}` : '',
    de ? `de=${encodeURIComponent(de)}` : '',
    ate ? `ate=${encodeURIComponent(ate)}` : '',
  ]
    .filter(Boolean)
    .map((part) => `&${part}`)
    .join('');

  return (
    <main className="mx-auto max-w-5xl space-y-8">
      <PageHeader
        title="Sorteios"
        eyebrow={TENANT_NAV_GROUPS.operacao}
        icon={<Trophy className="size-6 text-warning" aria-hidden />}
        description={
          <>
            Só concorre quem compareceu, conforme o credenciamento. Cada apuração é definitiva e pode ser
            conferida por qualquer pessoa na auditoria.
          </>
        }
        breadcrumbs={[
          { label: 'Painel', href: tenantPath(tenantSlug, '/dashboard') },
          { label: 'Administração', href: tenantPath(tenantSlug, '/administracao') },
          { label: 'Eventos', href: tenantPath(tenantSlug, '/administracao/eventos') },
          { label: event.title, href: tenantPath(tenantSlug, `/administracao/eventos/${eventId}`) },
          { label: 'Sorteios' },
        ]}
      />

      {activities.length === 0 ? (
        <p className="rounded-lg border border-warning/40 bg-warning-soft p-4 text-sm text-warning-strong">
          Este evento ainda não tem atividades cadastradas. O sorteio por atividade exige ao menos uma —
          e o sorteio por dia depende das datas das atividades.
        </p>
      ) : null}

      {/**
       * O filtro do histórico recusado (data invertida, situação inválida) precisa ser
       * DITO: sem isto, a tela mostraria a lista inteira e a pessoa acharia que o
       * filtro não funcionou.
       */}
      {filterResult.ok ? null : (
        <p
          className="rounded-lg border border-destructive/40 bg-destructive-soft p-3 text-sm text-destructive"
          data-testid="raffle-filter-error"
          role="alert"
        >
          {filterResult.message}
        </p>
      )}

      {/**
       * O cofre ausente ou com problema é AVISO, e aviso fica à vista — o resto da
       * explicação da auditoria desceu para o fim da página, recolhido (ADR-699).
       */}
      {!vault.configured || vault.problems.length > 0 ? (
        <p
          className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-warning-strong"
          data-testid="raffle-vault-warning"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {vault.configured
              ? vault.problems.join(' ')
              : 'O cofre de sementes não está configurado neste ambiente: o resultado continua auditável por hash, mas não é reproduzível por terceiros.'}
          </span>
        </p>
      ) : null}

      <NewRaffleDisclosure
        defaultOpen={newRaffleFormStartsOpen({
          totalRaffles: rafflesResult.ok ? rafflesResult.total : 0,
          filterActive,
        })}
      >
      <RaffleConsole
        tenantSlug={tenantSlug}
        eventId={eventId}
        activities={activities.map((activity) => ({
          id: activity.id,
          title: activity.title,
          startsAt: activity.startsAt.toISOString(),
        }))}
        sponsors={sponsors.map((sponsor) => ({ id: sponsor.id, name: sponsor.name }))}
        previewAction={previewRaffleAction}
        drawAction={createAndDrawRaffleAction}
        stageAction={createRaffleForStageAction}
      />
      </NewRaffleDisclosure>

      {/**
       * ── O TELÃO FICA NO CARTÃO DO SORTEIO (FASE 195 · ADR-698) ─────────────────────
       * A seção "Palco e auditoria" repetia cada sorteio do histórico com a outra metade
       * das ações. Agora o telão mora no cartão; à parte ficam só os telões que o filtro
       * ou a página esconderam — o endereço projetado nunca some (FASE 29).
       */}
      <StageLinkPanel
        raffles={stageLinksOutsideHistory(stageLinks, raffles.map((raffle) => raffle.id))}
        tenantSlug={tenantSlug}
        eventId={eventId}
        bigscreenAction={setBigscreenVisibilityAction}
      />

      <section className="space-y-4" aria-labelledby="historico">
        <h2 id="historico" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <History className="size-4" aria-hidden />
          Sorteios do evento
        </h2>

        <RaffleHistory
          tenantSlug={tenantSlug}
          eventId={eventId}
          sponsors={sponsors.map((sponsor) => ({ id: sponsor.id, name: sponsor.name }))}
          page={rafflesResult.ok ? rafflesResult.page : 1}
          totalPages={rafflesResult.ok ? rafflesResult.totalPages : 1}
          total={rafflesResult.ok ? rafflesResult.total : raffles.length}
          drawAction={drawRaffleAction}
          prepareAction={prepareRoundAction}
          drawRoundAction={drawRoundAction}
          updateRoundAction={updateRoundAnnouncementAction}
          cancelAction={cancelRaffleAction}
          deliverAction={markPrizeDeliveredAction}
          reverseAction={reversePrizeDeliveryAction}
          visibilityAction={setRaffleVisibilityAction}
          absenceActions={{
            mark: markWinnerAbsentAction,
            undo: undoWinnerAbsenceAction,
            replace: drawReplacementAction,
          }}
          filter={{
            status: situacao ?? 'ALL',
            from: de ?? '',
            to: ate ?? '',
            active: filterActive,
            description: filter ? describeRaffleHistoryFilter(filter) : '',
          }}
          filterQuery={filterQuery}
          stageLinks={stageLinks}
          bigscreenAction={setBigscreenVisibilityAction}
          raffles={raffles.map((raffle) => ({
            id: raffle.id,
            title: raffle.title,
            scopeLabel: RAFFLE_SCOPE_LABELS[raffle.scope],
            activityTitle: raffle.activityTitle,
            referenceDay: raffle.referenceDay,
            status: raffle.status,
            winnersCount: raffle.winnersCount,
            alternatesCount: raffle.alternatesCount,
            weightByMinutes: raffle.weightByMinutes,
            isPublic: raffle.isPublic,
            eligibleCount: raffle.eligibleCount,
            inspectedAttendances: raffle.inspectedAttendances,
            minAttendanceMinutes: raffle.minAttendanceMinutes,
            allowPriorEventWinners: raffle.allowPriorEventWinners,
            drawnAtLabel: raffle.drawnAt ? formatDateTimePtBr(raffle.drawnAt) : null,
            resultHash: raffle.resultHash,
            seedCommitment: raffle.seedCommitment,
            seedRevealed: raffle.seedRevealed,
            createdByName: raffle.createdByName,
            rounds: raffle.rounds.map((round) => ({
              id: round.id,
              roundNumber: round.roundNumber,
              state: round.state,
              prizeTitle: round.prizeTitle,
              prizeDescription: round.prizeDescription,
              sponsorName: round.sponsorName,
              winnersCount: round.winnersCount,
              alternatesCount: round.alternatesCount,
              eligibleCount: round.eligibleCount,
              resultHash: round.resultHash,
              poolHash: round.poolHash,
              seedCommitment: round.seedCommitment,
              seedRevealed: round.seedRevealed,
              drawnAtLabel: round.drawnAt ? formatDateTimePtBr(round.drawnAt) : null,
              openPrizes: round.openPrizes,
              replacesRoundNumber: round.replacesRoundNumber,
            })),
            winners: raffle.winners.map((winner) => ({
              id: winner.id,
              position: winner.position,
              roundNumber: winner.roundNumber,
              userId: winner.userId,
              userName: winner.userName,
              minutes: winner.minutes,
              kind: winner.kind,
              deliveredAtLabel: winner.deliveredAt ? formatDateTimePtBr(winner.deliveredAt) : null,
              deliveredByName: winner.deliveredByName,
              deliveryNote: winner.deliveryNote,
              situation: winner.situation,
              absentAtLabel: winner.absentAt ? formatDateTimePtBr(winner.absentAt) : null,
              absentByName: winner.absentByName,
            })),
          }))}
        />
      </section>

      {/**
       * ── COMO CONFERIR, RECOLHIDO (FASE 195 · ADR-699) ──────────────────────────────
       * O parágrafo antigo era `flex` com texto solto e um `<strong>` no meio: cada pedaço
       * virava uma coluna e a frase se partia em três. Agora o texto mora num bloco comum
       * dentro de um `<details>` — é para quem quer entender a prova, não para operar.
       */}
      <details
        className="rounded-lg border border-border bg-card p-4 text-xs text-muted-foreground"
        data-testid="raffle-audit-explainer"
      >
        <summary className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
          <ShieldCheck className="size-4 shrink-0" aria-hidden />
          Como qualquer pessoa confere um sorteio
        </summary>
        <div className="mt-3 space-y-3">
          <p>
            Cada apuração grava o hash SHA-256 do resultado (regras aplicadas + vencedores e suplentes na
            ordem sorteada) e entra na trilha de auditoria do painel. O compromisso da semente é publicado
            na <strong>criação</strong> do sorteio e a semente só é revelada na apuração: quem conferir
            recalcula o hash da semente, compara com o compromisso e reproduz o resultado com ela.
          </p>
          <p
            className="flex items-start gap-2"
            data-testid="raffle-vault-status"
            data-vault-configured={vault.configured ? 'true' : 'false'}
            data-vault-version={vault.currentVersion === null ? '' : String(vault.currentVersion)}
          >
            <KeyRound className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              Chave do cofre em uso: <strong>{vault.currentVersionLabel}</strong>
              {vault.versions.length > 0
                ? ` · versões disponíveis para abrir sementes antigas: ${vault.versions.join(', ')}`
                : ''}
              . Sorteios novos selam com a versão atual; abrir um selo antigo usa a versão gravada nele,
              então girar a chave não invalida compromisso publicado.
              {vault.problems.length > 0 ? (
                <span className="block pt-1 text-warning-strong" data-testid="raffle-vault-problems">
                  {vault.problems.join(' ')}
                </span>
              ) : null}
            </span>
          </p>
        </div>
      </details>
    </main>
  );
}
