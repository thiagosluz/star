/**
 * FASE 198 — o que só o banco e as rotas provam: convites, arte de fundo, miniatura e
 * caixa de saída.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const sessao = vi.hoisted(() => ({ userId: '', tenantId: '', permitido: true }));

vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  revalidatePath: () => undefined,
}));
vi.mock('../../src/lib/auth/session', () => ({
  getAuthenticatedUser: async () => ({ id: sessao.userId, name: 'Gestora', email: 'g@exemplo.test' }),
  loadPrincipal: async (userId: string, tenantId: string) => ({
    userId,
    tenantId,
    membershipStatus: 'ACTIVE' as const,
    assignments: [{ role: 'OWNER' as const, scope: 'TENANT' as const }],
  }),
}));
vi.mock('../../src/lib/auth/guard-action', () => {
  /** A mesma resposta nas duas portas: a do evento só acrescenta o alvo (F199). */
  const mesmaGuarda = async () =>
    sessao.permitido
      ? { ok: true, userId: sessao.userId, tenantId: sessao.tenantId }
      : { ok: false, state: { ok: false, code: 'FORBIDDEN', message: 'Sem permissão.' } };

  return {
    guardAction: mesmaGuarda,
    guardEventAction: mesmaGuarda,
  };
});

import * as arteRoute from '../../src/app/api/t/[tenantSlug]/certificados/modelos/[templateId]/arte/route';
import * as arquivoRoute from '../../src/app/api/certificados/[code]/arquivo/route';
import * as miniaturaRoute from '../../src/app/api/t/[tenantSlug]/midia/[assetId]/miniatura/route';
import { MAX_BACKGROUND_UPLOAD_BODY_BYTES } from '../../src/domain/certificates/background-upload-rules';

import { listEmailMessages } from '../../src/lib/communication/email-service';
import { adminPrisma } from '../../src/lib/db/admin-client';
import { claimSpeakerProfile } from '../../src/lib/speakers/speaker-portal-service';
import { regenerateSpeakerInvite, saveSpeakerProfile } from '../../src/lib/speakers/speaker-service';
import { acceptSponsorInvite, inviteSponsorUser } from '../../src/lib/sponsors/sponsor-portal-service';

const RUN = randomUUID().slice(0, 8);
const SLUG = `f198-${RUN}`;
const tenantId = randomUUID();
const eventId = randomUUID();
const orgId = randomUUID();
const pessoas: string[] = [];
const DIA = 86_400_000;

async function pessoa(vinculo: { status: string; kind?: string; deletedAt?: Date } | null) {
  const id = randomUUID();
  const email = `f198.${id.slice(0, 8)}@exemplo.test`;
  await adminPrisma.user.create({ data: { id, name: 'Convidada F198', email, emailVerified: true } });
  pessoas.push(id);
  if (vinculo) {
    await adminPrisma.userTenantProfile.create({
      data: {
        tenantId,
        userId: id,
        status: vinculo.status as never,
        kind: (vinculo.kind ?? 'PARTICIPANT') as never,
        deletedAt: vinculo.deletedAt ?? null,
      },
    });
  }
  return { id, email };
}

const vinculoDe = (userId: string) =>
  adminPrisma.userTenantProfile.findUnique({
    where: { tenantId_userId: { tenantId, userId } },
    select: { status: true, kind: true, deletedAt: true },
  });

beforeAll(async () => {
  await adminPrisma.tenant.create({
    data: { id: tenantId, slug: SLUG, name: `Instituição ${SLUG}`, status: 'ACTIVE', plan: 'FREE' },
  });
  await adminPrisma.user.create({
    data: { id: orgId, name: 'Organizadora F198', email: `f198.org.${RUN}@exemplo.test` },
  });
  pessoas.push(orgId);
  await adminPrisma.userTenantProfile.create({
    data: { tenantId, userId: orgId, status: 'ACTIVE', kind: 'MEMBER' },
  });
  await adminPrisma.event.create({
    data: {
      id: eventId,
      tenantId,
      slug: SLUG,
      title: `Evento ${SLUG}`,
      status: 'PUBLISHED',
      modality: 'IN_PERSON',
      startsAt: new Date(Date.now() + 5 * DIA),
      endsAt: new Date(Date.now() + 6 * DIA),
      timezone: 'America/Bahia',
    },
  });
  sessao.userId = orgId;
  sessao.tenantId = tenantId;
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { id: { in: pessoas } } });
  await adminPrisma.$disconnect();
});

describe('aceite de convite de palestrante', () => {
  async function convite(email: string) {
    const perfil = await saveSpeakerProfile({
      tenantId,
      actorId: orgId,
      name: 'Convidada F198',
      email,
    });
    if (!perfil.ok) throw new Error(perfil.message);
    const id = perfil.speakerProfileId;
    const novo = await regenerateSpeakerInvite({ tenantId, actorId: orgId, speakerProfileId: id });
    if (!novo.ok) throw new Error(novo.message);
    return { id, token: novo.inviteToken };
  }

  it('pessoa suspensa é recusada e o convite continua sem dono', async () => {
    const alvo = await pessoa({ status: 'SUSPENDED' });
    const { id, token } = await convite(alvo.email);
    const aceite = await claimSpeakerProfile({ tenantId, userId: alvo.id, userEmail: alvo.email, token });

    expect(aceite.ok).toBe(false);
    if (!aceite.ok) expect(aceite.message).toContain('bloqueado');
    expect((await vinculoDe(alvo.id))?.status).toBe('SUSPENDED');
    const perfil = await adminPrisma.speakerProfile.findUniqueOrThrow({ where: { id } });
    expect(perfil.userId).toBeNull();
    expect(perfil.inviteTokenHash).not.toBeNull();
  });

  it('quem não tinha vínculo entra como participante, na mesma transação', async () => {
    const alvo = await pessoa(null);
    const { token } = await convite(alvo.email);
    const aceite = await claimSpeakerProfile({ tenantId, userId: alvo.id, userEmail: alvo.email, token });
    expect(aceite.ok, aceite.ok ? 'ok' : aceite.message).toBe(true);
    expect(await vinculoDe(alvo.id)).toMatchObject({ status: 'ACTIVE', kind: 'PARTICIPANT' });
  });
});

describe('aceite de convite de patrocinador', () => {
  let sponsorId: string;

  beforeAll(async () => {
    const cota = await adminPrisma.sponsorTier.create({
      data: { id: randomUUID(), tenantId, eventId, name: 'Ouro' },
      select: { id: true },
    });
    const patrocinador = await adminPrisma.sponsor.create({
      data: { id: randomUUID(), tenantId, eventId, tierId: cota.id, name: 'Empresa F198', slug: `empresa-${RUN}` },
      select: { id: true },
    });
    sponsorId = patrocinador.id;
  });

  async function aceitar(alvo: { id: string; email: string }) {
    const convite = await inviteSponsorUser({ tenantId, actorId: orgId, sponsorId, email: alvo.email });
    if (!convite.ok) throw new Error(convite.message);
    return () =>
      acceptSponsorInvite({ tenantId, userId: alvo.id, userEmail: alvo.email, token: convite.token });
  }

  it('convite anterior à remoção não devolve o acesso', async () => {
    const alvo = await pessoa({ status: 'ACTIVE', kind: 'MEMBER' });
    const aceite = await aceitar(alvo);
    await adminPrisma.userTenantProfile.updateMany({
      where: { tenantId, userId: alvo.id },
      data: { status: 'REMOVED', deletedAt: new Date(Date.now() + 1000) },
    });

    const resultado = await aceite();
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.message).toContain('convite novo');
    expect((await vinculoDe(alvo.id))?.status).toBe('REMOVED');
  });

  it('convite posterior readmite como participante, nunca como equipe', async () => {
    const alvo = await pessoa({ status: 'REMOVED', kind: 'MEMBER', deletedAt: new Date(Date.now() - DIA) });
    const resultado = await (await aceitar(alvo))();
    expect(resultado.ok, resultado.ok ? 'ok' : resultado.message).toBe(true);
    expect(await vinculoDe(alvo.id)).toEqual({ status: 'ACTIVE', kind: 'PARTICIPANT', deletedAt: null });
  });
});

describe('rota da arte de fundo', () => {
  const templateId = randomUUID();
  const enviar = (headers: Record<string, string>, body?: BodyInit) =>
    arteRoute.POST(
      new Request(`http://localhost/api/t/${SLUG}/certificados/modelos/${templateId}/arte`, {
        method: 'POST',
        headers: { host: 'localhost', origin: 'http://localhost', ...headers },
        body,
      }),
      { params: Promise.resolve({ tenantSlug: SLUG, templateId }) },
    );

  it('recusa outra origem, quem não tem permissão e o corpo grande demais', async () => {
    expect((await enviar({ origin: 'https://outro.example' })).status).toBe(403);

    sessao.permitido = false;
    expect((await enviar({ 'content-length': '10' })).status).toBe(403);
    sessao.permitido = true;

    const grande = await enviar({
      accept: 'application/json',
      'content-length': String(MAX_BACKGROUND_UPLOAD_BODY_BYTES + 1),
    });
    expect(grande.status).toBe(413);
    expect(((await grande.json()) as { code: string }).code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('sem JavaScript, a recusa volta para o modelo com o código na URL', async () => {
    const resposta = await enviar({ 'content-length': String(MAX_BACKGROUND_UPLOAD_BODY_BYTES + 1) });
    expect(resposta.status).toBe(303);
    expect(resposta.headers.get('location')).toBe(
      `/t/${SLUG}/administracao/certificados/modelos/${templateId}/editar?arte=PAYLOAD_TOO_LARGE`,
    );
  });
});

describe('respostas que eram erro 500', () => {
  it('código de certificado malformado na URL responde 400', async () => {
    const resposta = await arquivoRoute.GET(
      new Request('http://localhost/api/certificados/%25E0%25A4%25A/arquivo', {
        headers: { 'x-forwarded-for': `198.51.100.${Math.floor(Math.random() * 250) + 1}` },
      }) as never,
      { params: Promise.resolve({ code: '%E0%A4%A' }) } as never,
    );
    expect(resposta.status).toBe(400);
  });

  it('miniatura de arquivo que sumiu do armazenamento responde 404', async () => {
    const id = randomUUID();
    await adminPrisma.mediaAsset.create({
      data: {
        id,
        tenantId,
        bucket: process.env.S3_BUCKET_ASSETS ?? 'eventflow-assets',
        objectKey: `tenants/${tenantId}/media/${id}.png`,
        fileName: 'sumiu.png',
        mimeType: 'image/png',
        sizeBytes: 10,
        checksum: 'a'.repeat(64),
        target: 'GALLERY',
        url: `http://localhost:9000/eventflow-assets/tenants/${tenantId}/media/${id}.png`,
      },
    });
    const resposta = await miniaturaRoute.GET(
      new Request(`http://localhost/api/t/${SLUG}/midia/${id}/miniatura`),
      { params: Promise.resolve({ tenantSlug: SLUG, assetId: id }) },
    );
    expect(resposta.status).toBe(404);
    expect(((await resposta.json()) as { code: string }).code).toBe('FILE_MISSING');
  });
});

it('a caixa de saída separa o que foi enviado do que só foi registrado', async () => {
  const base = { tenantId, to: 'x@exemplo.test', subject: 'Aviso', template: 'x', html: 'x', text: 'x' };
  await adminPrisma.emailMessage.createMany({
    data: [
      { ...base, status: 'SENT', driver: 'log' },
      { ...base, status: 'SENT', driver: 'log' },
      { ...base, status: 'SENT', driver: 'resend' },
      { ...base, status: 'FAILED', driver: 'resend' },
    ] as never,
  });
  const antes = await adminPrisma.emailMessage.count({ where: { tenantId, status: 'SENT' } });
  const { summary } = await listEmailMessages({ tenantId });
  expect(summary.sent).toBe(antes);
  expect(summary.sent - summary.logged).toBe(1);
  expect(summary.failed).toBe(1);
});
