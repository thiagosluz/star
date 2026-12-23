/**
 * FASE 202 — o que só o banco, o armazenamento e as rotas provam.
 */
import { randomUUID } from 'node:crypto';

import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const sessao = vi.hoisted(() => ({ tenantId: '', userId: '', permitido: true }));
vi.mock('../../src/lib/auth/guard-action', () => ({
  guardAction: async () => ({ ok: true, userId: sessao.userId, tenantId: sessao.tenantId }),
  guardEventAction: async () =>
    sessao.permitido
      ? { ok: true, userId: sessao.userId, tenantId: sessao.tenantId }
      : { ok: false, state: { ok: false, code: 'FORBIDDEN', message: 'Sem permissão.' } },
}));

import * as arteRoute from '../../src/app/api/t/[tenantSlug]/certificados/modelos/[templateId]/arte/route';
import { BREACHED_PASSWORD_MESSAGE } from '../../src/domain/identity/password-breach-rules';
import { createEventApiKey, verifyEventApiKey } from '../../src/lib/api/event-api-key-service';
import { auth } from '../../src/lib/auth/auth';
import {
  getCertificateTemplate,
  saveCertificateTemplate,
  setTemplateBackground,
  templateBackgroundHref,
} from '../../src/lib/certificates/certificate-template-service';
import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { awardForEvent } from '../../src/lib/gamification/reward-engine';
import { countXpHistory, listXpHistory } from '../../src/lib/gamification/xp-service';
import { listPublicSitemapEntries } from '../../src/lib/proceedings/indexing-service';

const RUN = randomUUID().slice(0, 8);
const SLUG = `f202-${RUN}`;
const tenantId = randomUUID();
const eventId = randomUUID();
const userId = randomUUID();

beforeAll(async () => {
  await adminPrisma.user.create({
    data: { id: userId, name: 'Pessoa F202', email: `f202.${RUN}@exemplo.test`, emailVerified: true },
  });
  await adminPrisma.tenant.create({
    data: { id: tenantId, slug: SLUG, name: `Instituição ${SLUG}`, status: 'ACTIVE', plan: 'PROFESSIONAL', isPublic: true },
  });
  await adminPrisma.userTenantProfile.create({ data: { tenantId, userId, status: 'ACTIVE', kind: 'MEMBER' } });
  await adminPrisma.event.create({
    data: {
      id: eventId,
      tenantId,
      slug: SLUG,
      title: 'Congresso F202',
      status: 'PUBLISHED',
      modality: 'IN_PERSON',
      startsAt: new Date('2027-03-01T12:00:00Z'),
      endsAt: new Date('2027-03-02T12:00:00Z'),
      timezone: 'America/Bahia',
    },
  });
  await withTenant(tenantId, async (tx) => {
    for (const [slug, status] of [['visivel', 'SCHEDULED'], ['rascunho', 'DRAFT']] as const) {
      await tx.activity.create({
        data: {
          id: randomUUID(),
          tenantId,
          eventId,
          slug,
          title: slug,
          type: 'LECTURE',
          status,
          modality: 'IN_PERSON',
          startsAt: new Date('2027-03-01T12:00:00Z'),
          endsAt: new Date('2027-03-01T13:00:00Z'),
        },
      });
    }
  });
  Object.assign(sessao, { tenantId, userId });
});

afterEach(() => vi.unstubAllEnvs());
afterAll(async () => {
  vi.unstubAllGlobals();
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { email: { contains: RUN } } });
  await adminPrisma.$disconnect();
});

it('o mapa do site anuncia a atividade publicada e a lista de eventos, e não o rascunho', async () => {
  const caminhos = (await listPublicSitemapEntries()).map((entry) => new URL(entry.url).pathname);
  expect(caminhos).toContain(`/t/${SLUG}/eventos`);
  expect(caminhos).toContain(`/t/${SLUG}/eventos/${SLUG}/atividades/visivel`);
  expect(caminhos).not.toContain(`/t/${SLUG}/eventos/${SLUG}/atividades/rascunho`);
});

it('lançamento de valor zero fica no banco e fora do extrato', async () => {
  for (const [key, amount] of [['zero', 0], ['dez', 10]] as const) {
    await awardForEvent({
      tenantId, userId, source: 'BONUS', amount, eventId, reason: key, idempotencyKey: `f202:${RUN}:${key}`,
    });
  }
  // O prêmio de sorteio é quem grava zero; reproduzimos a linha dele se o motor a recusar.
  await withTenant(tenantId, async (tx) => {
    if ((await tx.xpTransaction.count({ where: { tenantId, userId, amount: 0 } })) === 0) {
      await tx.xpTransaction.create({
        data: { tenantId, userId, source: 'RAFFLE_WON', amount: 0, reason: 'sorteio', idempotencyKey: `f202:${RUN}:sorteio` },
      });
    }
  });
  const extrato = await listXpHistory(tenantId, userId);
  expect(extrato.ok && extrato.entries.map((entry) => entry.amount)).toEqual([10]);
  expect(await countXpHistory(tenantId, userId)).toBe(1);
});

describe('arte do certificado servida pela rota (ADR-735)', () => {
  let templateId: string;
  const jpeg = (r: number) =>
    sharp({ create: { width: 3508, height: 2480, channels: 3, background: { r, g: 200, b: 200 } } }).jpeg().toBuffer();
  const pedir = (query = '', id = templateId) =>
    arteRoute.GET(new Request(`http://localhost/api/t/${SLUG}/certificados/modelos/${id}/arte${query}`), {
      params: Promise.resolve({ tenantSlug: SLUG, templateId: id }),
    });
  const endereco = async () => templateBackgroundHref(SLUG, (await getCertificateTemplate(tenantId, templateId))!);

  beforeAll(async () => {
    const saved = await saveCertificateTemplate({
      tenantId, actorId: userId, name: 'Modelo F202', eventId: null, kind: 'PARTICIPATION', presetId: 'classico-institucional',
    });
    if (!saved.ok) throw new Error(saved.message);
    templateId = saved.templateId;
  });

  it('sem arte, sem permissão ou com id torto não há arquivo', async () => {
    expect((await pedir()).status).toBe(404);
    expect((await pedir('', 'nao-e-uuid')).status).toBe(404);
    sessao.permitido = false;
    expect((await pedir()).status).toBe(403);
    sessao.permitido = true;
  });

  it('só o endereço da versão atual pode ser guardado, e trocar a arte muda o endereço', async () => {
    expect(await setTemplateBackground({ tenantId, templateId, bytes: await jpeg(10) })).toMatchObject({ ok: true });
    const primeiro = (await endereco())!;
    const resposta = await pedir(primeiro.slice(primeiro.indexOf('?')));
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get('content-type')).toBe('image/jpeg');
    expect(resposta.headers.get('cache-control')).toContain('private');
    expect(resposta.headers.get('cache-control')).toContain('immutable');

    expect(await setTemplateBackground({ tenantId, templateId, bytes: await jpeg(200) })).toMatchObject({ ok: true });
    expect(await endereco()).not.toBe(primeiro);
    expect((await pedir(primeiro.slice(primeiro.indexOf('?')))).headers.get('cache-control')).toBe('private, no-store');
  });
});

describe('recusas da API de evento na trilha (ADR-732)', () => {
  it('chave trocada repetida grava uma linha só; sem chave, nenhuma', async () => {
    expect((await createEventApiKey({ tenantId, eventId })).ok).toBe(true);
    const recusas = () =>
      adminPrisma.auditLog.count({ where: { tenantId, entityType: 'event_api_key', action: 'READ' } });
    const recusar = (presentedKey: string | null) =>
      verifyEventApiKey({ tenantId, eventSlug: SLUG, presentedKey });

    for (let i = 0; i < 3; i += 1) expect(await recusar(null)).toMatchObject({ reason: 'AUSENTE' });
    expect(await recusas()).toBe(0);
    for (let i = 0; i < 4; i += 1) {
      expect(await recusar(`ef_${randomUUID()}`)).toMatchObject({ reason: 'DIVERGENTE' });
    }
    expect(await recusas()).toBe(1);
  });
});

describe('senha vazada na rota de cadastro (ADR-731)', () => {
  it('é recusada antes de criar a conta, com a frase em português', async () => {
    vi.stubEnv('BREACH_CHECK_ENABLED', 'true');
    const { createHash } = await import('node:crypto');
    const senha = `senha-vazada-${RUN}`;
    const sha = createHash('sha1').update(senha).digest('hex').toUpperCase();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(`${sha.slice(5)}:12`)));
    const email = `vazada.${RUN}@exemplo.test`;

    const erro = await auth.api
      .signUpEmail({ body: { name: 'Pessoa', email, password: senha } })
      .then(() => null, (error: { body?: { message?: string } }) => error);
    expect(erro?.body?.message).toBe(BREACHED_PASSWORD_MESSAGE);
    expect(await adminPrisma.user.count({ where: { email } })).toBe(0);

    vi.stubGlobal('fetch', vi.fn(async () => new Response('OUTRO:1')));
    await auth.api.signUpEmail({ body: { name: 'Pessoa', email, password: senha } });
    expect(await adminPrisma.user.count({ where: { email } })).toBe(1);
  });
});
