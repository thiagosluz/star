/**
 * FASE 183 — P1 do organizador, contra o banco real (RLS + FORCE, role de runtime).
 *
 *  • a caixa de saída pagina: `offset` + `total`, ordem estável por (createdAt, id),
 *    e o resumo por situação continua sendo da instituição inteira (ADR-650);
 *  • a prévia do editor da página mostra os eventos REAIS mesmo com a página nunca
 *    publicada — e só os que o público veria (ADR-651).
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { withTenant } from '../../src/lib/db/tenant-client';
import { listEmailMessages } from '../../src/lib/communication/email-service';
import { getTenantEventGroupsForPreview } from '../../src/lib/tenancy/tenant-public-page-view';

const RUN = randomUUID().slice(0, 8);
let tenantId: string;

const days = (n: number) => new Date(Date.now() + n * 86_400_000);

beforeAll(async () => {
  tenantId = randomUUID();
  await adminPrisma.tenant.create({
    data: {
      id: tenantId,
      slug: `f183-${RUN}`,
      name: `Instituição F183 ${RUN}`,
      status: 'ACTIVE',
      plan: 'PROFESSIONAL',
      timezone: 'America/Bahia',
      isPublic: false,
    },
  });

  /** 25 mensagens: 22 enviadas e 3 com falha, um segundo de distância entre elas. */
  const base = Date.now() - 3_600_000;
  await withTenant(tenantId, (tx) =>
    tx.emailMessage.createMany({
      data: Array.from({ length: 25 }, (_, indice) => ({
        tenantId,
        to: `pessoa${indice}.${RUN}@exemplo.test`,
        template: 'TEST',
        subject: `Mensagem ${indice}`,
        html: '<p>oi</p>',
        text: 'oi',
        status: indice < 3 ? ('FAILED' as const) : ('SENT' as const),
        createdAt: new Date(base + indice * 1000),
      })),
    }),
  );

  const evento = (slug: string, status: 'DRAFT' | 'REGISTRATION_OPEN', inicio: number) =>
    withTenant(tenantId, (tx) =>
      tx.event.create({
        data: {
          tenantId,
          slug: `${slug}-${RUN}`,
          title: `Evento ${slug}`,
          status,
          modality: 'IN_PERSON',
          timezone: 'America/Bahia',
          startsAt: days(inicio),
          endsAt: days(inicio + 1),
          confirmedCount: 0,
        },
      }),
    );
  await evento('aberto', 'REGISTRATION_OPEN', 10);
  await evento('em-curso', 'REGISTRATION_OPEN', -0.5);
  await evento('rascunho', 'DRAFT', 20);
});

afterAll(async () => {
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.$disconnect();
});

describe('caixa de saída paginada (ADR-650)', () => {
  it('a primeira página traz 20, o total é 25 e a ordem é da mais nova para a mais antiga', async () => {
    const pagina = await listEmailMessages({ tenantId, limit: 20, offset: 0 });
    expect(pagina.total).toBe(25);
    expect(pagina.rows).toHaveLength(20);
    expect(pagina.rows[0]?.subject).toBe('Mensagem 24');
    expect(pagina.rows[19]?.subject).toBe('Mensagem 5');
  });

  it('a segunda página traz o resto, sem repetir nem pular', async () => {
    const primeira = await listEmailMessages({ tenantId, limit: 20, offset: 0 });
    const segunda = await listEmailMessages({ tenantId, limit: 20, offset: 20 });
    expect(segunda.rows.map((linha) => linha.subject)).toEqual([
      'Mensagem 4',
      'Mensagem 3',
      'Mensagem 2',
      'Mensagem 1',
      'Mensagem 0',
    ]);
    const ids = new Set([...primeira.rows, ...segunda.rows].map((linha) => linha.id));
    expect(ids.size).toBe(25);
  });

  it('o filtro muda o total, e o resumo continua o da instituição inteira', async () => {
    const falhas = await listEmailMessages({ tenantId, status: 'FAILED', limit: 20 });
    expect(falhas.total).toBe(3);
    expect(falhas.rows.every((linha) => linha.status === 'FAILED')).toBe(true);
    expect(falhas.summary).toMatchObject({ sent: 22, failed: 3 });
  });

  it('offset negativo ou quebrado vira zero', async () => {
    const pagina = await listEmailMessages({ tenantId, limit: 20, offset: -40 });
    expect(pagina.rows[0]?.subject).toBe('Mensagem 24');
  });
});

describe('prévia do editor da página com eventos reais (ADR-651)', () => {
  it('sem página publicada, a prévia mostra os eventos que o público veria — e não o rascunho', async () => {
    const tenant = await adminPrisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const grupos = await getTenantEventGroupsForPreview({
      tenantId,
      slug: tenant.slug,
      name: tenant.name,
      timezone: 'America/Bahia',
      logoUrl: null,
      primaryColor: null,
      description: null,
    });

    expect(grupos.total).toBe(2);
    const titulos = [...grupos.upcoming.events, ...grupos.ongoing.events].map((evento) => evento.title);
    expect(titulos).toContain('Evento aberto');
    expect(titulos).toContain('Evento em-curso');
    expect(titulos).not.toContain('Evento rascunho');
    expect(grupos.ongoing.events.map((evento) => evento.title)).toEqual(['Evento em-curso']);
  });
});
