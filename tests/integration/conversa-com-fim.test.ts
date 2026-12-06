/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  TESTES DE INTEGRAÇÃO — A conversa do recado, dos dois lados, com fim
 *
 *  A régua (aberta, resolvida, parada, aviso) é pura e tem teste próprio. Aqui se
 *  prova o que depende do banco:
 *
 *    • a equipe LÊ a resposta da pessoa na ficha, e abrir marca como lida;
 *    • a equipe responde DENTRO da conversa (OUTBOUND na raiz, com e-mail na fila);
 *    • a pessoa vê a resposta da organização como não lida, e responder a marca;
 *    • resolvida, a pessoa recebe CONVERSATION_CLOSED; reaberta, volta a responder;
 *    • parada há mais de 14 dias, a pessoa não responde — sem rotina nenhuma;
 *    • o envio em massa nasce sem resposta, por padrão;
 *    • a aba Conversas separa aguardando, abertas e encerradas;
 *    • o sino da equipe avisa a resposta; o da pessoa, a da organização.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { readNotificationFeed } from '../../src/lib/communication/notification-feed-service';
import {
  listOwnMessages,
  listTeamConversations,
  markAllMessagesRead,
  readParticipantConversations,
  replyAsTeam,
  replyToParticipantMessage,
  sendParticipantMessage,
  setConversationResolved,
} from '../../src/lib/participants/message-service';

const RUN = randomUUID().slice(0, 8);
const DAY = 86_400_000;

let tenantId: string;
let tenantSlug: string;
let staffId: string;
let pessoaId: string;
let outraId: string;
let messageId: string;

async function createUser(label: string): Promise<string> {
  const id = randomUUID();
  await adminPrisma.user.create({
    data: { id, name: `Pessoa ${label} ${RUN}`, email: `conversa.${RUN}.${label.toLowerCase()}@example.test` },
  });
  return id;
}

async function rootOf(userId: string, subject: string): Promise<string> {
  const row = await withTenant(tenantId, (tx) =>
    tx.participantMessage.findFirst({ where: { tenantId, userId, parentId: null, subject }, select: { id: true } }),
  );
  if (!row) throw new Error('recado não gravado');
  return row.id;
}

beforeAll(async () => {
  tenantId = randomUUID();
  tenantSlug = `conversa-${RUN}`;
  await adminPrisma.tenant.create({ data: { id: tenantId, slug: tenantSlug, name: `Instituição ${RUN}` } });

  staffId = await createUser('Equipe');
  pessoaId = await createUser('Participante');
  outraId = await createUser('Outra');

  for (const userId of [staffId, pessoaId, outraId]) {
    await withTenant(tenantId, (tx) =>
      tx.userTenantProfile.create({
        data: { id: randomUUID(), tenantId, userId, status: 'ACTIVE', kind: 'PARTICIPANT', joinedAt: new Date() },
      }),
    );
  }

  const sent = await sendParticipantMessage({
    tenantId,
    tenantSlug,
    actorId: staffId,
    userIds: [pessoaId],
    subject: 'Retirada do kit',
    body: 'Você já retirou o kit?',
  });
  if (!sent.ok) throw new Error(sent.message);
  messageId = await rootOf(pessoaId, 'Retirada do kit');

  const reply = await replyToParticipantMessage({ tenantId, userId: pessoaId, messageId, body: 'Ainda não. Onde fica?' });
  if (!reply.ok) throw new Error(reply.message);
}, 120_000);

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { email: { contains: `.${RUN}.` } } });
});

describe('a equipe vê e responde a conversa', () => {
  it('o sino da equipe avisa a resposta enquanto ninguém a leu', async () => {
    const feed = await readNotificationFeed({ tenantId, userId: staffId, includeTeamReplies: true });
    expect(feed.ok).toBe(true);
    if (!feed.ok) return;
    const item = feed.items.find((row) => row.kind === 'REPLY');
    expect(item?.title).toBe(`Pessoa Participante ${RUN} respondeu`);
    expect(item?.path).toBe(`/participantes/${pessoaId}#conversa-${messageId}`);

    const semPermissao = await readNotificationFeed({ tenantId, userId: staffId });
    expect(semPermissao.ok && semPermissao.items.some((row) => row.kind === 'REPLY')).toBe(false);
  }, 60_000);

  it('a aba Conversas põe a conversa em "aguardando"', async () => {
    const result = await listTeamConversations({ tenantId, filter: 'aguardando' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.counts).toEqual({ aguardando: 1, abertas: 0, encerradas: 0 });
    expect(result.conversations[0]).toMatchObject({ id: messageId, userId: pessoaId, awaitsTeam: true, unreadForTeam: 1 });
  }, 60_000);

  it('a ficha mostra a resposta da pessoa como NOVA e marca como lida ao abrir', async () => {
    const first = await readParticipantConversations({ tenantId, userId: pessoaId });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const conversation = first.conversations.find((row) => row.id === messageId);
    expect(conversation?.messages.map((message) => message.direction)).toEqual(['OUTBOUND', 'INBOUND']);
    expect(conversation?.messages[1]).toMatchObject({ body: 'Ainda não. Onde fica?', isNewForTeam: true });

    const again = await readParticipantConversations({ tenantId, userId: pessoaId });
    expect(again.ok && again.conversations[0]?.messages[1]?.isNewForTeam).toBe(false);

    const feed = await readNotificationFeed({ tenantId, userId: staffId, includeTeamReplies: true });
    expect(feed.ok && feed.items.some((row) => row.kind === 'REPLY')).toBe(false);
  }, 60_000);

  it('a equipe responde dentro da conversa, com e-mail na fila e auditoria', async () => {
    const result = await replyAsTeam({
      tenantId,
      tenantSlug,
      actorId: staffId,
      messageId,
      body: 'Na secretaria, das 8h às 17h.',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const row = await withTenant(tenantId, (tx) =>
      tx.participantMessage.findUniqueOrThrow({
        where: { id: result.replyId },
        select: { direction: true, parentId: true, userId: true, dedupeKey: true },
      }),
    );
    expect(row).toMatchObject({ direction: 'OUTBOUND', parentId: messageId, userId: pessoaId });

    const email = await adminPrisma.emailMessage.findFirst({ where: { dedupeKey: row.dedupeKey } });
    expect(email?.template).toBe('PARTICIPANT_MESSAGE');

    const audit = await adminPrisma.auditLog.findFirst({
      where: { tenantId, entityType: 'participant_message', entityId: result.replyId },
    });
    expect(audit?.userId).toBe(staffId);

    const list = await listTeamConversations({ tenantId, filter: 'abertas' });
    expect(list.ok && list.counts).toEqual({ aguardando: 0, abertas: 1, encerradas: 0 });
  }, 60_000);

  it('a pessoa vê a resposta da organização como não lida, e o sino dela avisa', async () => {
    const inbox = await listOwnMessages({ tenantId, userId: pessoaId });
    expect(inbox.ok).toBe(true);
    if (!inbox.ok) return;
    const entry = inbox.entries.find((row) => row.id === messageId);
    expect(entry?.replies.map((reply) => reply.direction)).toEqual(['INBOUND', 'OUTBOUND']);
    expect(entry).toMatchObject({ unread: true, canReply: true, state: 'OPEN' });
    expect(inbox.unread).toBe(1);

    const feed = await readNotificationFeed({ tenantId, userId: pessoaId });
    const item = feed.ok ? feed.items.find((row) => row.kind === 'REPLY') : undefined;
    expect(item?.title).toBe('A organização respondeu ao seu recado');
    expect(item?.path).toBe(`/minhas-mensagens#recado-${messageId}`);
  }, 60_000);

  it('responder marca como lida a resposta da organização', async () => {
    const reply = await replyToParticipantMessage({ tenantId, userId: pessoaId, messageId, body: 'Obrigada!' });
    expect(reply.ok).toBe(true);

    const inbox = await listOwnMessages({ tenantId, userId: pessoaId });
    expect(inbox.ok && inbox.unread).toBe(0);
  }, 60_000);
});

describe('a conversa tem fim', () => {
  it('resolvida: a pessoa recebe CONVERSATION_CLOSED, a equipe precisa reabrir', async () => {
    const resolved = await setConversationResolved({ tenantId, actorId: staffId, messageId, resolved: true });
    expect(resolved.ok && resolved.changed).toBe(true);

    const again = await setConversationResolved({ tenantId, actorId: staffId, messageId, resolved: true });
    expect(again.ok && again.changed).toBe(false);

    const blocked = await replyToParticipantMessage({ tenantId, userId: pessoaId, messageId, body: 'Mais uma coisa' });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.code).toBe('CONVERSATION_CLOSED');

    const team = await replyAsTeam({ tenantId, tenantSlug, actorId: staffId, messageId, body: 'Oi' });
    expect(team.ok).toBe(false);
    if (!team.ok) expect(team.code).toBe('CONVERSATION_CLOSED');

    const inbox = await listOwnMessages({ tenantId, userId: pessoaId });
    const entry = inbox.ok ? inbox.entries.find((row) => row.id === messageId) : undefined;
    expect(entry).toMatchObject({ state: 'RESOLVED', canReply: false });

    const list = await listTeamConversations({ tenantId, filter: 'encerradas' });
    expect(list.ok && list.conversations.map((row) => row.id)).toEqual([messageId]);
  }, 60_000);

  it('reaberta, a pessoa volta a responder', async () => {
    const reopened = await setConversationResolved({ tenantId, actorId: staffId, messageId, resolved: false });
    expect(reopened.ok && reopened.changed).toBe(true);

    const reply = await replyToParticipantMessage({ tenantId, userId: pessoaId, messageId, body: 'Mais uma coisa' });
    expect(reply.ok).toBe(true);
  }, 60_000);

  it('parada há mais de 14 dias, a pessoa não responde — derivado na leitura', async () => {
    const later = new Date(Date.now() + 15 * DAY);
    const inbox = await listOwnMessages({ tenantId, userId: pessoaId, now: later });
    const entry = inbox.ok ? inbox.entries.find((row) => row.id === messageId) : undefined;
    expect(entry).toMatchObject({ state: 'IDLE', canReply: false });
  }, 60_000);

  it('o envio em massa nasce como aviso, e a pessoa não responde', async () => {
    const sent = await sendParticipantMessage({
      tenantId,
      tenantSlug,
      actorId: staffId,
      userIds: [pessoaId, outraId],
      subject: 'Aviso geral',
      body: 'A abertura começa às 9h.',
    });
    expect(sent.ok).toBe(true);

    const rootId = await rootOf(outraId, 'Aviso geral');
    const blocked = await replyToParticipantMessage({ tenantId, userId: outraId, messageId: rootId, body: 'Ok' });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.code).toBe('CONVERSATION_CLOSED');

    const inbox = await listOwnMessages({ tenantId, userId: outraId });
    const entry = inbox.ok ? inbox.entries.find((row) => row.id === rootId) : undefined;
    expect(entry).toMatchObject({ state: 'NO_REPLIES', canReply: false });
  }, 60_000);

  it('o envio em massa pode pedir resposta, quando a equipe marca', async () => {
    const sent = await sendParticipantMessage({
      tenantId,
      tenantSlug,
      actorId: staffId,
      userIds: [pessoaId, outraId],
      subject: 'Pesquisa rápida',
      body: 'Qual horário prefere?',
      allowReplies: true,
    });
    expect(sent.ok).toBe(true);

    const rootId = await rootOf(outraId, 'Pesquisa rápida');
    const reply = await replyToParticipantMessage({ tenantId, userId: outraId, messageId: rootId, body: 'Manhã' });
    expect(reply.ok).toBe(true);
  }, 60_000);

  it('"marcar todas como lidas" só toca o que a organização escreveu', async () => {
    const before = await listOwnMessages({ tenantId, userId: outraId });
    expect(before.ok && before.unread).toBeGreaterThan(0);

    const marked = await markAllMessagesRead({ tenantId, userId: outraId });
    expect(marked.ok && marked.marked).toBeGreaterThan(0);

    const after = await listOwnMessages({ tenantId, userId: outraId });
    expect(after.ok && after.unread).toBe(0);

    /** As respostas da própria pessoa continuam não lidas PARA A EQUIPE. */
    const inbound = await withTenant(tenantId, (tx) =>
      tx.participantMessage.count({ where: { tenantId, userId: outraId, direction: 'INBOUND', readAt: null } }),
    );
    expect(inbound).toBe(1);
  }, 60_000);
});
