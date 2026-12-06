/**
 * FASE 182 (P0-3 / P0-4 · ADR-642) — a página pública do evento não se contradiz.
 *
 * Evento em andamento com três atividades: uma que já passou, uma aberta (entra pela
 * inscrição no evento) e um minicurso de amanhã. Antes, as três ofereciam
 * "Inscrever-se"; agora cada uma diz a verdade que o servidor aplicaria.
 */
import { expect, test } from '@playwright/test';

import { RUN_ID, cleanupRun, createActivity, createEvent, createTenant } from './helpers';

let tenantSlug: string;
let eventSlug: string;
const ids: Record<'passada' | 'aberta' | 'minicurso', string> = { passada: '', aberta: '', minicurso: '' };

test.beforeAll(async () => {
  const tenant = await createTenant({ label: 'f182-vitrine', name: `Vitrine F182 ${RUN_ID}` });
  tenantSlug = tenant.slug;
  eventSlug = `f182-vitrine-${RUN_ID}`;

  const event = await createEvent({
    tenantId: tenant.id,
    slug: eventSlug,
    title: `Evento em andamento ${RUN_ID}`,
    status: 'IN_PROGRESS',
    startsAt: new Date(Date.now() - 2 * 86_400_000),
    endsAt: new Date(Date.now() + 3 * 86_400_000),
  });

  ids.passada = (
    await createActivity({ tenantId: tenant.id, eventId: event.id, slug: 'ontem', title: 'Oficina de ontem', startsAtOffsetDays: -1 })
  ).id;
  ids.aberta = (
    await createActivity({
      tenantId: tenant.id,
      eventId: event.id,
      slug: 'palestra',
      title: 'Palestra aberta',
      startsAtOffsetDays: 1,
      requiresRegistration: false,
      type: 'LECTURE',
      capacity: null,
    })
  ).id;
  ids.minicurso = (
    await createActivity({ tenantId: tenant.id, eventId: event.id, slug: 'minicurso', title: 'Minicurso de amanhã', startsAtOffsetDays: 1 })
  ).id;
});

test.afterAll(async () => {
  await cleanupRun();
});

test('cada atividade diz o que dá para fazer, e a programação explica o modelo uma vez', async ({ page }) => {
  await page.goto(`/t/${tenantSlug}/eventos/${eventSlug}`);

  const passada = page.getByTestId(`atividade-acao-${ids.passada}`);
  await expect(passada).toHaveText('Encerrada');
  await expect(passada).not.toHaveAttribute('href', /.*/);

  await expect(page.getByTestId(`atividade-acao-${ids.aberta}`)).toHaveText('Incluída na inscrição do evento');

  const minicurso = page.getByTestId(`atividade-acao-${ids.minicurso}`);
  await expect(minicurso).toHaveText('Inscrever-se');
  await expect(minicurso).toHaveAttribute('href', new RegExp(`/eventos/${eventSlug}/atividades/minicurso$`));

  await expect(page.locator('#programacao')).toContainText(
    '1. Inscreva-se no evento · 2. Escolha os minicursos e oficinas com vaga.',
  );
});
