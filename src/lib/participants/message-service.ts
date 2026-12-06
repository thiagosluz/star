/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Recados ao participante (FASE 32)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A MENSAGEM É O FATO; O E-MAIL SAI DEPOIS
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O recado nasce em `participant_messages` (a caixa de entrada do participante) e
 *  o e-mail é ENFILEIRADO a partir dele, pelo outbox da FASE 15. A ordem importa:
 *
 *    • a comunicação interna não depende do provedor externo. Endereço inválido,
 *      fila fora do ar ou domínio não verificado (o caso do Resend hoje) fazem o
 *      e-mail falhar — e a pessoa continua vendo o recado na plataforma;
 *    • o `dedupeKey` do outbox é derivado do ID DA MENSAGEM (`messageDedupeKey`),
 *      então o reenvio do job é idempotente e dois recados com o mesmo assunto no
 *      mesmo dia continuam sendo dois fatos (a lição do `dedupeKey` da FASE 15:
 *      a chave carrega o FATO, não o momento).
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  NADA AQUI LANÇA (INVARIANTE 8)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Falha de e-mail é registrada e devolvida como número, nunca como exceção: quem
 *  clica em "Enviar" precisa saber quantos saíram e quantos não — e a mensagem
 *  gravada não pode ser desfeita por causa do provedor.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  ENVIO EM MASSA TEM TETO E DESTINATÁRIOS VERIFICADOS
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O lote é limitado (`MESSAGE_BATCH_LIMIT`) e cada destinatário é conferido contra
 *  a UNIÃO que define "participante da instituição" — um `userId` de fora não recebe
 *  nada e nem descobre que a instituição existe. O que passa do teto é REPORTADO
 *  (`truncated`), não silenciado.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { randomUUID } from 'node:crypto';

import { withTenant } from '@/lib/db/tenant-client';
import { errorMessage } from '@/lib/db/prisma-errors';
import { recordAudit } from '@/lib/admin/audit';
import { queueEmail } from '@/lib/communication/email-service';
import { tenantPath } from '@/domain/tenancy/resolution';
import {
  MESSAGE_BATCH_LIMIT,
  messageDedupeKey,
  validateMessage,
} from '@/domain/participants/participant-rules';
import {
  MAX_MESSAGE_BODY_LENGTH,
  awaitsTeam,
  conversationIdleAt,
  conversationState,
  defaultAllowReplies,
  lastParticipantReplyAt,
  participantCanReply,
  replyBodyProblem,
  replySubjectFor,
  teamCanReply,
  threadRootFor,
  type ConversationState,
  type ThreadDirection,
} from '@/domain/communication/message-thread-rules';
import type { ParticipantResult } from '@/lib/participants/participant-service';
import { logger } from '@/lib/observability/logger';
import { concordarPt } from '@/domain/shared/text-rules';

/** A união que define quem é participante da instituição (mesma do diretório). */
const RECIPIENT_UNION_SQL = `
  SELECT p."userId" AS "userId"
    FROM user_tenant_profiles p
   WHERE p."tenantId" = $1::uuid
     AND p."deletedAt" IS NULL
     AND p.status <> 'REMOVED'
  UNION
  SELECT r."userId" AS "userId"
    FROM registrations r
   WHERE r."tenantId" = $1::uuid
     AND r."deletedAt" IS NULL
`;

export interface SentMessageSummary {
  messageId: string;
  userId: string;
  name: string;
  email: string;
  /** `true` quando o e-mail entrou na fila (o recado já está na caixa de entrada). */
  queued: boolean;
  /** Motivo da falha de e-mail, quando houve (o recado continua gravado). */
  emailError: string | null;
}

export interface SendMessageOutcome {
  batchId: string;
  subject: string;
  sent: number;
  queued: number;
  failed: number;
  /** Quantos destinatários ficaram FORA do lote por causa do teto. */
  skipped: number;
  /** `true` quando o pedido alcançou mais gente do que o lote permite. */
  truncated: boolean;
  recipients: readonly SentMessageSummary[];
}

/**
 * Envia um recado para uma lista de pessoas.
 *
 * O `tenantSlug` entra só para montar o link da caixa de entrada no e-mail (o
 * endereço que a pessoa abre). Nada de autorização aqui: quem autoriza é a Server
 * Action (`participant:message`), antes de chamar.
 */
export async function sendParticipantMessage(input: {
  tenantId: string;
  tenantSlug: string;
  actorId: string;
  userIds: readonly string[];
  subject: unknown;
  body: unknown;
  eventId?: string | null;
  /**
   * O recado aceita resposta? Sem escolha explícita vale `defaultAllowReplies`: o
   * individual sim, o envio em massa não — um aviso para 300 pessoas não deveria
   * abrir 300 conversas sem a organização ter pedido.
   */
  allowReplies?: boolean;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<ParticipantResult<SendMessageOutcome>> {
  const draft = validateMessage({ subject: input.subject, body: input.body });

  if (!draft.ok) {
    return { ok: false, code: 'INVALID_INPUT', message: draft.message };
  }

  if (input.userIds.length === 0) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Escolha ao menos um destinatário.' };
  }

  const requested = [...new Set(input.userIds)];
  const batchId = randomUUID();

  try {
    const prepared = await withTenant(input.tenantId, async (tx) => {
      const [tenant, actor, valid] = await Promise.all([
        tx.tenant.findUniqueOrThrow({
          where: { id: input.tenantId },
          select: { name: true },
        }),
        tx.user.findUnique({ where: { id: input.actorId }, select: { name: true } }),
        tx.$queryRawUnsafe<{ userId: string }[]>(
          `SELECT "userId" FROM (${RECIPIENT_UNION_SQL}) AS people WHERE "userId" = ANY($2::uuid[])`,
          input.tenantId,
          requested,
        ),
      ]);

      const allowed = valid.map((row) => row.userId);
      const accepted = allowed.slice(0, MESSAGE_BATCH_LIMIT);

      if (accepted.length === 0) {
        return { empty: true as const };
      }

      const allowReplies = input.allowReplies ?? defaultAllowReplies(accepted.length);

      const people = await tx.user.findMany({
        where: { id: { in: accepted } },
        select: { id: true, name: true, email: true },
      });

      const event = input.eventId
        ? await tx.event.findFirst({
            where: { id: input.eventId, tenantId: input.tenantId, deletedAt: null },
            select: { title: true },
          })
        : null;

      /**
       * Os IDs nascem AQUI (e não no banco) porque a `dedupeKey` de cada mensagem
       * depende dele: sem o id antes do `createMany`, seria preciso gravar e depois
       * voltar para atualizar a chave — duas escritas para um fato.
       */
      const rows = people.map((person) => {
        const id = randomUUID();

        return {
          id,
          tenantId: input.tenantId,
          userId: person.id,
          eventId: input.eventId ?? null,
          subject: draft.subject,
          body: draft.body,
          dedupeKey: messageDedupeKey({ tenantId: input.tenantId, userId: person.id, messageId: id }),
          batchId,
          sentById: input.actorId,
          sentAt: new Date(),
          allowReplies,
        };
      });

      await tx.participantMessage.createMany({ data: rows });

      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorId,
          action: 'CREATE',
          entityType: 'participant_message',
          entityId: batchId,
          changes: {
            lote: { from: null, to: concordarPt(`${rows.length} recado(s)`) },
            assunto: { from: null, to: draft.subject },
            ...(event ? { evento: { from: null, to: event.title } } : {}),
          },
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent ?? null,
        },
        tx,
      );

      return {
        empty: false as const,
        tenantName: tenant.name,
        actorName: actor?.name ?? null,
        eventTitle: event?.title ?? null,
        rows,
        people,
        skipped: allowed.length - accepted.length,
        truncated: allowed.length > MESSAGE_BATCH_LIMIT,
      };
    });

    if (prepared.empty) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        message: 'Nenhum dos destinatários escolhidos participa desta instituição.',
      };
    }

    const inboxUrl = `${tenantPath(input.tenantSlug, '/minhas-mensagens')}`;
    const recipients: SentMessageSummary[] = [];

    /**
     * O e-mail sai DEPOIS do commit, uma pessoa por vez, e a falha de uma não impede
     * a próxima: o recado já está gravado para todas — o que pode variar é a entrega.
     */
    for (const row of prepared.rows) {
      const person = prepared.people.find((candidate) => candidate.id === row.userId);
      if (!person) continue;

      const queued = await queueEmail({
        tenantId: input.tenantId,
        to: person.email,
        toUserId: person.id,
        template: 'PARTICIPANT_MESSAGE',
        brandName: prepared.tenantName,
        dedupeKey: row.dedupeKey,
        createdById: input.actorId,
        payload: {
          recipientName: person.name,
          tenantName: prepared.tenantName,
          subject: draft.subject,
          body: draft.body,
          eventTitle: prepared.eventTitle,
          senderName: prepared.actorName,
          inboxUrl,
        },
      });

      recipients.push({
        messageId: row.id,
        userId: person.id,
        name: person.name,
        email: person.email,
        queued: queued.ok,
        emailError: queued.ok ? null : queued.message,
      });
    }

    return {
      ok: true,
      batchId,
      subject: draft.subject,
      sent: prepared.rows.length,
      queued: recipients.filter((row) => row.queued).length,
      failed: recipients.filter((row) => !row.queued).length,
      skipped: prepared.skipped,
      truncated: prepared.truncated,
      recipients,
    };
  } catch (error) {
    logger.error(`[participants] falha ao enviar recado: ${errorMessage(error)}`);

    return { ok: false, code: 'INTERNAL', message: 'Não foi possível enviar o recado.' };
  }
}

// ───────────────────────────────────────────────────────────────────────────────
//  A caixa de entrada do participante
// ───────────────────────────────────────────────────────────────────────────────
export interface InboxReply {
  id: string;
  body: string;
  sentAt: Date;
  /** Nome de quem escreveu (a própria pessoa ou alguém da equipe). */
  authorName: string;
  /** INBOUND = a própria pessoa; OUTBOUND = a organização respondendo na conversa. */
  direction: ThreadDirection;
  /** Só faz sentido nas mensagens da organização: a pessoa já leu? */
  readAt: Date | null;
}

export interface InboxMessage {
  id: string;
  subject: string;
  body: string;
  sentAt: Date;
  readAt: Date | null;
  eventId: string | null;
  eventTitle: string | null;
  sentByName: string | null;
  /**
   * As RESPOSTAS da pessoa (FASE 56 · dívida E45), em ordem. É o que torna a caixa de
   * entrada uma conversa: sem elas, quem respondeu não vê o que escreveu.
   */
  replies: InboxReply[];
  /** Aberta, resolvida, parada ou aviso — a pessoa só responde a conversa aberta. */
  state: ConversationState;
  closedAt: Date | null;
  /** Quando a conversa ABERTA se encerra sozinha (nulo fora de OPEN). */
  idleAt: Date | null;
  canReply: boolean;
  /** Há mensagem da organização ainda não lida (o recado ou uma resposta dela). */
  unread: boolean;
}

/**
 * As mensagens de UMA pessoa.
 *
 * A posse é o filtro: `userId` vem da sessão (nunca do formulário) e a consulta é
 * por ele. É a mesma decisão do portal do palestrante (FASE 25): a permissão abre a
 * porta, e a posse decide o que está atrás dela.
 */
export async function listOwnMessages(input: {
  tenantId: string;
  userId: string;
  limit?: number;
  now?: Date;
}): Promise<ParticipantResult<{ entries: InboxMessage[]; unread: number }>> {
  const now = input.now ?? new Date();
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const [rows, unread] = await Promise.all([
        tx.participantMessage.findMany({
          /**
           * Só os RECADOS na lista principal: as respostas da própria pessoa aparecem
           * DENTRO da conversa (`replies`). Sem o `parentId: null`, a resposta recém
           * escrita viraria uma segunda linha na caixa de entrada, com o mesmo assunto.
           */
          where: { tenantId: input.tenantId, userId: input.userId, parentId: null },
          orderBy: [{ sentAt: 'desc' }],
          take: Math.min(Math.max(1, input.limit ?? 50), 100),
          select: {
            id: true,
            subject: true,
            body: true,
            sentAt: true,
            readAt: true,
            eventId: true,
            event: { select: { title: true } },
            sentBy: { select: { name: true } },
            closedAt: true,
            allowReplies: true,
            /**
             * Os DOIS lados da conversa: a resposta da pessoa e a da equipe. Antes só a
             * da pessoa vinha — a equipe não tinha como responder dentro da conversa.
             */
            replies: {
              where: { tenantId: input.tenantId, userId: input.userId },
              orderBy: { sentAt: 'asc' },
              select: {
                id: true,
                body: true,
                sentAt: true,
                readAt: true,
                direction: true,
                sentBy: { select: { name: true } },
              },
            },
          },
        }),
        /**
         * O NÃO LIDO conta só o que a instituição mandou: a resposta da pessoa nasce com
         * `readAt` nulo (é a EQUIPE que ainda não leu), e contá-la aqui faria o próprio
         * autor da resposta ver "1 não lida" na sua caixa de entrada.
         */
        tx.participantMessage.count({
          where: {
            tenantId: input.tenantId,
            userId: input.userId,
            parentId: null,
            OR: [
              { readAt: null },
              { replies: { some: { direction: 'OUTBOUND', readAt: null } } },
            ],
          },
        }),
      ]);

      return {
        ok: true as const,
        entries: rows.map((row) => {
          const lastMessageAt = row.replies.at(-1)?.sentAt ?? row.sentAt;
          const state = conversationState({
            closedAt: row.closedAt,
            allowReplies: row.allowReplies,
            lastMessageAt,
            now,
          });

          return {
            id: row.id,
            subject: row.subject,
            body: row.body,
            sentAt: row.sentAt,
            readAt: row.readAt,
            eventId: row.eventId,
            eventTitle: row.event?.title ?? null,
            sentByName: row.sentBy?.name ?? null,
            replies: row.replies.map((reply) => ({
              id: reply.id,
              body: reply.body,
              sentAt: reply.sentAt,
              authorName: reply.sentBy?.name ?? (reply.direction === 'INBOUND' ? 'Você' : 'Organização'),
              direction: reply.direction,
              readAt: reply.readAt,
            })),
            state,
            closedAt: row.closedAt,
            idleAt: state === 'OPEN' ? conversationIdleAt(lastMessageAt) : null,
            canReply: participantCanReply(state),
            unread:
              row.readAt === null ||
              row.replies.some((reply) => reply.direction === 'OUTBOUND' && reply.readAt === null),
          };
        }),
        unread,
      };
    });
  } catch (error) {
    logger.error(`[participants] falha ao carregar a caixa de entrada: ${errorMessage(error)}`);

    return { ok: false, code: 'INTERNAL', message: 'Não foi possível carregar as suas mensagens.' };
  }
}

/**
 * Marca como LIDA — e só a própria.
 *
 * O `updateMany` com `userId` no filtro é a decisão de concorrência e de segurança em
 * uma linha só: marcar a mensagem de outra pessoa devolve `count = 0`, e `0` é a
 * resposta de negócio ("não é sua"), não um erro do sistema.
 */
export async function markMessageRead(input: {
  tenantId: string;
  userId: string;
  messageId: string;
}): Promise<ParticipantResult<{ marked: boolean }>> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const now = new Date();
      const result = await tx.participantMessage.updateMany({
        where: { id: input.messageId, tenantId: input.tenantId, userId: input.userId, readAt: null },
        data: { readAt: now },
      });
      /**
       * As respostas da organização na mesma conversa também são lidas: a pessoa
       * abriu a conversa inteira. As respostas DELA não — o `readAt` delas é o da
       * equipe, e marcá-lo aqui esconderia da equipe o que ela ainda não viu.
       */
      const replies = await tx.participantMessage.updateMany({
        where: {
          tenantId: input.tenantId,
          userId: input.userId,
          parentId: input.messageId,
          direction: 'OUTBOUND',
          readAt: null,
        },
        data: { readAt: now },
      });

      return { ok: true as const, marked: result.count + replies.count > 0 };
    });
  } catch (error) {
    logger.error(`[participants] falha ao marcar a mensagem como lida: ${errorMessage(error)}`);

    return { ok: false, code: 'INTERNAL', message: 'Não foi possível marcar a mensagem como lida.' };
  }
}

/**
 * Marca TODOS os recados da pessoa como lidos — com doze avisos novos, um clique
 * por recado é trabalho que a caixa não deveria pedir. Mesma regra de posse e o
 * mesmo cuidado de `markMessageRead`: só o que a ORGANIZAÇÃO escreveu (as respostas
 * da própria pessoa têm o `readAt` da equipe).
 */
export async function markAllMessagesRead(input: {
  tenantId: string;
  userId: string;
}): Promise<ParticipantResult<{ marked: number }>> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const result = await tx.participantMessage.updateMany({
        where: { tenantId: input.tenantId, userId: input.userId, direction: 'OUTBOUND', readAt: null },
        data: { readAt: new Date() },
      });
      return { ok: true as const, marked: result.count };
    });
  } catch (error) {
    logger.error(`[participants] falha ao marcar todas como lidas: ${errorMessage(error)}`);
    return { ok: false, code: 'INTERNAL', message: 'Não foi possível marcar as mensagens como lidas.' };
  }
}

// ───────────────────────────────────────────────────────────────────────────────
//  A RESPOSTA DA PESSOA (FASE 56 · dívida E45)
// ───────────────────────────────────────────────────────────────────────────────
export interface ConversationSummary {
  messageId: string;
  subject: string;
  sentAt: Date;
  sentByName: string | null;
  /** Quantas vezes a pessoa respondeu. Zero = a instituição falou e não ouviu. */
  replyCount: number;
  lastReplyAt: Date | null;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  A PESSOA RESPONDE O RECADO (FASE 56 · dívida E45)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE NÃO HÁ PERMISSÃO NOVA AQUI
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Responder é ato de POSSE, e só: o `userId` vem da sessão e a consulta é por ele. A
 *  pessoa responde o que RECEBEU — não há permissão de RBAC que faça sentido conceder
 *  ("responder os próprios recados" é o que qualquer conta pode fazer na própria caixa
 *  de entrada). É a mesma régua do `markMessageRead`.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A RESPOSTA APONTA PARA A RAIZ, E O ASSUNTO GANHA `Re:` UMA VEZ
 *  ─────────────────────────────────────────────────────────────────────────────
 *  `threadRootFor` decide o pai (a raiz, mesmo respondendo a uma resposta) e
 *  `replySubjectFor` cuida do prefixo. As duas regras são do DOMÍNIO porque a ficha da
 *  instituição lê a mesma conversa por outro caminho.
 *
 *  O `dedupeKey` carrega a raiz E um id novo: repetir o clique cria OUTRA resposta
 *  (dois fatos), e o mesmo `POST` reenviado pelo navegador não vira duas — o índice
 *  único da coluna é quem decide.
 */
export async function replyToParticipantMessage(input: {
  tenantId: string;
  userId: string;
  messageId: string;
  body: string;
  ipAddress?: string | null;
}): Promise<ParticipantResult<{ replyId: string; sentAt: Date }>> {
  const problem = replyBodyProblem(input.body);

  if (problem) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message:
        problem === 'EMPTY'
          ? 'Escreva a sua resposta antes de enviar.'
          : `A resposta passa do limite de ${MAX_MESSAGE_BODY_LENGTH} caracteres.`,
    };
  }

  try {
    return await withTenant(input.tenantId, async (tx) => {
      const message = await tx.participantMessage.findFirst({
        where: { id: input.messageId, tenantId: input.tenantId, userId: input.userId },
        select: { id: true, parentId: true, subject: true, eventId: true },
      });

      /** Não é da caixa de entrada desta pessoa (ou não existe) — a resposta é a mesma. */
      if (!message) {
        return {
          ok: false as const,
          code: 'NOT_FOUND' as const,
          message: 'Recado não encontrado na sua caixa de entrada.',
        };
      }

      const rootId = threadRootFor(message);

      /**
       * A conversa precisa estar ABERTA. A tela já esconde o campo, mas a regra mora
       * aqui: um formulário antigo aberto numa aba não pode reabrir o que a equipe
       * resolveu. `FOR UPDATE` na raiz serializa com o "resolver" da equipe.
       */
      const [root] = await tx.$queryRaw<{ closedAt: Date | null; allowReplies: boolean; sentAt: Date }[]>`
        SELECT "closedAt", "allowReplies", "sentAt" FROM participant_messages
         WHERE id = ${rootId}::uuid AND "tenantId" = ${input.tenantId}::uuid
         FOR UPDATE`;
      const last = await tx.participantMessage.findFirst({
        where: { tenantId: input.tenantId, parentId: rootId },
        orderBy: { sentAt: 'desc' },
        select: { sentAt: true },
      });
      const state = conversationState({
        closedAt: root?.closedAt ?? null,
        allowReplies: root?.allowReplies ?? true,
        lastMessageAt: last?.sentAt ?? root?.sentAt ?? new Date(),
        now: new Date(),
      });

      if (!participantCanReply(state)) {
        return {
          ok: false as const,
          code: 'CONVERSATION_CLOSED' as const,
          message:
            state === 'NO_REPLIES'
              ? 'Este recado é um aviso e não recebe respostas.'
              : 'Esta conversa foi encerrada. Se precisar, fale com a organização por um novo canal.',
        };
      }

      const reply = await tx.participantMessage.create({
        data: {
          tenantId: input.tenantId,
          userId: input.userId,
          eventId: message.eventId,
          subject: replySubjectFor(message.subject),
          body: input.body.trim(),
          direction: 'INBOUND',
          parentId: rootId,
          /** Quem escreveu é a própria pessoa — a equipe lê `sentBy` para saber quem falou. */
          sentById: input.userId,
          dedupeKey: `reply:${rootId}:${randomUUID()}`,
        },
        select: { id: true, sentAt: true },
      });

      await recordAudit({
        tenantId: input.tenantId,
        userId: input.userId,
        action: 'CREATE',
        entityType: 'participant_message',
        entityId: reply.id,
        changes: {
          direcao: { from: null, to: 'INBOUND' },
          conversa: { from: null, to: rootId },
        },
        ipAddress: input.ipAddress ?? null,
      });

      /** Quem responde leu: o recado e as respostas da organização saem de "não lida". */
      await tx.participantMessage.updateMany({
        where: {
          tenantId: input.tenantId,
          userId: input.userId,
          readAt: null,
          OR: [{ id: rootId }, { parentId: rootId, direction: 'OUTBOUND' }],
        },
        data: { readAt: reply.sentAt },
      });

      return { ok: true as const, replyId: reply.id, sentAt: reply.sentAt };
    });
  } catch (error) {
    logger.error(`[participants] falha ao responder o recado: ${errorMessage(error)}`);

    return {
      ok: false,
      code: 'INTERNAL',
      message: 'Não foi possível enviar a sua resposta. Tente de novo em instantes.',
    };
  }
}

/**
 * As conversas de UMA pessoa, com o indicador de resposta — a leitura da FICHA (E45).
 *
 * A permissão de quem organiza é conferida na PÁGINA (`participant:message`), como em
 * todo o resto: aqui a consulta é do vínculo, e a RLS garante que ela não atravessa a
 * instituição.
 */
export async function listParticipantConversations(input: {
  tenantId: string;
  userId: string;
  limit?: number;
}): Promise<ParticipantResult<{ conversations: ConversationSummary[] }>> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const rows = await tx.participantMessage.findMany({
        where: { tenantId: input.tenantId, userId: input.userId, parentId: null },
        orderBy: { sentAt: 'desc' },
        take: Math.min(Math.max(1, input.limit ?? 20), 50),
        select: {
          id: true,
          subject: true,
          sentAt: true,
          sentBy: { select: { name: true } },
          replies: {
            where: { direction: 'INBOUND' },
            orderBy: { sentAt: 'asc' },
            select: { id: true, direction: true, parentId: true, sentAt: true },
          },
        },
      });

      return {
        ok: true as const,
        conversations: rows.map((row) => ({
          messageId: row.id,
          subject: row.subject,
          sentAt: row.sentAt,
          sentByName: row.sentBy?.name ?? null,
          replyCount: row.replies.length,
          lastReplyAt: lastParticipantReplyAt(row.replies),
        })),
      };
    });
  } catch (error) {
    logger.error(`[participants] falha ao carregar as conversas: ${errorMessage(error)}`);

    return {
      ok: false,
      code: 'INTERNAL',
      message: 'Não foi possível carregar as conversas desta pessoa.',
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
//  O LADO DA EQUIPE: ler, responder e encerrar a conversa
// ═══════════════════════════════════════════════════════════════════════════════
//
//  A resposta da pessoa era gravada e NINGUÉM da equipe conseguia lê-la: a ficha só
//  contava "2 respostas". Aqui a conversa é lida inteira, a equipe responde DENTRO
//  dela (OUTBOUND com `parentId`, a mesma linha do recado) e pode marcá-la como
//  resolvida. A permissão (`participant:message`) é conferida na action/página.

export interface ConversationMessage {
  id: string;
  direction: ThreadDirection;
  body: string;
  sentAt: Date;
  authorName: string | null;
  /** INBOUND: a equipe já leu? OUTBOUND: a pessoa já leu? */
  readAt: Date | null;
  /** Mensagem da pessoa que a equipe ainda não tinha visto ao abrir a tela. */
  isNewForTeam: boolean;
  /** Situação do e-mail que levou a mensagem (só as da organização têm). */
  emailStatus: string | null;
}

export interface TeamConversation {
  id: string;
  userId: string;
  personName: string;
  subject: string;
  eventTitle: string | null;
  batchId: string | null;
  state: ConversationState;
  closedAt: Date | null;
  closedByName: string | null;
  idleAt: Date | null;
  awaitsTeam: boolean;
  lastMessageAt: Date;
  messages: ConversationMessage[];
  unreadForTeam: number;
}

type ConversationRow = {
  id: string;
  userId: string;
  subject: string;
  body: string;
  sentAt: Date;
  readAt: Date | null;
  batchId: string | null;
  dedupeKey: string;
  closedAt: Date | null;
  allowReplies: boolean;
  user: { name: string };
  event: { title: string } | null;
  sentBy: { name: string } | null;
  closedBy: { name: string } | null;
  replies: {
    id: string;
    body: string;
    sentAt: Date;
    readAt: Date | null;
    direction: ThreadDirection;
    dedupeKey: string;
    sentBy: { name: string } | null;
  }[];
};

const CONVERSATION_SELECT = {
  id: true,
  userId: true,
  subject: true,
  body: true,
  sentAt: true,
  readAt: true,
  batchId: true,
  dedupeKey: true,
  closedAt: true,
  allowReplies: true,
  user: { select: { name: true } },
  event: { select: { title: true } },
  sentBy: { select: { name: true } },
  closedBy: { select: { name: true } },
  replies: {
    orderBy: { sentAt: 'asc' as const },
    select: {
      id: true,
      body: true,
      sentAt: true,
      readAt: true,
      direction: true,
      dedupeKey: true,
      sentBy: { select: { name: true } },
    },
  },
} as const;

function toTeamConversation(row: ConversationRow, now: Date, emailStatus: Map<string, string>): TeamConversation {
  const last = row.replies.at(-1);
  const lastMessageAt = last?.sentAt ?? row.sentAt;
  const state = conversationState({
    closedAt: row.closedAt,
    allowReplies: row.allowReplies,
    lastMessageAt,
    now,
  });
  const messages: ConversationMessage[] = [
    {
      id: row.id,
      direction: 'OUTBOUND',
      body: row.body,
      sentAt: row.sentAt,
      authorName: row.sentBy?.name ?? null,
      readAt: row.readAt,
      isNewForTeam: false,
      emailStatus: emailStatus.get(row.dedupeKey) ?? null,
    },
    ...row.replies.map((reply) => ({
      id: reply.id,
      direction: reply.direction,
      body: reply.body,
      sentAt: reply.sentAt,
      authorName: reply.sentBy?.name ?? null,
      readAt: reply.readAt,
      isNewForTeam: reply.direction === 'INBOUND' && reply.readAt === null,
      emailStatus: reply.direction === 'OUTBOUND' ? (emailStatus.get(reply.dedupeKey) ?? null) : null,
    })),
  ];

  return {
    id: row.id,
    userId: row.userId,
    personName: row.user.name,
    subject: row.subject,
    eventTitle: row.event?.title ?? null,
    batchId: row.batchId,
    state,
    closedAt: row.closedAt,
    closedByName: row.closedBy?.name ?? null,
    idleAt: state === 'OPEN' ? conversationIdleAt(lastMessageAt) : null,
    awaitsTeam: awaitsTeam({ state, lastDirection: last?.direction ?? 'OUTBOUND' }),
    lastMessageAt,
    messages,
    unreadForTeam: messages.filter((message) => message.isNewForTeam).length,
  };
}

async function emailStatusByKey(
  tx: Parameters<Parameters<typeof withTenant>[1]>[0],
  tenantId: string,
  rows: readonly ConversationRow[],
): Promise<Map<string, string>> {
  const keys = rows.flatMap((row) => [row.dedupeKey, ...row.replies.map((reply) => reply.dedupeKey)]);
  if (keys.length === 0) return new Map();
  const emails = await tx.emailMessage.findMany({
    where: { tenantId, dedupeKey: { in: keys } },
    select: { dedupeKey: true, status: true },
  });
  return new Map(
    emails.flatMap((email) => (email.dedupeKey ? [[email.dedupeKey, email.status] as [string, string]] : [])),
  );
}

/**
 * As conversas de UMA pessoa, inteiras — a leitura da FICHA.
 *
 * Abrir a ficha é LER: as respostas da pessoa saem de "não lida pela equipe" no
 * mesmo ato. O retorno guarda o estado ANTERIOR (`isNewForTeam`), para a tela ainda
 * destacar o que era novo nesta abertura.
 */
export async function readParticipantConversations(input: {
  tenantId: string;
  userId: string;
  now?: Date;
  limit?: number;
}): Promise<ParticipantResult<{ conversations: TeamConversation[] }>> {
  const now = input.now ?? new Date();
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const rows = (await tx.participantMessage.findMany({
        where: { tenantId: input.tenantId, userId: input.userId, parentId: null },
        orderBy: { sentAt: 'desc' },
        take: Math.min(Math.max(1, input.limit ?? 30), 50),
        select: CONVERSATION_SELECT,
      })) as ConversationRow[];

      const emailStatus = await emailStatusByKey(tx, input.tenantId, rows);
      const conversations = rows
        .map((row) => toTeamConversation(row, now, emailStatus))
        .sort((a, b) => Number(b.awaitsTeam) - Number(a.awaitsTeam) || b.lastMessageAt.getTime() - a.lastMessageAt.getTime());

      await tx.participantMessage.updateMany({
        where: {
          tenantId: input.tenantId,
          userId: input.userId,
          direction: 'INBOUND',
          readAt: null,
        },
        data: { readAt: now },
      });

      return { ok: true as const, conversations };
    });
  } catch (error) {
    logger.error(`[participants] falha ao ler as conversas: ${errorMessage(error)}`);
    return { ok: false, code: 'INTERNAL', message: 'Não foi possível carregar as conversas desta pessoa.' };
  }
}

export type TeamInboxFilter = 'aguardando' | 'abertas' | 'encerradas';

/**
 * A caixa de conversas da EQUIPE: só conversa com resposta da pessoa (recado sem
 * resposta é envio, e já está na caixa de saída). Não marca nada como lido — quem lê
 * é a ficha, onde a conversa aparece inteira.
 */
export async function listTeamConversations(input: {
  tenantId: string;
  filter: TeamInboxFilter;
  now?: Date;
}): Promise<ParticipantResult<{ conversations: TeamConversation[]; counts: Record<TeamInboxFilter, number> }>> {
  const now = input.now ?? new Date();
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const rows = (await tx.participantMessage.findMany({
        where: {
          tenantId: input.tenantId,
          parentId: null,
          replies: { some: { direction: 'INBOUND' } },
        },
        orderBy: { sentAt: 'desc' },
        take: 200,
        select: CONVERSATION_SELECT,
      })) as ConversationRow[];

      const all = rows
        .map((row) => toTeamConversation(row, now, new Map()))
        .sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime());
      const groupOf = (conversation: TeamConversation): TeamInboxFilter =>
        conversation.awaitsTeam ? 'aguardando' : conversation.state === 'OPEN' ? 'abertas' : 'encerradas';
      const counts: Record<TeamInboxFilter, number> = { aguardando: 0, abertas: 0, encerradas: 0 };
      for (const conversation of all) counts[groupOf(conversation)] += 1;

      return {
        ok: true as const,
        conversations: all.filter((conversation) => groupOf(conversation) === input.filter),
        counts,
      };
    });
  } catch (error) {
    logger.error(`[participants] falha ao listar as conversas da equipe: ${errorMessage(error)}`);
    return { ok: false, code: 'INTERNAL', message: 'Não foi possível carregar as conversas.' };
  }
}

/**
 * A equipe responde DENTRO da conversa. A mensagem é OUTBOUND com `parentId` na raiz
 * e vai também por e-mail, como o recado: a pessoa pode não abrir a plataforma.
 */
export async function replyAsTeam(input: {
  tenantId: string;
  tenantSlug: string;
  actorId: string;
  messageId: string;
  body: string;
  ipAddress?: string | null;
}): Promise<ParticipantResult<{ replyId: string; queued: boolean }>> {
  const problem = replyBodyProblem(input.body);
  if (problem) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message:
        problem === 'EMPTY'
          ? 'Escreva a resposta antes de enviar.'
          : `A resposta passa do limite de ${MAX_MESSAGE_BODY_LENGTH} caracteres.`,
    };
  }

  try {
    const prepared = await withTenant(input.tenantId, async (tx) => {
      const message = await tx.participantMessage.findFirst({
        where: { id: input.messageId, tenantId: input.tenantId },
        select: { id: true, parentId: true },
      });
      if (!message) return { ok: false as const, code: 'NOT_FOUND' as const, message: 'Conversa não encontrada.' };

      const rootId = threadRootFor(message);
      const [root] = await tx.$queryRaw<{ closedAt: Date | null }[]>`
        SELECT "closedAt" FROM participant_messages
         WHERE id = ${rootId}::uuid AND "tenantId" = ${input.tenantId}::uuid
         FOR UPDATE`;
      const full = await tx.participantMessage.findFirstOrThrow({
        where: { id: rootId, tenantId: input.tenantId },
        select: {
          userId: true,
          subject: true,
          eventId: true,
          allowReplies: true,
          sentAt: true,
          user: { select: { name: true, email: true } },
          event: { select: { title: true } },
          tenant: { select: { name: true } },
        },
      });
      const state = conversationState({
        closedAt: root?.closedAt ?? null,
        allowReplies: full.allowReplies,
        lastMessageAt: full.sentAt,
        now: new Date(),
      });
      if (!teamCanReply(state)) {
        return {
          ok: false as const,
          code: 'CONVERSATION_CLOSED' as const,
          message: 'Esta conversa está marcada como resolvida. Reabra para responder.',
        };
      }

      const actor = await tx.user.findUnique({ where: { id: input.actorId }, select: { name: true } });
      const id = randomUUID();
      const dedupeKey = messageDedupeKey({ tenantId: input.tenantId, userId: full.userId, messageId: id });
      const reply = await tx.participantMessage.create({
        data: {
          id,
          tenantId: input.tenantId,
          userId: full.userId,
          eventId: full.eventId,
          subject: replySubjectFor(full.subject),
          body: input.body.trim(),
          direction: 'OUTBOUND',
          parentId: rootId,
          sentById: input.actorId,
          dedupeKey,
        },
        select: { id: true },
      });
      /** Responder é ler: as respostas da pessoa nesta conversa saem de "não lida". */
      await tx.participantMessage.updateMany({
        where: { tenantId: input.tenantId, parentId: rootId, direction: 'INBOUND', readAt: null },
        data: { readAt: new Date() },
      });
      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorId,
          action: 'CREATE',
          entityType: 'participant_message',
          entityId: reply.id,
          changes: { direcao: { from: null, to: 'OUTBOUND' }, conversa: { from: null, to: rootId } },
          ipAddress: input.ipAddress ?? null,
        },
        tx,
      );

      return {
        ok: true as const,
        replyId: reply.id,
        dedupeKey,
        person: full.user,
        userId: full.userId,
        subject: replySubjectFor(full.subject),
        eventTitle: full.event?.title ?? null,
        tenantName: full.tenant.name,
        actorName: actor?.name ?? null,
      };
    });

    if (!prepared.ok) return prepared;

    /** O e-mail sai depois do commit e nunca desfaz a mensagem (invariante 8). */
    const queued = await queueEmail({
      tenantId: input.tenantId,
      to: prepared.person.email,
      toUserId: prepared.userId,
      template: 'PARTICIPANT_MESSAGE',
      brandName: prepared.tenantName,
      dedupeKey: prepared.dedupeKey,
      createdById: input.actorId,
      payload: {
        recipientName: prepared.person.name,
        tenantName: prepared.tenantName,
        subject: prepared.subject,
        body: input.body.trim(),
        eventTitle: prepared.eventTitle,
        senderName: prepared.actorName,
        inboxUrl: tenantPath(input.tenantSlug, '/minhas-mensagens'),
      },
    });

    return { ok: true, replyId: prepared.replyId, queued: queued.ok };
  } catch (error) {
    logger.error(`[participants] falha ao responder como equipe: ${errorMessage(error)}`);
    return { ok: false, code: 'INTERNAL', message: 'Não foi possível enviar a resposta.' };
  }
}

/**
 * Resolver ou reabrir a conversa. A escrita é CONDICIONAL ao estado que a tela viu:
 * resolver o que já está resolvido devolve `changed = false`, não erro.
 */
export async function setConversationResolved(input: {
  tenantId: string;
  actorId: string;
  messageId: string;
  resolved: boolean;
  ipAddress?: string | null;
}): Promise<ParticipantResult<{ changed: boolean }>> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const result = await tx.participantMessage.updateMany({
        where: {
          id: input.messageId,
          tenantId: input.tenantId,
          parentId: null,
          closedAt: input.resolved ? null : { not: null },
        },
        data: input.resolved
          ? { closedAt: new Date(), closedById: input.actorId }
          : { closedAt: null, closedById: null },
      });
      if (result.count > 0) {
        await recordAudit(
          {
            tenantId: input.tenantId,
            userId: input.actorId,
            action: 'UPDATE',
            entityType: 'participant_message',
            entityId: input.messageId,
            changes: {
              conversa: input.resolved
                ? { from: 'aberta', to: 'resolvida' }
                : { from: 'resolvida', to: 'aberta' },
            },
            ipAddress: input.ipAddress ?? null,
          },
          tx,
        );
      }
      return { ok: true as const, changed: result.count > 0 };
    });
  } catch (error) {
    logger.error(`[participants] falha ao encerrar a conversa: ${errorMessage(error)}`);
    return { ok: false, code: 'INTERNAL', message: 'Não foi possível atualizar a conversa.' };
  }
}
