/**
 * FASE 174 — `storage:reconcile` com EXCLUSÃO, contra o MinIO e o banco reais.
 *
 * Sobe um objeto de cada tipo que a versão anterior apagaria por engano (foto de pessoa,
 * imagem da página da instituição, arte do modelo de certificado no bucket de certificados,
 * prefixo desconhecido) e dois que são lixo de verdade (foto de quem não existe, `.svg` sem
 * o PDF). Roda com exclusão — recortada aos prefixos deste teste, para não tocar no resto do
 * storage de quem roda a suíte — e confere objeto a objeto o que ficou.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminPrisma } from '../../src/lib/db/admin-client';
import { reconcilePlatformStorage } from '../../src/lib/platform/storage-reconciliation-service';
import { BUCKETS, deleteObject, inspectObject, putObjectBuffer } from '../../src/lib/storage/s3-client';

const RUN = randomUUID().slice(0, 8);
const tenantId = randomUUID();
const userId = randomUUID();
const templateId = randomUUID();
const sumido = randomUUID();
const desconhecido = `f174-desconhecido-${RUN}/`;

let objetos: { nome: string; bucket: string; key: string; fica: boolean }[] = [];

beforeAll(async () => {
  await adminPrisma.tenant.create({
    data: { id: tenantId, slug: `f174-storage-${RUN}`, name: `Instituição F174 ${RUN}`, status: 'ACTIVE', plan: 'FREE' },
  });
  await adminPrisma.user.create({
    data: { id: userId, name: 'Pessoa F174', email: `f174.storage.${RUN}@exemplo.test` },
  });

  const arte = `tenants/${tenantId}/certificate-templates/${templateId}/fundo.jpg`;
  await adminPrisma.certificateTemplate.create({
    data: {
      id: templateId,
      tenantId,
      name: 'Modelo F174',
      backgroundBytes: BigInt(4),
      layout: { background: { objectKey: arte, checksum: '0'.repeat(64), widthPx: 10, heightPx: 10, orientation: 1 } },
    },
  });

  objetos = [
    { nome: 'arte do modelo (bucket de certificados)', bucket: BUCKETS.certificates(), key: arte, fica: true },
    { nome: 'foto de quem existe', bucket: BUCKETS.assets(), key: `users/${userId}/avatar/f174.webp`, fica: true },
    { nome: 'página de quem existe', bucket: BUCKETS.assets(), key: `tenants/${tenantId}/pagina/logo/f174.webp`, fica: true },
    { nome: 'prefixo desconhecido', bucket: BUCKETS.assets(), key: `${desconhecido}arquivo.txt`, fica: true },
    { nome: 'foto de quem não existe', bucket: BUCKETS.assets(), key: `users/${sumido}/avatar/f174.webp`, fica: false },
    {
      nome: '.svg sem o PDF',
      bucket: BUCKETS.certificates(),
      key: `tenants/${tenantId}/events/${randomUUID()}/certificates/${randomUUID()}/certificado.svg`,
      fica: false,
    },
  ];

  for (const objeto of objetos) {
    await putObjectBuffer({ bucket: objeto.bucket, objectKey: objeto.key, body: Buffer.from('f174'), contentType: 'application/octet-stream' });
  }
});

afterAll(async () => {
  for (const objeto of objetos) await deleteObject(objeto.bucket, objeto.key).catch(() => undefined);
  await adminPrisma.tenant.deleteMany({ where: { id: tenantId } });
  await adminPrisma.user.deleteMany({ where: { id: userId } });
});

describe('F174 · reconciliação com exclusão real', () => {
  it('apaga só o lixo: foto sem pessoa e .svg sem PDF; o resto continua no bucket', async () => {
    const resultado = await reconcilePlatformStorage({
      deleteOrphans: true,
      // Os objetos acabaram de nascer: "daqui a dois dias" os tira da carência.
      now: new Date(Date.now() + 48 * 3_600_000),
      prefixes: [`tenants/${tenantId}/`, `users/${userId}/`, `users/${sumido}/`, desconhecido],
    });

    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;
    expect(resultado.result.failedDeletes).toBe(0);
    expect(resultado.result.deletedOrphans).toBe(2);
    expect(resultado.result.report.unclassified.map((o) => o.key)).toContain(`${desconhecido}arquivo.txt`);

    for (const objeto of objetos) {
      const existe = (await inspectObject(objeto.bucket, objeto.key)).exists;
      expect(existe, objeto.nome).toBe(objeto.fica);
    }
  });
});
