/**
 * Testes de integração — Fatia 1 (C1: Storage cross-tenant, H1: SSRF OG, DB-1: Privilégios Postgres).
 */
import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { systemClient, withTenant } from '../../src/lib/db/tenant-client';
import { confirmUpload, createSubmission } from '../../src/lib/review/submission-service';
import {
  BUCKETS,
  buildPublicAssetUrl,
  deleteObject,
  inspectObject,
  putObjectBuffer,
} from '../../src/lib/storage/s3-client';
import {
  extractTrustedAssetKey,
  resolveSafeCardOgImage,
} from '../../src/lib/gamification/card-og-image';

const RUN = randomUUID().slice(0, 8);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
const CHECKSUM = createHash('sha256').update(PDF).digest('hex');

let tenantAId: string;
let tenantBId: string;
let userAId: string;
let userBId: string;
let eventAId: string;
let eventBId: string;
let trackAId: string;
let trackBId: string;
let subAId: string;
let subBId: string;

const cleanupObjects: Array<{ bucket: string; key: string }> = [];

beforeAll(async () => {
  tenantAId = randomUUID();
  tenantBId = randomUUID();
  userAId = randomUUID();
  userBId = randomUUID();
  eventAId = randomUUID();
  eventBId = randomUUID();
  trackAId = randomUUID();
  trackBId = randomUUID();

  await adminPrisma.user.createMany({
    data: [
      { id: userAId, name: 'Autor A', email: `f191.a.${RUN}@exemplo.test`, emailVerified: true },
      { id: userBId, name: 'Autor B', email: `f191.b.${RUN}@exemplo.test`, emailVerified: true },
    ],
  });

  await adminPrisma.tenant.createMany({
    data: [
      { id: tenantAId, slug: `f191-a-${RUN}`, name: `Instituição A ${RUN}`, status: 'ACTIVE', plan: 'PROFESSIONAL' },
      { id: tenantBId, slug: `f191-b-${RUN}`, name: `Instituição B ${RUN}`, status: 'ACTIVE', plan: 'PROFESSIONAL' },
    ],
  });

  await adminPrisma.userTenantProfile.createMany({
    data: [
      { id: randomUUID(), tenantId: tenantAId, userId: userAId, kind: 'PARTICIPANT', status: 'ACTIVE', joinedAt: new Date() },
      { id: randomUUID(), tenantId: tenantBId, userId: userBId, kind: 'PARTICIPANT', status: 'ACTIVE', joinedAt: new Date() },
    ],
  });

  for (const [tId, eId, trId] of [
    [tenantAId, eventAId, trackAId],
    [tenantBId, eventBId, trackBId],
  ] as const) {
    await withTenant(tId, async (tx) => {
      await tx.event.create({
        data: {
          id: eId,
          tenantId: tId,
          slug: `ev-${RUN}`,
          title: `Evento ${RUN}`,
          status: 'REGISTRATION_OPEN',
          modality: 'IN_PERSON',
          timezone: 'America/Bahia',
          startsAt: new Date(Date.now() + 15 * 86_400_000),
          endsAt: new Date(Date.now() + 16 * 86_400_000),
        },
      });
      await tx.track.create({
        data: {
          id: trId,
          tenantId: tId,
          eventId: eId,
          slug: `trilha-${RUN}`,
          name: 'Trilha Geral',
          requiresBlindReview: false,
          requiredReviews: 1,
          maxSubmissionsPerAuthor: 5,
          acceptanceThreshold: 70,
          rejectThreshold: 45,
        },
      });
    });
  }

  const subA = await createSubmission({
    tenantId: tenantAId,
    eventId: eventAId,
    userId: userAId,
    trackId: trackAId,
    title: 'Submissão A válida para teste de upload',
    abstract:
      'Este resumo existe para testar a proteção de destino no armazenamento e tem mais de cento e cinquenta caracteres exigidos pela regra de submissão da plataforma.',
    keywords: ['segurança', 'storage', 'tenant'],
  });
  const subB = await createSubmission({
    tenantId: tenantBId,
    eventId: eventBId,
    userId: userBId,
    trackId: trackBId,
    title: 'Submissão B válida para teste de upload',
    abstract:
      'Este resumo existe para testar a proteção de destino no armazenamento e tem mais de cento e cinquenta caracteres exigidos pela regra de submissão da plataforma.',
    keywords: ['segurança', 'storage', 'tenant'],
  });
  if (!subA.ok || !subB.ok) throw new Error('Falha ao criar submissões de fixture');
  subAId = subA.id;
  subBId = subB.id;
});

afterAll(async () => {
  for (const item of cleanupObjects) {
    await deleteObject(item.bucket, item.key).catch(() => {});
  }
  await adminPrisma.tenant.deleteMany({ where: { id: { in: [tenantAId, tenantBId] } } });
  await adminPrisma.user.deleteMany({ where: { id: { in: [userAId, userBId] } } });
});

describe('C1 — confirmUpload bloqueia exclusão e leitura cross-tenant no storage', () => {
  it('recusa bucket diferente de submissions e chave de outro tenant sem tocar nem apagar o objeto alheio', async () => {
    const foreignKey = `tenants/${tenantBId}/eventos/${eventBId}/submissoes/${subBId}/blind_pdf/v1/alvo.pdf`;
    await putObjectBuffer({
      bucket: BUCKETS.submissions(),
      objectKey: foreignKey,
      body: PDF,
      contentType: 'application/pdf',
    });
    cleanupObjects.push({ bucket: BUCKETS.submissions(), key: foreignKey });

    const certKey = `tenants/${tenantBId}/certificados/alvo-${RUN}.pdf`;
    await putObjectBuffer({
      bucket: BUCKETS.certificates(),
      objectKey: certKey,
      body: PDF,
      contentType: 'application/pdf',
    });
    cleanupObjects.push({ bucket: BUCKETS.certificates(), key: certKey });

    // Tentativa 1: mesmo bucket, objectKey de submissão do tenant B + checksum errado (antes apagaria!)
    const crossTenant = await confirmUpload({
      tenantId: tenantAId,
      submissionId: subAId,
      userId: userAId,
      kind: 'BLIND_PDF',
      objectKey: foreignKey,
      bucket: BUCKETS.submissions(),
      fileName: 'alvo.pdf',
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
      checksum: 'f'.repeat(64),
      version: 1,
    });

    expect(crossTenant.ok).toBe(false);
    if (!crossTenant.ok) expect(crossTenant.code).toBe('INVALID_INPUT');
    expect((await inspectObject(BUCKETS.submissions(), foreignKey)).exists).toBe(true);

    // Tentativa 2: bucket de certificados com tamanho certo para tentar anexar/ler documento alheio
    const crossBucket = await confirmUpload({
      tenantId: tenantAId,
      submissionId: subAId,
      userId: userAId,
      kind: 'BLIND_PDF',
      objectKey: certKey,
      bucket: BUCKETS.certificates(),
      fileName: 'cert.pdf',
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
      checksum: CHECKSUM,
      version: 1,
    });

    expect(crossBucket.ok).toBe(false);
    if (!crossBucket.ok) expect(crossBucket.code).toBe('INVALID_INPUT');
    expect((await inspectObject(BUCKETS.certificates(), certKey)).exists).toBe(true);

    // Tentativa 3: tipo MIME inválido no próprio prefixo
    const badMime = await confirmUpload({
      tenantId: tenantAId,
      submissionId: subAId,
      userId: userAId,
      kind: 'BLIND_PDF',
      objectKey: `tenants/${tenantAId}/eventos/${eventAId}/submissoes/${subAId}/blind_pdf/v1/x.html`,
      bucket: BUCKETS.submissions(),
      fileName: 'x.html',
      mimeType: 'text/html',
      sizeBytes: PDF.length,
      checksum: CHECKSUM,
      version: 1,
    });

    expect(badMime.ok).toBe(false);
    if (!badMime.ok) expect(badMime.code).toBe('FILE_INVALID');
  });
});

describe('H1 — SSRF bloqueado no OpenGraph da carta', () => {
  it('ignora URLs internas ou externas não confiáveis e embute apenas arte do bucket assets via S3 interno', async () => {
    const assetsBucket = BUCKETS.assets();
    const origins = new Set(['http://localhost:9000']);

    expect(extractTrustedAssetKey('http://127.0.0.1:3000/api/metrics', assetsBucket, origins)).toBeNull();
    expect(extractTrustedAssetKey('http://169.254.169.254/latest/meta-data', assetsBucket, origins)).toBeNull();
    expect(extractTrustedAssetKey('https://atacante.exemplo/imagem.png', assetsBucket, origins)).toBeNull();
    expect(extractTrustedAssetKey(`http://localhost:9000/${assetsBucket}/../submissions/a.png`, assetsBucket, origins)).toBeNull();

    // URL interna/SSRF no serviço real não falha nem faz HTTP externo: devolve null
    expect(await resolveSafeCardOgImage('http://127.0.0.1:3000/api/metrics')).toBeNull();

    // Arte real no bucket `assets` (em WebP, como grava a F46) vira data URI PNG
    const webp = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 30, g: 64, b: 175 } },
    })
      .webp()
      .toBuffer();
    const key = `tenants/${tenantAId}/eventos/${eventAId}/midia/f191-og-${RUN}.webp`;
    await putObjectBuffer({
      bucket: assetsBucket,
      objectKey: key,
      body: webp,
      contentType: 'image/webp',
    });
    cleanupObjects.push({ bucket: assetsBucket, key });

    const dataUri = await resolveSafeCardOgImage(buildPublicAssetUrl(assetsBucket, key));
    expect(dataUri).toMatch(/^data:image\/png;base64,/);
  });
});

describe('DB-1 — Role de runtime sem acesso a account, verification, session e DELETE em user', () => {
  it('recusa SELECT em account/verification/session e DELETE em user pela conexão eventflow_app', async () => {
    const runtime = systemClient();

    await expect(runtime.account.findFirst()).rejects.toThrow();
    await expect(runtime.verification.findFirst()).rejects.toThrow();
    await expect(runtime.session.findFirst()).rejects.toThrow();
    await expect(
      withTenant(tenantAId, (tx) => tx.user.deleteMany({ where: { id: userAId } })),
    ).rejects.toThrow();
  });
});
