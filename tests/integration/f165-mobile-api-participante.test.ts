/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  TESTE DE INTEGRAÇÃO — API Mobile v1 do Participante (FASE 165)
 *
 *  Contra PostgreSQL real e `auth.handler` (plugin `bearer()`), valida os 8 endpoints:
 *    • 401 sem token Bearer em `/meu-cracha`
 *    • 403 isolamento multi-tenant no tenant B em `/eventos`
 *    • 400 em `?evento=` ausente ou inválido
 *    • GET /eventos, /minhas-inscricoes, /minha-agenda, /meu-cracha (com badgeBack),
 *      /certificados, /minhas-mensagens + POST /minhas-mensagens/[id]/ler, /gamificacao
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { GET as getCertificados } from '../../src/app/api/mobile/v1/t/[tenantSlug]/certificados/route';
import { GET as getEventos } from '../../src/app/api/mobile/v1/t/[tenantSlug]/eventos/route';
import { GET as getGamificacao } from '../../src/app/api/mobile/v1/t/[tenantSlug]/gamificacao/route';
import { GET as getMeuCracha } from '../../src/app/api/mobile/v1/t/[tenantSlug]/meu-cracha/route';
import { GET as getMinhaAgenda } from '../../src/app/api/mobile/v1/t/[tenantSlug]/minha-agenda/route';
import { GET as getMinhasInscricoes } from '../../src/app/api/mobile/v1/t/[tenantSlug]/minhas-inscricoes/route';
import { POST as postLerMensagem } from '../../src/app/api/mobile/v1/t/[tenantSlug]/minhas-mensagens/[messageId]/ler/route';
import { GET as getMinhasMensagens } from '../../src/app/api/mobile/v1/t/[tenantSlug]/minhas-mensagens/route';
import { auth } from '../../src/lib/auth/auth';
import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';

const RUN = randomUUID().slice(0, 8);
const PASSWORD = 'senha-mobile-participante-2026';

let tenantAId: string;
let tenantASlug: string;
let tenantBId: string;
let tenantBSlug: string;
let eventId: string;
let activityId: string;
let messageId: string;
let userId: string;
let bearerToken: string;

const createdTenantIds: string[] = [];
const createdUserIds: string[] = [];

async function signUpAndGetBearer(name: string, email: string): Promise<{
  id: string;
  token: string;
}> {
  const signUpRes = await auth.handler(
    new Request('http://localhost:3000/api/auth/sign-up/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      body: JSON.stringify({ name, email, password: PASSWORD }),
    }),
  );

  if (!signUpRes.ok) {
    throw new Error(`Falha ao cadastrar usuário F165: HTTP ${signUpRes.status}`);
  }

  const user = await adminPrisma.user.findUniqueOrThrow({
    where: { email },
    select: { id: true },
  });
  createdUserIds.push(user.id);

  const signInRes = await auth.handler(
    new Request('http://localhost:3000/api/auth/sign-in/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      body: JSON.stringify({ email, password: PASSWORD }),
    }),
  );

  const token = signInRes.headers.get('set-auth-token');
  if (!signInRes.ok || !token) {
    throw new Error(`Falha no login Bearer F165: HTTP ${signInRes.status}`);
  }

  return { id: user.id, token };
}

beforeAll(async () => {
  const [tenantA, tenantB] = await Promise.all([
    adminPrisma.tenant.create({
      data: {
        id: randomUUID(),
        slug: `f165-part-a-${RUN}`,
        name: `Instituição Participante A ${RUN}`,
        status: 'ACTIVE',
        plan: 'FREE',
        timezone: 'America/Sao_Paulo',
      },
      select: { id: true, slug: true },
    }),
    adminPrisma.tenant.create({
      data: {
        id: randomUUID(),
        slug: `f165-part-b-${RUN}`,
        name: `Instituição Isolada B ${RUN}`,
        status: 'ACTIVE',
        plan: 'FREE',
        timezone: 'America/Sao_Paulo',
      },
      select: { id: true, slug: true },
    }),
  ]);

  tenantAId = tenantA.id;
  tenantASlug = tenantA.slug;
  tenantBId = tenantB.id;
  tenantBSlug = tenantB.slug;
  createdTenantIds.push(tenantAId, tenantBId);

  const user = await signUpAndGetBearer(
    `Participante F165 ${RUN}`,
    `f165.part.${RUN}@exemplo.test`,
  );
  userId = user.id;
  bearerToken = user.token;

  await withTenant(tenantAId, async (tx) => {
    const startsAt = new Date(Date.now() + 86_400_000);
    const endsAt = new Date(Date.now() + 2 * 86_400_000);

    const event = await tx.event.create({
      data: {
        id: randomUUID(),
        tenantId: tenantAId,
        slug: `evento-f165-${RUN}`,
        title: `Semana Acadêmica F165 ${RUN}`,
        status: 'PUBLISHED',
        modality: 'IN_PERSON',
        startsAt,
        endsAt,
        timezone: 'America/Sao_Paulo',
        settings: {
          badgeBack: {
            enabled: true,
            style: 'THEME_GRADIENT',
            foilEffect: true,
            wifiNetwork: 'Koveno-Campus-5G',
            infoNote: 'Apresente documento oficial na portaria.',
          },
        },
      },
      select: { id: true },
    });
    eventId = event.id;

    const activity = await tx.activity.create({
      data: {
        id: randomUUID(),
        tenantId: tenantAId,
        eventId,
        slug: `oficina-flutter-${RUN}`,
        title: `Oficina Flutter na Prática ${RUN}`,
        type: 'WORKSHOP',
        status: 'SCHEDULED',
        modality: 'HYBRID',
        startsAt: new Date(startsAt.getTime() + 3_600_000),
        endsAt: new Date(startsAt.getTime() + 7_200_000),
        onlineUrl: 'https://secreta.koveno.test/sala-restrita',
        workloadMinutes: 60,
        capacity: 40,
      },
      select: { id: true },
    });
    activityId = activity.id;

    await tx.userTenantProfile.create({
      data: {
        id: randomUUID(),
        tenantId: tenantAId,
        userId,
        kind: 'PARTICIPANT',
        status: 'ACTIVE',
        joinedAt: new Date(),
      },
    });

    await tx.roleAssignment.create({
      data: {
        id: randomUUID(),
        tenantId: tenantAId,
        userId,
        role: 'PARTICIPANT',
        scope: 'TENANT',
      },
    });

    await tx.registration.createMany({
      data: [
        {
          id: randomUUID(),
          tenantId: tenantAId,
          eventId,
          activityId: null,
          userId,
          status: 'CONFIRMED',
        },
        {
          id: randomUUID(),
          tenantId: tenantAId,
          eventId,
          activityId,
          userId,
          status: 'CONFIRMED',
        },
      ],
    });

    messageId = randomUUID();
    await tx.participantMessage.create({
      data: {
        id: messageId,
        tenantId: tenantAId,
        userId,
        eventId,
        subject: 'Bem-vindo ao evento mobile',
        body: 'Seu credenciamento já está disponível no app.',
        dedupeKey: `f165-msg-${messageId}`,
      },
    });
  });
});

afterAll(async () => {
  if (createdTenantIds.length > 0) {
    await adminPrisma.tenant.deleteMany({ where: { id: { in: createdTenantIds } } });
  }
  if (createdUserIds.length > 0) {
    await adminPrisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await adminPrisma.$disconnect();
});

function bearerHeaders() {
  return { authorization: `Bearer ${bearerToken}` };
}

describe('FASE 165 — API Mobile v1 do Participante (Integração Postgres)', () => {
  it('recusa sem token (401) e isola instituição estrangeira (403)', async () => {
    const noTokenRes = await getMeuCracha(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantASlug}/meu-cracha?evento=${eventId}`),
      { params: Promise.resolve({ tenantSlug: tenantASlug }) },
    );
    expect(noTokenRes.status).toBe(401);

    const crossTenantRes = await getEventos(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantBSlug}/eventos`, {
        headers: bearerHeaders(),
      }),
      { params: Promise.resolve({ tenantSlug: tenantBSlug }) },
    );
    expect(crossTenantRes.status).toBe(403);
  });

  it('valida ?evento= obrigatório / UUID em /meu-cracha e /minha-agenda (400)', async () => {
    const missingRes = await getMeuCracha(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantASlug}/meu-cracha`, {
        headers: bearerHeaders(),
      }),
      { params: Promise.resolve({ tenantSlug: tenantASlug }) },
    );
    expect(missingRes.status).toBe(400);

    const invalidAgendaRes = await getMinhaAgenda(
      new Request(
        `http://localhost:3000/api/mobile/v1/t/${tenantASlug}/minha-agenda?evento=invalido`,
        { headers: bearerHeaders() },
      ),
      { params: Promise.resolve({ tenantSlug: tenantASlug }) },
    );
    expect(invalidAgendaRes.status).toBe(400);
  });

  it('lista eventos e inscrições do participante autenticado via Bearer', async () => {
    const eventsRes = await getEventos(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantASlug}/eventos`, {
        headers: bearerHeaders(),
      }),
      { params: Promise.resolve({ tenantSlug: tenantASlug }) },
    );
    expect(eventsRes.status).toBe(200);
    const eventsBody = (await eventsRes.json()) as {
      ok: boolean;
      data: {
        events: Array<{ id: string; registered: boolean }>;
        registeredEventIds: string[];
      };
    };
    expect(eventsBody.ok).toBe(true);
    expect(eventsBody.data.registeredEventIds).toContain(eventId);
    const matchingEvent = eventsBody.data.events.find((e) => e.id === eventId);
    expect(matchingEvent?.registered).toBe(true);

    const regRes = await getMinhasInscricoes(
      new Request(
        `http://localhost:3000/api/mobile/v1/t/${tenantASlug}/minhas-inscricoes?evento=${eventId}`,
        { headers: bearerHeaders() },
      ),
      { params: Promise.resolve({ tenantSlug: tenantASlug }) },
    );
    expect(regRes.status).toBe(200);
    const regBody = (await regRes.json()) as {
      ok: boolean;
      data: { registrations: Array<{ eventId: string }>; total: number };
    };
    expect(regBody.ok).toBe(true);
    expect(regBody.data.total).toBe(2);
  });

  it('traz os eventos que não terminaram antes dos encerrados, mesmo com anos de histórico', async () => {
    const day = 86_400_000;
    const make = (slug: string, startsInDays: number, status: 'PUBLISHED' | 'FINISHED') => ({
      id: randomUUID(),
      tenantId: tenantAId,
      slug: `${slug}-${RUN}`,
      title: slug,
      status,
      modality: 'IN_PERSON' as const,
      startsAt: new Date(Date.now() + startsInDays * day),
      endsAt: new Date(Date.now() + (startsInDays + 0.5) * day),
      timezone: 'America/Sao_Paulo',
    });
    // `hoje` acontece antes do evento em que a pessoa está inscrita, e mesmo assim vem depois.
    const today = make('hoje', -0.25, 'PUBLISHED');
    const history = Array.from({ length: 22 }, (_, i) => make(`antigo-${i}`, -400 + i, 'FINISHED'));
    // Encerrado pelo relógio, com a situação ainda por atualizar.
    const justEnded = make('acabou-ontem', -2, 'PUBLISHED');
    const ids = [today, justEnded, ...history].map((event) => event.id);
    await withTenant(tenantAId, (tx) => tx.event.createMany({ data: [today, justEnded, ...history] }));

    try {
      const list = async (page: number) => {
        const res = await getEventos(
          new Request(`http://localhost:3000/api/mobile/v1/t/${tenantASlug}/eventos?pagina=${page}`, {
            headers: bearerHeaders(),
          }),
          { params: Promise.resolve({ tenantSlug: tenantASlug }) },
        );
        return ((await res.json()) as { data: { events: Array<{ id: string }>; pagination: { total: number } } }).data;
      };
      const first = await list(1);
      const second = await list(2);

      expect(first.events.slice(0, 4).map((event) => event.id)).toEqual([
        eventId,
        today.id,
        justEnded.id,
        history.at(-1)!.id,
      ]);
      // As duas páginas juntas têm todos, sem repetir nem pular ninguém.
      const all = [...first.events, ...second.events].map((event) => event.id);
      expect(first.pagination.total).toBe(25);
      expect(new Set(all).size).toBe(25);
      expect(all).toHaveLength(25);
    } finally {
      await withTenant(tenantAId, (tx) => tx.event.deleteMany({ where: { id: { in: ids } } }));
    }
  });

  it('retorna minha-agenda sem URL bruta de sala online (ADR-577)', async () => {
    const res = await getMinhaAgenda(
      new Request(
        `http://localhost:3000/api/mobile/v1/t/${tenantASlug}/minha-agenda?evento=${eventId}`,
        { headers: bearerHeaders() },
      ),
      { params: Promise.resolve({ tenantSlug: tenantASlug }) },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: {
        eventId: string;
        entries: Array<{ activityId: string }>;
        onlineRooms?: unknown;
        eventOnlineUrl?: unknown;
      };
    };
    expect(body.ok).toBe(true);
    expect(body.data.eventId).toBe(eventId);
    expect(body.data.entries.some((e) => e.activityId === activityId)).toBe(true);
    expect(body.data.onlineRooms).toBeUndefined();
    expect(body.data.eventOnlineUrl).toBeUndefined();
  });

  it('emite e retorna meu-cracha com QR Code e configuração de verso', async () => {
    const res = await getMeuCracha(
      new Request(
        `http://localhost:3000/api/mobile/v1/t/${tenantASlug}/meu-cracha?evento=${eventId}`,
        { headers: bearerHeaders() },
      ),
      { params: Promise.resolve({ tenantSlug: tenantASlug }) },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      data: {
        credential: {
          code: string;
          qrPayload: string;
          badgeBack: { enabled: boolean; foilEffect: boolean; wifiNetwork: string | null };
        };
      };
    };
    expect(body.ok).toBe(true);
    expect(body.data.credential.code.length).toBeGreaterThan(4);
    expect(body.data.credential.qrPayload.length).toBeGreaterThan(4);
    expect(body.data.credential.badgeBack.enabled).toBe(true);
    expect(body.data.credential.badgeBack.foilEffect).toBe(true);
    expect(body.data.credential.badgeBack.wifiNetwork).toBe('Koveno-Campus-5G');
  });

  it('retorna certificados, caixa de mensagens (com marcação de lida) e gamificação', async () => {
    const certRes = await getCertificados(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantASlug}/certificados`, {
        headers: bearerHeaders(),
      }),
      { params: Promise.resolve({ tenantSlug: tenantASlug }) },
    );
    expect(certRes.status).toBe(200);
    const certBody = (await certRes.json()) as {
      ok: boolean;
      data: { certificates: unknown[]; total: number };
    };
    expect(certBody.ok).toBe(true);
    expect(Array.isArray(certBody.data.certificates)).toBe(true);

    const inboxBefore = await getMinhasMensagens(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantASlug}/minhas-mensagens`, {
        headers: bearerHeaders(),
      }),
      { params: Promise.resolve({ tenantSlug: tenantASlug }) },
    );
    expect(inboxBefore.status).toBe(200);
    const beforeBody = (await inboxBefore.json()) as {
      ok: boolean;
      data: { unread: number; entries: Array<{ id: string }> };
    };
    expect(beforeBody.data.unread).toBe(1);
    expect(beforeBody.data.entries.some((m) => m.id === messageId)).toBe(true);

    const markRes = await postLerMensagem(
      new Request(
        `http://localhost:3000/api/mobile/v1/t/${tenantASlug}/minhas-mensagens/${messageId}/ler`,
        { method: 'POST', headers: bearerHeaders() },
      ),
      { params: Promise.resolve({ tenantSlug: tenantASlug, messageId }) },
    );
    expect(markRes.status).toBe(200);
    const markBody = (await markRes.json()) as { ok: boolean; data: { marked: boolean } };
    expect(markBody.data.marked).toBe(true);

    const inboxAfter = await getMinhasMensagens(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantASlug}/minhas-mensagens`, {
        headers: bearerHeaders(),
      }),
      { params: Promise.resolve({ tenantSlug: tenantASlug }) },
    );
    const afterBody = (await inboxAfter.json()) as { data: { unread: number } };
    expect(afterBody.data.unread).toBe(0);

    const gamifRes = await getGamificacao(
      new Request(`http://localhost:3000/api/mobile/v1/t/${tenantASlug}/gamificacao`, {
        headers: bearerHeaders(),
      }),
      { params: Promise.resolve({ tenantSlug: tenantASlug }) },
    );
    expect(gamifRes.status).toBe(200);
    const gamifBody = (await gamifRes.json()) as {
      ok: boolean;
      data: { profile: { userId: string }; missions: unknown[] };
    };
    expect(gamifBody.ok).toBe(true);
    expect(gamifBody.data.profile.userId).toBe(userId);
    expect(Array.isArray(gamifBody.data.missions)).toBe(true);
  });
});
