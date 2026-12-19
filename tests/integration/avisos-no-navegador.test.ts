/**
 * INTEGRAÇÃO — Avisos no navegador: registro preso à sessão e a rotina que avisa.
 *
 * Os serviços de entrega são substituídos por funções: nada sai daqui.
 */
import { createECDH, randomBytes, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import {
  readBrowserAlertStatus,
  registerBrowser,
  registerDevice,
  removeBrowser,
} from '../../src/lib/platform/push/device-service';
import { PushCredentialError, type PushOutcome, type sendPush } from '../../src/lib/platform/push/fcm-client';
import { runPushSweep } from '../../src/lib/platform/push/push-sweep';
import type { sendWebPush } from '../../src/lib/platform/push/web-push-client';

const RUN = randomUUID().slice(0, 8);
const KEY = randomBytes(32).fill(7).toString('base64url');
const FIREBASE = JSON.stringify({ project_id: 'teste', client_email: 'a@b.c', private_key: 'x' });

interface Person {
  userId: string;
  sessionId: string;
}

let tenantId: string;
let ana: Person;
let bia: Person;

const subscription = (name: string) => {
  const keys = createECDH('prime256v1');

  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${name}-${RUN}`,
    p256dh: keys.generateKeys('base64url'),
    auth: randomBytes(16).toString('base64url'),
  };
};

async function createPerson(name: string): Promise<Person> {
  const user = await adminPrisma.user.create({
    data: { name, email: `navegador.${name}.${RUN}@exemplo.test` },
    select: { id: true },
  });
  const session = await adminPrisma.session.create({
    data: { userId: user.id, token: randomUUID(), expiresAt: new Date(Date.now() + 3_600_000) },
    select: { id: true },
  });
  await withTenant(tenantId, (tx) =>
    tx.userTenantProfile.create({ data: { tenantId, userId: user.id, status: 'ACTIVE', kind: 'PARTICIPANT' } }),
  );

  return { userId: user.id, sessionId: session.id };
}

const message = (person: Person) =>
  withTenant(tenantId, (tx) =>
    tx.participantMessage.create({
      data: {
        tenantId,
        userId: person.userId,
        subject: 'Assunto particular',
        body: 'Corpo',
        dedupeKey: `navegador-${randomUUID()}`,
        sentAt: new Date(),
      },
    }),
  );

const web = (outcome: PushOutcome = { status: 'SENT' }) => vi.fn<typeof sendWebPush>(async () => outcome);
const app = () => vi.fn<typeof sendPush>(async () => ({ status: 'SENT' }));
const sweep = (sendWeb: typeof sendWebPush, send: typeof sendPush = app()) =>
  runPushSweep({ userIds: [ana.userId, bia.userId], send, sendWeb });
const registerApp = (person: Person) =>
  registerDevice({ ...person, installationId: `celular-${person.userId}`, platform: 'android' });

beforeAll(async () => {
  vi.stubEnv('WEB_PUSH_PRIVATE_KEY', KEY);
  const tenant = await adminPrisma.tenant.create({
    data: { slug: `nav-${RUN}`, name: `Nav ${RUN}`, status: 'ACTIVE', plan: 'FREE', timezone: 'America/Bahia' },
    select: { id: true },
  });
  tenantId = tenant.id;
  ana = await createPerson('ana');
  bia = await createPerson('bia');
});

beforeEach(async () => {
  vi.stubEnv('FIREBASE_SERVICE_ACCOUNT', '');
  await adminPrisma.mobileDevice.deleteMany({ where: { userId: { in: [ana.userId, bia.userId] } } });
  await withTenant(tenantId, (tx) => tx.participantMessage.deleteMany({ where: { tenantId } }));
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { id: { in: [ana.userId, bia.userId] } } });
});

describe('registro do navegador', () => {
  it('liga, diz que está ligado e desliga', async () => {
    const sub = subscription('a');
    expect(await registerBrowser({ ...ana, subscription: sub })).toBe(true);
    expect(await registerBrowser({ ...ana, subscription: sub })).toBe(true);
    const read = () => readBrowserAlertStatus({ userId: ana.userId, endpoint: sub.endpoint });
    expect((await read()).on).toBe(true);

    expect(await removeBrowser({ userId: bia.userId, endpoint: sub.endpoint })).toBe(false);
    expect(await removeBrowser({ userId: ana.userId, endpoint: sub.endpoint })).toBe(true);
    expect((await read()).on).toBe(false);
  });

  it('recusa endereço que não é de navegador, e tudo com a chave desligada', async () => {
    const inside = { ...subscription('a'), endpoint: 'https://localhost:9000/x' };
    expect(await registerBrowser({ ...ana, subscription: inside })).toBe(false);

    vi.stubEnv('WEB_PUSH_PRIVATE_KEY', '');
    expect(await registerBrowser({ ...ana, subscription: subscription('a') })).toBe(false);
    expect((await readBrowserAlertStatus({ userId: ana.userId, endpoint: null })).publicKey).toBeNull();
    vi.stubEnv('WEB_PUSH_PRIVATE_KEY', KEY);
    expect(await adminPrisma.mobileDevice.count({ where: { userId: ana.userId } })).toBe(0);
  });

  it('outra conta no mesmo navegador apaga o registro da anterior', async () => {
    const sub = subscription('a');
    await registerBrowser({ ...ana, subscription: sub });
    const other = await readBrowserAlertStatus({ userId: bia.userId, endpoint: sub.endpoint });
    expect(other.on).toBe(false);
    expect(await adminPrisma.mobileDevice.count({ where: { userId: ana.userId } })).toBe(0);
  });

  it('sair da conta apaga o registro', async () => {
    const carla = await createPerson('carla');
    await registerBrowser({ ...carla, subscription: subscription('c') });
    await adminPrisma.session.deleteMany({ where: { id: carla.sessionId } });
    expect(await adminPrisma.mobileDevice.count({ where: { userId: carla.userId } })).toBe(0);
    await adminPrisma.user.deleteMany({ where: { id: carla.userId } });
  });
});

describe('a rotina que avisa', () => {
  it('avisa uma vez, com o caminho da página e sem o conteúdo', async () => {
    const sub = subscription('a');
    await registerBrowser({ ...ana, subscription: sub });
    await message(ana);
    const send = web();
    await Promise.all([sweep(send), sweep(send)]);
    await sweep(send);

    expect(send).toHaveBeenCalledTimes(1);
    const sent = send.mock.calls[0]![0];
    expect(sent.subscription).toEqual(sub);
    expect(sent.payload.url).toBe(`/t/nav-${RUN}/minhas-mensagens`);
    expect(JSON.stringify(sent.payload)).not.toContain('particular');
  });

  it('quem recebe no app não recebe também no navegador', async () => {
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT', FIREBASE);
    await registerBrowser({ ...ana, subscription: subscription('a') });
    await registerApp(ana);
    await message(ana);
    const [onWeb, onApp] = [web(), app()];
    await sweep(onWeb, onApp);
    expect(onApp).toHaveBeenCalledTimes(1);
    expect(onWeb).not.toHaveBeenCalled();
    expect((await readBrowserAlertStatus({ userId: ana.userId, endpoint: null })).appActive).toBe(true);
  });

  it('credencial do Firebase recusada não cala o navegador de outra pessoa', async () => {
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT', FIREBASE);
    await registerApp(ana);
    await registerBrowser({ ...bia, subscription: subscription('b') });
    await message(ana);
    await message(bia);
    const denied = vi.fn<typeof sendPush>(async () => {
      throw new PushCredentialError('recusada');
    });
    const onWeb = web();
    await expect(sweep(onWeb, denied)).rejects.toBeInstanceOf(PushCredentialError);
    expect(onWeb).toHaveBeenCalledTimes(1);
  });

  it('inscrição que não existe mais sai da lista', async () => {
    await registerBrowser({ ...ana, subscription: subscription('a') });
    await message(ana);
    expect((await sweep(web({ status: 'UNREGISTERED' }))).removed).toBe(1);
    expect(await adminPrisma.mobileDevice.count({ where: { userId: ana.userId } })).toBe(0);
  });
});
