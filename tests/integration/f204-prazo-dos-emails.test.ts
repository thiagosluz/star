/** FASE 204 — o conteúdo do e-mail sai no prazo; a linha, que impede o reenvio, fica. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { disconnectDb } from '../../src/lib/db/tenant-client';
import { closeEmailQueue } from '../../src/lib/communication/email-queue';
import {
  deliverEmail,
  listEmailMessages,
  queueEmail,
  retryEmailMessage,
} from '../../src/lib/communication/email-service';
import {
  countExpiredEmails,
  purgeEmailsOfClosedAccount,
  purgeExpiredEmails,
} from '../../src/lib/platform/email-retention-service';

const RUN = randomUUID().slice(0, 8);
const DAY = 86_400_000;
let tenantId: string;
let otherTenantId: string;
let userId: string;

const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

async function write(input: {
  tenantId?: string | null;
  days: number;
  status?: 'QUEUED' | 'SENT' | 'FAILED';
  to?: string;
  toUserId?: string;
  dedupeKey?: string;
}) {
  const { id } = await adminPrisma.emailMessage.create({
    data: {
      tenantId: input.tenantId === undefined ? tenantId : input.tenantId,
      to: input.to ?? `maria.souza.${RUN}@exemplo.test`,
      toUserId: input.toUserId,
      template: 'CARD_GRANTED',
      subject: `Assunto ${RUN}`,
      payload: { recipientName: 'Maria Souza' },
      html: '<p>Olá, Maria Souza</p>',
      text: 'Olá, Maria Souza',
      status: input.status ?? 'SENT',
      error: input.status === 'FAILED' ? 'recusado: maria.souza@exemplo.test' : null,
      dedupeKey: input.dedupeKey,
      createdAt: daysAgo(input.days),
    },
    select: { id: true },
  });
  return id;
}

const read = (id: string) => adminPrisma.emailMessage.findUniqueOrThrow({ where: { id } });

beforeAll(async () => {
  process.env.EMAIL_DRIVER = 'log';
  for (const label of ['a', 'b']) {
    const tenant = await adminPrisma.tenant.create({
      data: { name: `Prazo ${label} ${RUN}`, slug: `f204-${label}-${RUN}` },
      select: { id: true },
    });
    if (label === 'a') tenantId = tenant.id;
    else otherTenantId = tenant.id;
  }
  userId = randomUUID();
  await adminPrisma.user.create({ data: { id: userId, name: 'Conta F204', email: `f204.${RUN}@exemplo.test` } });
});

afterAll(async () => {
  await adminPrisma.emailMessage.deleteMany({ where: { subject: `Assunto ${RUN}` } });
  await adminPrisma.tenant.deleteMany({ where: { id: { in: [tenantId, otherTenantId] } } });
  await adminPrisma.user.deleteMany({ where: { id: userId } });
  await closeEmailQueue();
  await adminPrisma.$disconnect();
  await disconnectDb();
});

describe('prazo dos e-mails guardados', () => {
  it('apaga só o que venceu, e deixa assunto, situação, datas e chave do fato', async () => {
    const dedupeKey = `card-granted:f204:${RUN}`;
    const expired = await write({ days: 181, dedupeKey });
    const failed = await write({ days: 200, status: 'FAILED' });
    const waiting = await write({ days: 200, status: 'QUEUED' });
    const recent = await write({ days: 179 });
    const elsewhere = await write({ days: 400, tenantId: otherTenantId });

    expect(await countExpiredEmails({ days: 180, tenantId })).toBe(3);
    expect(await purgeExpiredEmails({ days: 180, tenantId })).toBe(3);
    expect(await purgeExpiredEmails({ days: 180, tenantId })).toBe(0);

    const row = await read(expired);
    expect(row).toMatchObject({
      html: '', text: '', payload: {}, to: 'm***@exemplo.test', subject: `Assunto ${RUN}`, status: 'SENT', dedupeKey,
    });
    expect(row.contentPurgedAt).not.toBeNull();
    // O motivo da falha cita o endereço; o que esperava na fila não tem mais o que entregar.
    expect(await read(failed)).toMatchObject({ status: 'FAILED', error: null });
    expect((await read(waiting)).status).toBe('SKIPPED');
    for (const id of [recent, elsewhere]) expect((await read(id)).text).toBe('Olá, Maria Souza');

    // O fato já comunicado não vira e-mail de novo, meses depois.
    const again = await queueEmail({
      tenantId, to: 'maria.souza@exemplo.test', template: 'CARD_GRANTED', dedupeKey, brandName: 'Prazo',
      payload: { recipientName: 'Maria', cardName: 'X', rarityLabel: 'Rara', reasonLabel: 'Y', albumUrl: 'http://localhost:3000/' },
    });
    expect(again).toMatchObject({ ok: true, duplicate: true });

    // Reenviar mandaria um e-mail em branco; e a tela recebe o motivo.
    expect(await retryEmailMessage({ tenantId, emailMessageId: failed })).toMatchObject({ ok: false });
    expect((await deliverEmail({ tenantId, emailMessageId: failed })).ok).toBe(false);
    const { rows } = await listEmailMessages({ tenantId });
    expect(rows.find((item) => item.id === failed)?.contentPurgedAt).toBeInstanceOf(Date);
  });

  it('conta encerrada não espera o prazo, e alcança a mensagem sem instituição', async () => {
    const email = `f204.${RUN}@exemplo.test`;
    const own = await write({ days: 1, toUserId: userId });
    const platform = await write({ days: 1, tenantId: null, to: email });
    const other = await write({ days: 1 });

    expect(await purgeEmailsOfClosedAccount({ userId, email })).toBe(2);
    for (const id of [own, platform]) expect((await read(id)).html).toBe('');
    expect((await read(other)).html).not.toBe('');
  });
});
