/**
 * Cartas · Fase 4 — a imagem de story (9:16) da carta compartilhada.
 *
 * Mesma porta do link: só sai imagem de link aberto; revogado responde 404. O
 * evento da carta assina a imagem, e o nome segue a régua pública do link.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import {
  ensureCardShareLink,
  readSharedCard,
  revokeCardShareLink,
} from '../../src/lib/gamification/card-share-service';
import { GET } from '../../src/app/t/[tenantSlug]/(public)/carta/[token]/story/route';

const RUN = randomUUID().slice(0, 8);
const tenantId = randomUUID();
const tenantSlug = `story-${RUN}`;
const userId = randomUUID();
const userCardId = randomUUID();
const eventId = randomUUID();

/** Largura e altura direto do cabeçalho IHDR do PNG. */
function pngSize(bytes: Uint8Array): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function story(token: string) {
  return GET(new Request(`http://localhost/t/${tenantSlug}/carta/${token}/story`), {
    params: Promise.resolve({ tenantSlug, token }),
  });
}

beforeAll(async () => {
  await adminPrisma.tenant.create({
    data: {
      id: tenantId,
      slug: tenantSlug,
      name: `Instituição Story ${RUN}`,
      status: 'ACTIVE',
      plan: 'FREE',
    },
  });
  await adminPrisma.event.create({
    data: {
      id: eventId,
      tenantId,
      slug: `congresso-${RUN}`,
      title: 'Congresso de Cartas 2026',
      status: 'PUBLISHED',
      startsAt: new Date('2026-12-01T12:00:00Z'),
      endsAt: new Date('2026-12-20T12:00:00Z'),
    },
  });
  await adminPrisma.user.create({
    data: {
      id: userId,
      name: 'Ana Story',
      email: `story.${RUN}@exemplo.test`,
      emailVerified: true,
      publicHandle: `ana-story-${RUN}`,
    },
  });
  await adminPrisma.userTenantProfile.create({
    data: {
      id: randomUUID(),
      tenantId,
      userId,
      status: 'ACTIVE',
      joinedAt: new Date(),
    },
  });

  const templateId = randomUUID();
  await withTenant(tenantId, async (tx) => {
    await tx.cardTemplate.create({
      data: {
        id: templateId,
        tenantId,
        eventId,
        slug: 'autora-do-congresso',
        name: 'Autora do Congresso',
        rarity: 'EPIC',
        trigger: 'MANUAL_GRANT',
      },
    });
    await tx.userCard.create({
      data: {
        id: userCardId,
        tenantId,
        userId,
        cardTemplateId: templateId,
        quantity: 1,
        isFoil: true,
        level: 3,
        source: 'MANUAL_GRANT',
        grantedAt: new Date('2026-12-10T15:00:00Z'),
      },
    });
  });
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { id: userId } });
  await adminPrisma.$disconnect();
});

describe('imagem de story da carta (Fase 4)', () => {
  it('o link aberto gera o PNG 1080×1920 e a carta traz o evento', async () => {
    const created = await ensureCardShareLink({
      tenantId,
      userId,
      tenantSlug,
      tenantName: `Instituição Story ${RUN}`,
      userCardId,
    });
    expect(created.ok, created.ok ? 'ok' : created.message).toBe(true);
    if (!created.ok) return;
    const token = (created.state.url ?? '').split('/').pop() ?? '';

    const shared = await readSharedCard({
      tenantId,
      token,
      timezone: 'America/Sao_Paulo',
    });
    expect(shared.ok).toBe(true);
    if (!shared.ok) return;
    expect(shared.card.eventTitle).toBe('Congresso de Cartas 2026');

    const response = await story(token);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('image/png');
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(pngSize(bytes)).toEqual({ width: 1080, height: 1920 });

    // Evento de volta a rascunho: o título deixa de ser público e some da carta.
    await adminPrisma.event.update({
      where: { id: eventId },
      data: { status: 'DRAFT' },
    });
    const draft = await readSharedCard({
      tenantId,
      token,
      timezone: 'America/Sao_Paulo',
    });
    expect(draft.ok && draft.card.eventTitle).toBeNull();
    await adminPrisma.event.update({
      where: { id: eventId },
      data: { status: 'PUBLISHED' },
    });

    // Revogou o link, acabou a imagem também.
    const linkId = created.state.linkId;
    expect(linkId).toBeTruthy();
    const revoked = await revokeCardShareLink({
      tenantId,
      userId,
      linkId: linkId!,
    });
    expect(revoked.ok).toBe(true);
    expect((await story(token)).status).toBe(404);
  });

  it('token inválido responde 404, sem imagem', async () => {
    expect((await story('nao-existe')).status).toBe(404);
  });
});
