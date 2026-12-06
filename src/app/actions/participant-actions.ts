'use server';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Server Actions — Central do participante (FASE 32)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE ESTAS AÇÕES FAZEM
 *  ─────────────────────────────────────────────────────────────────────────────
 *  • `sendParticipantMessageAction` — o recado da instituição para uma ou várias
 *    pessoas (e-mail pelo outbox + mensagem na caixa de entrada delas);
 *  • `markMessageReadAction` — o participante abre o próprio recado.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  AS DUAS PORTAS TÊM PERMISSÕES DIFERENTES, E ISSO É O DESENHO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Quem ENVIA precisa de `participant:message` no escopo da INSTITUIÇÃO (a decisão da
 *  fase: a equipe do dia não fala em nome da instituição para a base inteira).
 *
 *  Quem LÊ o próprio recado não precisa de permissão de instituição nenhuma: a porta é
 *  a POSSE, conferida com o `userId` da SESSÃO contra o `userId` da mensagem — a mesma
 *  decisão do portal do palestrante (FASE 25). Por isso a caixa de entrada usa
 *  `registration:read:own`, que todo participante já tem, e o serviço recebe o
 *  `userId` do banco, nunca do formulário.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { revalidatePath } from 'next/cache';
import { readRequestMeta } from '@/lib/http/request-meta';
import { z } from 'zod';

import { guardAction, type ActionGuardState } from '@/lib/auth/guard-action';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import {
  markAllMessagesRead,
  markMessageRead,
  replyAsTeam,
  replyToParticipantMessage,
  sendParticipantMessage,
  setConversationResolved,
} from '@/lib/participants/message-service';
import { concordarPt } from '@/domain/shared/text-rules';

export type ParticipantActionState = ActionGuardState;

const messageSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  userIds: z.array(z.string().uuid()).min(1, 'Escolha ao menos um destinatário.'),
  subject: z.string().trim().min(3).max(140),
  body: z.string().trim().min(3).max(2000),
  eventId: z.string().uuid().optional(),
  /** Ausente = o padrão do serviço (individual aceita resposta, em massa não). */
  allowReplies: z.enum(['on', 'off']).optional(),
});

export async function sendParticipantMessageAction(
  _prev: ParticipantActionState | null,
  formData: FormData,
): Promise<ParticipantActionState> {
  const parsed = messageSchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    userIds: formData.getAll('userIds').filter((value): value is string => typeof value === 'string' && value.length > 0),
    subject: formData.get('subject'),
    body: formData.get('body'),
    eventId: (formData.get('eventId') as string) || undefined,
    /**
     * O formulário manda `allowReplies=off` num campo oculto e `on` na caixa marcada:
     * caixa desmarcada não vai no POST, e sem o oculto o servidor não saberia se a
     * pessoa desmarcou ou se o formulário nem tinha a opção.
     */
    allowReplies: formData.getAll('allowReplies').includes('on')
      ? 'on'
      : formData.getAll('allowReplies').includes('off')
        ? 'off'
        : undefined,
  });

  if (!parsed.success) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message:
        parsed.error.issues[0]?.message ??
        'Escreva o assunto e a mensagem antes de enviar.',
    };
  }

  const auth = await guardAction({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.PARTICIPANT_MESSAGE,
  });

  if (!auth.ok) return auth.state;

  /**
   * IP e agente do pedido entram na trilha: quem falou em nome da instituição com a
   * base inteira é informação que precisa sobreviver à sessão (mesmo padrão do
   * credenciamento, FASE 12).
   */
  const { ipAddress, userAgent } = await readRequestMeta();

  const result = await sendParticipantMessage({
    tenantId: auth.tenantId,
    tenantSlug: parsed.data.tenantSlug,
    actorId: auth.userId,
    userIds: parsed.data.userIds,
    subject: parsed.data.subject,
    body: parsed.data.body,
    eventId: parsed.data.eventId ?? null,
    allowReplies: parsed.data.allowReplies === undefined ? undefined : parsed.data.allowReplies === 'on',
    ipAddress,
    userAgent,
  });

  revalidatePath(tenantPath(parsed.data.tenantSlug, '/participantes'));
  revalidatePath(tenantPath(parsed.data.tenantSlug, '/administracao/comunicacao'));

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  /**
   * O RESULTADO DIZ O QUE ACONTECEU COM O E-MAIL, e não só "enviado".
   *
   * O recado está gravado para todo mundo (a caixa de entrada é nossa), e o e-mail
   * pode ter falhado para alguns. Esconder isso faria a instituição acreditar que
   * falou com 200 pessoas quando falou com 190.
   */
  const parts = [concordarPt(`${result.sent} recado(s) enviado(s)`)];

  if (result.queued > 0) parts.push(concordarPt(`${result.queued} e-mail(s) na fila`));
  if (result.failed > 0) parts.push(concordarPt(`${result.failed} e-mail(s) recusado(s) — o recado está na plataforma`));
  if (result.skipped > 0) parts.push(`${result.skipped} ficaram fora do lote`);

  return {
    ok: true,
    message: `${parts.join(' · ')}.`,
    data: {
      batchId: result.batchId,
      sent: result.sent,
      queued: result.queued,
      failed: result.failed,
      skipped: result.skipped,
      truncated: result.truncated,
      failures: result.recipients
        .filter((row) => !row.queued)
        .map((row) => `${row.name}: ${row.emailError ?? 'falha no envio'}`),
    },
  };
}

const readSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  messageId: z.string().uuid(),
});

export async function markMessageReadAction(
  _prev: ParticipantActionState | null,
  formData: FormData,
): Promise<ParticipantActionState> {
  const parsed = readSchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    messageId: formData.get('messageId'),
  });

  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Mensagem inválida.' };
  }

  const auth = await guardAction({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.REGISTRATION_READ_OWN,
  });

  if (!auth.ok) return auth.state;

  const result = await markMessageRead({
    tenantId: auth.tenantId,
    /** A posse vem da SESSÃO: marcar a mensagem de outra pessoa é impossível aqui. */
    userId: auth.userId,
    messageId: parsed.data.messageId,
  });

  revalidatePath(tenantPath(parsed.data.tenantSlug, '/minhas-mensagens'));

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  return {
    ok: true,
    message: result.marked ? 'Mensagem marcada como lida.' : 'Esta mensagem não é sua (ou já estava lida).',
  };
}

/** "Marcar todas como lidas" da caixa — a posse vem da sessão, como na de um recado. */
export async function markAllMessagesReadAction(
  _prev: ParticipantActionState | null,
  formData: FormData,
): Promise<ParticipantActionState> {
  const slug = z.string().trim().min(1).max(63).safeParse(formData.get('tenantSlug'));
  if (!slug.success) return { ok: false, code: 'INVALID_INPUT', message: 'Instituição inválida.' };

  const auth = await guardAction({ tenantSlug: slug.data, permission: PERMISSIONS.REGISTRATION_READ_OWN });
  if (!auth.ok) return auth.state;

  const result = await markAllMessagesRead({ tenantId: auth.tenantId, userId: auth.userId });
  revalidatePath(tenantPath(slug.data, '/minhas-mensagens'));
  if (!result.ok) return { ok: false, code: result.code, message: result.message };

  return { ok: true, message: result.marked > 0 ? 'Tudo marcado como lido.' : 'Nada para marcar.' };
}

// ───────────────────────────────────────────────────────────────────────────────
//  A RESPOSTA DA PESSOA AO RECADO (FASE 56 · dívida E45)
// ───────────────────────────────────────────────────────────────────────────────
const replySchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  messageId: z.string().uuid(),
  body: z.string().trim().min(1).max(2000),
});

/**
 * A pessoa responde o recado que RECEBEU.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE A PERMISSÃO É A MESMA DE LER A PRÓPRIA INSCRIÇÃO
 * ─────────────────────────────────────────────────────────────────────────────
 *  Não há permissão de "responder recado": responder é ato de POSSE, e a posse vem da
 *  SESSÃO (`auth.userId`), conferida de novo no `where` do serviço. A permissão aqui é
 *  só a porta de entrada da área do participante — a mesma que a caixa de entrada já
 *  exige para ser lida. Inventar `participant:reply` criaria um papel que ninguém
 *  precisa ter para ler o que já é seu.
 */
export async function replyToParticipantMessageAction(
  _prev: ParticipantActionState | null,
  formData: FormData,
): Promise<ParticipantActionState> {
  const parsed = replySchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    messageId: formData.get('messageId'),
    body: formData.get('body'),
  });

  if (!parsed.success) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Escreva a sua resposta (até 2000 caracteres).',
    };
  }

  const auth = await guardAction({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.REGISTRATION_READ_OWN,
  });

  if (!auth.ok) return auth.state;

  const result = await replyToParticipantMessage({
    tenantId: auth.tenantId,
    userId: auth.userId,
    messageId: parsed.data.messageId,
    body: parsed.data.body,
    ipAddress: (await readRequestMeta()).ipAddress,
  });

  revalidatePath(tenantPath(parsed.data.tenantSlug, '/minhas-mensagens'));

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  return {
    ok: true,
    message: 'Resposta enviada. A organização é avisada e responde aqui mesmo.',
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  O LADO DA EQUIPE NA CONVERSA
// ───────────────────────────────────────────────────────────────────────────────
const teamReplySchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  messageId: z.string().uuid(),
  participantId: z.string().uuid(),
  body: z.string().trim().min(1).max(2000),
});

function revalidateConversation(tenantSlug: string, participantId: string) {
  revalidatePath(tenantPath(tenantSlug, `/participantes/${participantId}`));
  revalidatePath(tenantPath(tenantSlug, '/administracao/comunicacao'));
  revalidatePath(tenantPath(tenantSlug, '/minhas-mensagens'));
}

/** A equipe responde dentro da conversa (`participant:message`, como o recado). */
export async function replyAsTeamAction(
  _prev: ParticipantActionState | null,
  formData: FormData,
): Promise<ParticipantActionState> {
  const parsed = teamReplySchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    messageId: formData.get('messageId'),
    participantId: formData.get('participantId'),
    body: formData.get('body'),
  });
  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Escreva a resposta (até 2000 caracteres).' };
  }

  const auth = await guardAction({ tenantSlug: parsed.data.tenantSlug, permission: PERMISSIONS.PARTICIPANT_MESSAGE });
  if (!auth.ok) return auth.state;

  const result = await replyAsTeam({
    tenantId: auth.tenantId,
    tenantSlug: parsed.data.tenantSlug,
    actorId: auth.userId,
    messageId: parsed.data.messageId,
    body: parsed.data.body,
    ipAddress: (await readRequestMeta()).ipAddress,
  });
  revalidateConversation(parsed.data.tenantSlug, parsed.data.participantId);

  if (!result.ok) return { ok: false, code: result.code, message: result.message };

  return {
    ok: true,
    message: result.queued
      ? 'Resposta enviada: está na caixa da pessoa e o e-mail entrou na fila.'
      : 'Resposta enviada para a caixa da pessoa. O e-mail não saiu — ela vê ao abrir a plataforma.',
  };
}

const resolveSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  messageId: z.string().uuid(),
  participantId: z.string().uuid(),
  resolved: z.enum(['on', 'off']),
});

/** Marcar a conversa como resolvida — ou reabrir. */
export async function setConversationResolvedAction(
  _prev: ParticipantActionState | null,
  formData: FormData,
): Promise<ParticipantActionState> {
  const parsed = resolveSchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    messageId: formData.get('messageId'),
    participantId: formData.get('participantId'),
    resolved: formData.get('resolved'),
  });
  if (!parsed.success) return { ok: false, code: 'INVALID_INPUT', message: 'Conversa inválida.' };

  const auth = await guardAction({ tenantSlug: parsed.data.tenantSlug, permission: PERMISSIONS.PARTICIPANT_MESSAGE });
  if (!auth.ok) return auth.state;

  const resolved = parsed.data.resolved === 'on';
  const result = await setConversationResolved({
    tenantId: auth.tenantId,
    actorId: auth.userId,
    messageId: parsed.data.messageId,
    resolved,
    ipAddress: (await readRequestMeta()).ipAddress,
  });
  revalidateConversation(parsed.data.tenantSlug, parsed.data.participantId);

  if (!result.ok) return { ok: false, code: result.code, message: result.message };

  return {
    ok: true,
    message: !result.changed
      ? 'A conversa já estava assim.'
      : resolved
        ? 'Conversa marcada como resolvida. A pessoa não pode mais responder.'
        : 'Conversa reaberta.',
  };
}
