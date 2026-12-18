/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O SINO DE NOTIFICAÇÕES — leitura dos fatos já existentes (FASE 176)
 *
 *  Cinco fontes (a quinta, missão pronta para resgate, desde a F178), uma transação, sob RLS e filtradas pela POSSE: o `userId` vem
 *  da sessão (a action), nunca do cliente. Cada fonte traz os seus 10 fatos mais
 *  novos dentro da janela de 60 dias, e o domínio junta, ordena e conta
 *  (`notification-bell-rules.ts` explica por que 10 bastam para a contagem).
 *
 *  A RESPOSTA na conversa entra pelos dois lados: a da organização chega à pessoa
 *  como "a organização respondeu", e a da pessoa chega à EQUIPE (quem tem
 *  `participant:message`) enquanto ninguém da equipe a leu — lida, ela sai do sino e
 *  fica na aba Conversas.
 *
 *  O que fica de fora, de propósito:
 *    • a RESPOSTA da própria pessoa num recado (`direction = INBOUND`): ela não é
 *      notícia para quem a escreveu;
 *    • a decisão de PROPOSTA de chamada (`callId` não nulo): ela já chega como
 *      aviso na caixa de entrada (`proposal-decided-*`) — contá-la também pela
 *      submissão faria o mesmo fato tocar o sino duas vezes;
 *    • certificado revogado e carta de modelo excluído: o sino não anuncia o que a
 *      tela de destino não mostraria.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { listClaimableMissions } from '@/lib/gamification/claimable-missions';
import { readTenant } from '@/lib/db/read-batch';
import { withTenant } from '@/lib/db/tenant-client';
import { logger } from '@/lib/observability/logger';
import {
  DECIDED_SUBMISSION_STATUSES,
  NOTIFICATION_SOURCE_LIMIT,
  classifyMessageKind,
  countNewNotifications,
  decisionTitle,
  isNewNotification,
  mergeNotificationFeed,
  missionReadyTitle,
  replyNotificationTitle,
  notificationWindowStart,
  type NotificationItem,
} from '@/domain/communication/notification-bell-rules';

export type NotificationFeedResult =
  | { ok: true; newCount: number; items: (NotificationItem & { isNew: boolean })[]; seenAt: Date | null }
  | { ok: false; code: 'INTERNAL'; message: string };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function readNotificationFeed(input: {
  tenantId: string;
  userId: string;
  /** Quem pode responder aos participantes também é avisado das respostas deles. */
  includeTeamReplies?: boolean;
  now?: Date;
}): Promise<NotificationFeedResult> {
  const now = input.now ?? new Date();
  const since = notificationWindowStart(now);
  const take = NOTIFICATION_SOURCE_LIMIT;
  const { tenantId, userId } = input;

  try {
    return await readTenant(tenantId, async (tx) => {
      const [profile, messages, cards, certificates, decisions, missions, teamReplies] = await Promise.all([
        tx.userTenantProfile.findFirst({
          where: { tenantId, userId },
          select: { notificationsSeenAt: true },
        }),
        tx.participantMessage.findMany({
          where: { tenantId, userId, direction: 'OUTBOUND', sentAt: { gte: since } },
          orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
          take,
          select: {
            id: true,
            subject: true,
            dedupeKey: true,
            sentAt: true,
            parentId: true,
            event: { select: { title: true } },
          },
        }),
        tx.userCard.findMany({
          where: { tenantId, userId, grantedAt: { gte: since }, cardTemplate: { deletedAt: null } },
          orderBy: [{ grantedAt: 'desc' }, { id: 'desc' }],
          take,
          select: {
            id: true,
            grantedAt: true,
            toReveal: true,
            cardTemplate: { select: { name: true, slug: true } },
          },
        }),
        tx.certificate.findMany({
          where: { tenantId, userId, status: 'ISSUED', revokedAt: null, issuedAt: { gte: since } },
          orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
          take,
          select: { id: true, issuedAt: true, title: true, event: { select: { title: true } } },
        }),
        tx.submission.findMany({
          where: {
            tenantId,
            submittedById: userId,
            callId: null,
            deletedAt: null,
            status: { in: [...DECIDED_SUBMISSION_STATUSES] },
            decisionAt: { gte: since },
          },
          orderBy: [{ decisionAt: 'desc' }, { id: 'desc' }],
          take,
          select: { id: true, title: true, status: true, decisionAt: true },
        }),
        /**
         * Só o que ainda espera resgate (`COMPLETED`): resgatada sai do sino, e
         * missão apagada ou desligada não pede ação a ninguém.
         */
        /**
         * A régua de "pronta para resgatar" é a do painel e de Conquistas (F179 ·
         * ADR-629): a diária de ontem concluída não é mais resgatável e não chama.
         */
        listClaimableMissions(tx, { tenantId, userId, now }).then((rows) =>
          rows.filter((row) => (row.completedAt ?? now).getTime() >= since.getTime()).slice(0, take),
        ),
        input.includeTeamReplies
          ? tx.participantMessage.findMany({
              where: { tenantId, direction: 'INBOUND', readAt: null, sentAt: { gte: since } },
              orderBy: [{ sentAt: 'desc' }, { id: 'desc' }],
              take,
              select: {
                id: true,
                userId: true,
                parentId: true,
                sentAt: true,
                parent: { select: { subject: true } },
                user: { select: { name: true } },
              },
            })
          : Promise.resolve([]),
      ]);

      const sources: NotificationItem[][] = [
        messages.map((row) =>
          row.parentId
            ? {
                id: `recado:${row.id}`,
                kind: 'REPLY' as const,
                title: replyNotificationTitle({ audience: 'PARTICIPANT' }),
                detail: row.subject,
                path: `/minhas-mensagens#recado-${row.parentId}`,
                at: row.sentAt,
              }
            : {
                id: `recado:${row.id}`,
                kind: classifyMessageKind(row.dedupeKey),
                title: row.subject,
                detail: row.event?.title ?? null,
                path: '/minhas-mensagens',
                at: row.sentAt,
              },
        ),
        teamReplies.map((row) => ({
          id: `resposta:${row.id}`,
          kind: 'REPLY' as const,
          title: replyNotificationTitle({ audience: 'TEAM', personName: row.user.name }),
          detail: row.parent?.subject ?? null,
          path: `/participantes/${row.userId}#conversa-${row.parentId ?? row.id}`,
          at: row.sentAt,
        })),
        cards.map((row) => ({
          id: `carta:${row.id}`,
          kind: 'CARD' as const,
          title: `Você ganhou a carta ${row.cardTemplate.name}`,
          /**
           * Ainda não vista: o aviso leva ao ÁLBUM, que abre com a revelação em tela
           * cheia (Cartas · Fase 3). Depois de vista, leva à página da carta.
           */
          detail: row.toReveal > 0 ? 'Abra o álbum para revelar' : null,
          path: row.toReveal > 0 ? '/cartas' : `/cartas/${row.cardTemplate.slug}`,
          at: row.grantedAt,
        })),
        certificates.map((row) => ({
          id: `certificado:${row.id}`,
          kind: 'CERTIFICATE' as const,
          title: 'Seu certificado foi emitido',
          detail: row.event?.title ?? row.title,
          path: '/certificados',
          // O `where` exige `issuedAt`; o `??` só satisfaz o tipo.
          at: row.issuedAt ?? now,
        })),
        decisions.map((row) => ({
          id: `submissao:${row.id}`,
          kind: 'DECISION' as const,
          title: decisionTitle(row.status),
          detail: row.title,
          path: `/submissoes/${row.id}`,
          at: row.decisionAt ?? now,
        })),
        missions.map((row) => ({
          id: `missao:${row.progressId}`,
          kind: 'MISSION' as const,
          title: missionReadyTitle(row.name),
          detail: null,
          path: '/conquistas#missoes',
          at: row.completedAt ?? now,
        })),
      ];

      const seenAt = profile?.notificationsSeenAt ?? null;

      return {
        ok: true as const,
        newCount: countNewNotifications(sources, seenAt),
        items: mergeNotificationFeed(sources).map((item) => ({ ...item, isNew: isNewNotification(item, seenAt) })),
        seenAt,
      };
    });
  } catch (error) {
    logger.error(`[sino] falha ao ler as notificações: ${errorMessage(error)}`);

    return { ok: false, code: 'INTERNAL', message: 'Não foi possível carregar as notificações.' };
  }
}

/**
 * Abrir o sino avança o "visto até aqui".
 *
 * O `updateMany` condicional (`seenAt < now` ou nulo) é a decisão de concorrência:
 * duas abas abrindo o sino ao mesmo tempo nunca fazem o relógio voltar — a mais
 * lenta, com um `now` anterior, não acha linha para atualizar. E `0` linhas também
 * é a resposta para quem não tem vínculo: não há sino para marcar.
 */
export async function markNotificationsSeen(input: {
  tenantId: string;
  userId: string;
  now?: Date;
}): Promise<{ ok: true; marked: boolean } | { ok: false; code: 'INTERNAL'; message: string }> {
  const now = input.now ?? new Date();

  try {
    return await withTenant(input.tenantId, async (tx) => {
      const result = await tx.userTenantProfile.updateMany({
        where: {
          tenantId: input.tenantId,
          userId: input.userId,
          OR: [{ notificationsSeenAt: null }, { notificationsSeenAt: { lt: now } }],
        },
        data: { notificationsSeenAt: now },
      });

      return { ok: true as const, marked: result.count > 0 };
    });
  } catch (error) {
    logger.error(`[sino] falha ao marcar como visto: ${errorMessage(error)}`);

    return { ok: false, code: 'INTERNAL', message: 'Não foi possível atualizar o sino.' };
  }
}
