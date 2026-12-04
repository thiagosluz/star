import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import sharp from 'sharp';

import { confirmAssetUpload, requestAssetUpload } from '../../src/lib/admin/asset-service';
import { RUN_ID, cleanupRun, createEvent, createTenant, e2eDb, trackTestUser, uniqueEmail } from './helpers';

/** FASE 171 — a capa enviada chega ao celular num tamanho de celular. */
test.afterAll(async () => cleanupRun());

async function photo(): Promise<Buffer> {
  // Ruído suavizado: comprime como foto, e não como cor chapada.
  const noise = await sharp({
    create: { width: 480, height: 270, channels: 3, background: '#888', noise: { type: 'gaussian', mean: 128, sigma: 60 } },
  }).png().toBuffer();
  return sharp(noise).resize(1920, 1080, { kernel: 'cubic' }).jpeg({ quality: 92 }).toBuffer();
}

test('a capa usa o tamanho da tela e a de antes continua abrindo', async ({ browser, baseURL }) => {
  const tenant = await createTenant({ label: 'f171-img', name: 'Instituição das imagens' });
  const event = await createEvent({ tenantId: tenant.id, slug: `capa-${RUN_ID}`, title: 'Evento com capa' });
  const actor = await e2eDb.user.create({ data: { name: 'Organizador', email: uniqueEmail('f171-img') } });
  trackTestUser(actor.id);

  const body = await photo();
  const ticket = await requestAssetUpload({
    tenantId: tenant.id, eventId: event.id, target: 'COVER', fileName: 'capa.jpg', mimeType: 'image/jpeg',
    sizeBytes: body.length, magicBytes: [...body.subarray(0, 16)],
  });
  if (!ticket.ok) throw new Error(ticket.message);
  const put = await fetch(ticket.uploadUrl, { method: 'PUT', headers: ticket.requiredHeaders, body: new Uint8Array(body) });
  expect(put.ok).toBe(true);
  const confirmed = await confirmAssetUpload({
    tenantId: tenant.id, eventId: event.id, actorId: actor.id, target: 'COVER', objectKey: ticket.objectKey,
    bucket: ticket.bucket, fileName: 'capa.jpg', mimeType: ticket.mimeType, sizeBytes: body.length,
    checksum: createHash('sha256').update(body).digest('hex'),
  });
  if (!confirmed.ok) throw new Error(confirmed.message);

  const setTheme = (coverImageUrl: string) => e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx.event.update({ where: { id: event.id }, data: { coverImageUrl, theme: { heroStyle: 'image' } } });
  });
  await setTheme(confirmed.url);

  const open = async (width: number, height: number, slug = event.slug) => {
    const context = await browser.newContext({ baseURL, viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    let bytes = 0;
    page.on('response', async (response) => {
      if (response.request().resourceType() === 'image') bytes += (await response.body().catch(() => Buffer.alloc(0))).length;
    });
    await page.goto(`/t/${tenant.slug}/eventos/${slug}`, { waitUntil: 'networkidle' });
    const cover = page.getByTestId('event-hero-cover');
    await expect(cover).toBeVisible();
    const state = await cover.evaluate((node) => {
      const image = node as HTMLImageElement;
      return { src: image.currentSrc, loaded: image.naturalWidth > 0, priority: image.fetchPriority };
    });
    await context.close();
    return { ...state, bytes };
  };

  const phone = await open(412, 915);
  const desktop = await open(1680, 1000);
  console.log(`[f171] capa: celular ${phone.bytes} B · monitor ${desktop.bytes} B`);

  expect(phone.src).toContain('.w480.webp');
  expect(phone.loaded).toBe(true);
  expect(phone.priority).toBe('high');
  expect(desktop.src).toMatch(/@1920x1080\.webp$/);
  expect(phone.bytes).toBeLessThan(desktop.bytes / 3);

  // Uma imagem de antes da fase: sem a marca no nome, um `src` só.
  const legacy = await createEvent({ tenantId: tenant.id, slug: `antiga-${RUN_ID}`, title: 'Evento antigo' });
  await e2eDb.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
    await tx.event.update({
      where: { id: legacy.id },
      data: { coverImageUrl: confirmed.url.replace('.webp', '.w960.webp'), theme: { heroStyle: 'image' } },
    });
  });
  const old = await open(412, 915, legacy.slug);
  expect(old.loaded).toBe(true);
  expect(old.src).toContain('.w960.webp');
});
