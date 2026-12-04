/**
 * FASE 168 · ADR-584 — a suspensão vale em TODAS as portas, não só nas páginas.
 *
 * As portas são chamadas de verdade, com banco de verdade; só a sessão e o `redirect`
 * são dublados. Cada uma é exercida com a instituição ATIVA e depois suspensa: sem a
 * primeira metade, uma porta quebrada por outro motivo passaria por "bloqueada".
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { PERMISSIONS } from '../../src/domain/rbac/permissions';

const RUN = randomUUID().slice(0, 8);
const SLUG = `f168-susp-${RUN}`;
const sessao = vi.hoisted(() => ({ userId: '', email: '' }));

vi.mock('../../src/lib/auth/session', () => ({
  getAuthenticatedUser: async () => ({
    id: sessao.userId,
    name: 'Dona da F168',
    email: sessao.email,
    image: null,
    publicHandle: null,
    emailVerified: true,
  }),
  loadPrincipal: async (userId: string, tenantId: string) => ({
    userId,
    tenantId,
    membershipStatus: 'ACTIVE' as const,
    assignments: [{ role: 'OWNER' as const, scope: 'TENANT' as const }],
  }),
}));

vi.mock('next/cache', async (original) => ({
  ...(await original<object>()),
  revalidatePath: () => undefined,
}));

vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined }),
}));

vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error(`REDIRECT ${url}`), { url });
  },
}));

import { guardAction, guardSelfServiceAction } from '../../src/lib/auth/guard-action';
import { authorizeDataExport } from '../../src/lib/exports/export-access';
import { getTenantContext } from '../../src/lib/events/event-repository';
import { acceptInvitationAction } from '../../src/app/actions/communication-actions';
import { createColumnAction } from '../../src/app/actions/demand-actions';
import { claimSpeakerInviteAction } from '../../src/app/actions/speaker-actions';
import { acceptSponsorInviteAction, scanSponsorQrAction } from '../../src/app/actions/sponsor-portal-actions';
import { toggleFavoriteAction } from '../../src/app/actions/agenda-actions';
import {
  completeEventRegistrationDataAction,
  registerForActivityAction,
  registerForEventAction,
} from '../../src/app/actions/registration-actions';
import * as exportRoute from '../../src/app/api/t/[tenantSlug]/exportacoes/[exportId]/arquivo/route';
import * as raffleLive from '../../src/app/api/events/[eventId]/raffle-live/route';

let tenantId = '';
let eventId = '';

const setStatus = (status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED' | 'PENDING') =>
  adminPrisma.tenant.update({ where: { id: tenantId }, data: { status } });

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries({ tenantSlug: SLUG, ...fields })) data.set(key, value);
  return data;
};

/** Cada porta devolve o CÓDIGO que o cliente recebe. */
const PORTAS: Record<string, () => Promise<string | null | undefined>> = {
  guardAction: async () => {
    const r = await guardAction({ tenantSlug: SLUG, permission: PERMISSIONS.EVENT_UPDATE });
    return r.ok ? 'OK' : `${r.state.ok === false ? r.state.code : ''}`;
  },
  guardSelfServiceAction: async () => {
    const r = await guardSelfServiceAction({
      tenantSlug: SLUG,
      permission: PERMISSIONS.REGISTRATION_CREATE,
    });
    return r.ok ? 'OK' : r.reason;
  },
  'exportação (autorização)': async () => {
    const r = await authorizeDataExport({ tenantSlug: SLUG, kind: 'PARTICIPANTS_CSV' });
    return r.ok ? 'OK' : r.code;
  },
  'exportação (download)': async () => {
    const r = await exportRoute.GET(new Request('http://localhost/x') as never, {
      params: Promise.resolve({ tenantSlug: SLUG, exportId: randomUUID() }),
    } as never);
    return ((await r.json()) as { code: string }).code;
  },
  'sorteio ao vivo (SSE)': async () => {
    const r = await raffleLive.GET(
      new Request(`http://localhost/x?tenantSlug=${SLUG}&scope=EVENT`) as never,
      { params: Promise.resolve({ eventId }) } as never,
    );
    const isJson = r.headers.get('content-type')?.includes('json');
    if (!isJson) {
      await r.body?.cancel();
      return 'OK';
    }
    return ((await r.json()) as { code?: string }).code ?? 'OK';
  },
  'convite de equipe': async () =>
    (await acceptInvitationAction(null as never, form({ token: 'x'.repeat(43) })) as { code?: string }).code,
  'quadro de demandas': async () =>
    (await createColumnAction(null as never, form({ eventId, name: 'Coluna F168' })) as { code?: string }).code ?? 'OK',
  'convite de palestrante': async () =>
    (await claimSpeakerInviteAction(
      null as never,
      form({ speakerProfileId: randomUUID(), token: 'x'.repeat(43) }),
    ) as { code?: string }).code,
  'convite de patrocinador': async () =>
    (await acceptSponsorInviteAction(null as never, form({ token: 'x'.repeat(43) })) as { code?: string }).code,
  'QR de estande': async () =>
    (await scanSponsorQrAction(null as never, form({ code: 'ABCD1234', consent: 'false' })) as { code?: string }).code,
  'minha agenda': async () => {
    try {
      await toggleFavoriteAction(
        form({
          eventId,
          activityId: randomUUID(),
          eventSlug: 'evento',
          intencao: 'adicionar',
          origem: 'MINHA_AGENDA',
        }),
      );
      return 'OK';
    } catch (error) {
      const url = decodeURIComponent((error as { url?: string }).url ?? '');
      return url.includes('acesso suspenso') ? 'TENANT_SUSPENDED' : `outro: ${url || String(error)}`;
    }
  },
};

beforeAll(async () => {
  const tenant = await adminPrisma.tenant.create({
    data: { slug: SLUG, name: `F168 ${RUN}`, status: 'ACTIVE' },
  });
  tenantId = tenant.id;
  sessao.email = `dona.f168-${RUN}@exemplo.test`;
  const user = await adminPrisma.user.create({
    data: { email: sessao.email, name: 'Dona da F168', emailVerified: true },
  });
  sessao.userId = user.id;
  await adminPrisma.userTenantProfile.create({
    data: { tenantId, userId: user.id, status: 'ACTIVE' },
  });
  const event = await adminPrisma.event.create({
    data: {
      tenantId,
      slug: `evento-${RUN}`,
      title: 'Evento F168',
      status: 'PUBLISHED',
      startsAt: new Date(Date.now() + 86_400_000),
      endsAt: new Date(Date.now() + 172_800_000),
      timezone: 'America/Bahia',
    },
  });
  eventId = event.id;
});

beforeEach(() => setStatus('ACTIVE'));

afterAll(async () => {
  await adminPrisma.tenant.delete({ where: { id: tenantId } });
  await adminPrisma.user.delete({ where: { id: sessao.userId } });
});

describe('matriz de portas', () => {
  for (const [nome, entrar] of Object.entries(PORTAS)) {
    it(`${nome}: ativa não responde suspensão; suspensa responde`, async () => {
      expect(await entrar()).not.toBe('TENANT_SUSPENDED');
      await setStatus('SUSPENDED');
      expect(await entrar()).toBe('TENANT_SUSPENDED');
    });
  }

  it.each(['PENDING', 'ARCHIVED'] as const)('%s também não opera (fail-closed)', async (status) => {
    await setStatus(status);
    expect(await PORTAS.guardAction!()).toBe('TENANT_SUSPENDED');
  });

  it('reativar devolve o acesso na requisição seguinte', async () => {
    await setStatus('SUSPENDED');
    expect(await PORTAS.guardAction!()).toBe('TENANT_SUSPENDED');
    await setStatus('ACTIVE');
    expect(await PORTAS.guardAction!()).toBe('OK');
  });

  it('as leituras públicas (getTenantContext) também somem', async () => {
    await setStatus('SUSPENDED');
    expect(await getTenantContext(SLUG)).toBeNull();
  });

  // FASE 175: antes, contava `context.reason === 'TENANT_SUSPENDED'` no texto do arquivo.
  // Agora chama as três ações de inscrição e lê a resposta que a pessoa recebe.
  it.each([
    ['inscrição no evento', registerForEventAction],
    ['inscrição na atividade', registerForActivityAction],
    ['dados da inscrição', completeEventRegistrationDataAction],
  ])('%s recebe a recusa da suspensão, e não uma volta pelo login', async (_porta, acao) => {
    await setStatus('SUSPENDED');
    const campos = { eventSlug: 'evento', activitySlug: 'atividade', consentData: 'on' };

    const resposta = await acao(null, form(campos));

    expect(resposta).toMatchObject({ ok: false, code: 'TENANT_SUSPENDED' });
  });
});

describe('transmissão aberta ANTES da suspensão', () => {
  it('o SSE do sorteio avisa e fecha quando a instituição é suspensa no meio', async () => {
    const response = await raffleLive.GET(
      new Request(`http://localhost/x?tenantSlug=${SLUG}&scope=EVENT`, {
        headers: { accept: 'text/event-stream' },
      }) as never,
      { params: Promise.resolve({ eventId }) } as never,
    );
    expect(response.headers.get('content-type')).toContain('text/event-stream');

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    await reader.read();
    await setStatus('SUSPENDED');

    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value);
    }
    expect(text).toContain('TENANT_SUSPENDED');
  }, 20_000);
});
