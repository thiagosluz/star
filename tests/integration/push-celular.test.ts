/**
 * INTEGRAÇÃO — Notificações no celular: registro do aparelho e a rotina que avisa.
 *
 * O Firebase é substituído por uma função: nada sai daqui. O resto é o banco de verdade.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { DELETE, POST } from '../../src/app/api/mobile/v1/aparelhos/route';
import { auth } from '../../src/lib/auth/auth';
import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { PushCredentialError, type PushOutcome, type sendPush } from '../../src/lib/platform/push/fcm-client';
import { runPushSweep } from '../../src/lib/platform/push/push-sweep';

const RUN = randomUUID().slice(0, 8);
const PASSWORD = 'senha-push-integracao-2026';
const ACCOUNT = JSON.stringify({ project_id: 'teste', client_email: 'a@b.c', private_key: 'x' });

interface Person {
  id: string;
  bearer: string;
}

let tenantId: string;
let ana: Person;
let bia: Person;

const deviceToken = (name: string) => `aparelho-${name}-${RUN}-${'x'.repeat(40)}`;

async function post(path: string, body: object): Promise<Response> {
  return auth.handler(
    new Request(`http://localhost:3000/api/auth/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
      body: JSON.stringify(body),
    }),
  );
}

async function signUp(name: string): Promise<Person> {
  const email = `push.${name}.${RUN}@exemplo.test`;
  await post('sign-up/email', { name, email, password: PASSWORD });
  const user = await adminPrisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
  const bearer = (await post('sign-in/email', { email, password: PASSWORD })).headers.get('set-auth-token');
  if (!bearer) throw new Error('login sem token');
  await withTenant(tenantId, (tx) =>
    tx.userTenantProfile.create({ data: { tenantId, userId: user.id, status: 'ACTIVE', kind: 'PARTICIPANT' } }),
  );

  return { id: user.id, bearer };
}

const call = (handler: typeof POST, person: Person | null, body: unknown) =>
  handler(
    new Request('http://localhost:3000/api/mobile/v1/aparelhos', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(person ? { authorization: `Bearer ${person.bearer}` } : {}),
      },
      body: JSON.stringify(body),
    }),
  );

const register = (person: Person, name: string) =>
  call(POST, person, { instalacao: deviceToken(name), plataforma: 'android' });

const message = (person: Person, subject = 'Assunto particular') =>
  withTenant(tenantId, (tx) =>
    tx.participantMessage.create({
      data: {
        tenantId,
        userId: person.id,
        subject,
        body: 'Corpo',
        dedupeKey: `push-${randomUUID()}`,
        sentAt: new Date(),
      },
    }),
  );

const sender = (outcome: PushOutcome = { status: 'SENT' }) => vi.fn<typeof sendPush>(async () => outcome);
const sweep = (send: typeof sendPush) => runPushSweep({ userIds: [ana.id, bia.id], send });

beforeAll(async () => {
  vi.stubEnv('FIREBASE_SERVICE_ACCOUNT', ACCOUNT);
  const tenant = await adminPrisma.tenant.create({
    data: { slug: `push-${RUN}`, name: `Push ${RUN}`, status: 'ACTIVE', plan: 'FREE', timezone: 'America/Bahia' },
    select: { id: true },
  });
  tenantId = tenant.id;
  ana = await signUp('ana');
  bia = await signUp('bia');
});

beforeEach(async () => {
  await adminPrisma.mobileDevice.deleteMany({ where: { userId: { in: [ana.id, bia.id] } } });
  await withTenant(tenantId, (tx) => tx.participantMessage.deleteMany({ where: { tenantId } }));
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { id: { in: [ana.id, bia.id] } } });
});

describe('registro do aparelho', () => {
  it('exige login e recusa corpo inválido', async () => {
    expect((await call(POST, null, { instalacao: deviceToken('a'), plataforma: 'android' })).status).toBe(401);
    expect((await call(POST, ana, { instalacao: 'curto', plataforma: 'android' })).status).toBe(400);
    expect((await call(POST, ana, { instalacao: deviceToken('a'), plataforma: 'windows' })).status).toBe(400);
  });

  it('repetir não duplica, nem ao mesmo tempo', async () => {
    const replies = await Promise.all(Array.from({ length: 5 }, () => register(ana, 'a')));
    expect(replies.map((reply) => reply.status)).toEqual([200, 200, 200, 200, 200]);
    expect(await adminPrisma.mobileDevice.count({ where: { userId: ana.id } })).toBe(1);
  });

  it('outra conta no mesmo celular toma o lugar da anterior', async () => {
    await register(ana, 'a');
    await register(bia, 'a');
    expect(await adminPrisma.mobileDevice.count({ where: { userId: ana.id } })).toBe(0);

    await message(ana);
    const send = sender();
    await sweep(send);
    expect(send).not.toHaveBeenCalled();
  });

  it('só o dono remove', async () => {
    await register(ana, 'a');
    const foreign = await (await call(DELETE, bia, { instalacao: deviceToken('a') })).json();
    expect(foreign.data).toEqual({ removido: false });
    const own = await (await call(DELETE, ana, { instalacao: deviceToken('a') })).json();
    expect(own.data).toEqual({ removido: true });
  });

  it('com o Firebase desligado, não guarda nada', async () => {
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT', '');
    const reply = await (await register(ana, 'a')).json();
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT', ACCOUNT);
    expect(reply.data).toEqual({ registrado: false });
    expect(await adminPrisma.mobileDevice.count({ where: { userId: ana.id } })).toBe(0);
  });

  it('a role de runtime não alcança os aparelhos', async () => {
    await expect(withTenant(tenantId, (tx) => tx.mobileDevice.findMany())).rejects.toThrow();
    await expect(withTenant(tenantId, (tx) => tx.pushDelivery.findMany())).rejects.toThrow();
  });
});

describe('a rotina que avisa', () => {
  it('avisa uma vez só, sem o conteúdo do recado', async () => {
    await register(ana, 'a');
    await message(ana);
    const send = sender();

    expect((await sweep(send)).sent).toBe(1);
    expect((await sweep(send)).sent).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0]).toMatchObject({ installationId: deviceToken('a'), tenantId });
    expect(JSON.stringify(send.mock.calls[0]?.[0])).not.toContain('particular');
  });

  it('duas passadas ao mesmo tempo não avisam duas vezes', async () => {
    await register(ana, 'a');
    await message(ana);
    const send = sender();
    await Promise.all([sweep(send), sweep(send), sweep(send)]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('o que é de antes do registro não toca', async () => {
    await message(ana);
    await register(ana, 'a');
    const send = sender();
    await sweep(send);
    expect(send).not.toHaveBeenCalled();
  });

  it('instabilidade tenta de novo na passada seguinte', async () => {
    await register(ana, 'a');
    await message(ana);
    expect(await sweep(sender({ status: 'RETRY', reason: 'UNAVAILABLE' }))).toMatchObject({ sent: 0, failures: 1 });
    expect((await sweep(sender())).sent).toBe(1);
  });

  it('aparelho que não existe mais sai da lista', async () => {
    await register(ana, 'a');
    await message(ana);
    expect((await sweep(sender({ status: 'UNREGISTERED' }))).removed).toBe(1);
    expect(await adminPrisma.mobileDevice.count({ where: { userId: ana.id } })).toBe(0);
  });

  it('credencial recusada derruba a rotina, e o aviso não se perde', async () => {
    await register(ana, 'a');
    await message(ana);
    const denied = vi.fn<typeof sendPush>(async () => {
      throw new PushCredentialError('recusada');
    });
    await expect(sweep(denied)).rejects.toBeInstanceOf(PushCredentialError);
    expect((await sweep(sender())).sent).toBe(1);
  });

  it('quem já abriu o sino não é avisado', async () => {
    await register(ana, 'a');
    await message(ana);
    const seen = (at: Date | null) =>
      withTenant(tenantId, (tx) =>
        tx.userTenantProfile.updateMany({ where: { tenantId, userId: ana.id }, data: { notificationsSeenAt: at } }),
      );
    await seen(new Date(Date.now() + 1_000));
    const send = sender();
    await sweep(send);
    await seen(null);
    expect(send).not.toHaveBeenCalled();
  });

  it('revogar a sessão apaga o aparelho', async () => {
    const carla = await signUp('carla');
    await register(carla, 'c');
    await adminPrisma.session.deleteMany({ where: { userId: carla.id } });
    expect(await adminPrisma.mobileDevice.count({ where: { userId: carla.id } })).toBe(0);
    await adminPrisma.user.deleteMany({ where: { id: carla.id } });
  });
});
