/**
 * FASE 204 — a limpeza das cópias antigas, contra um storage de verdade.
 *
 * O bucket é só deste teste. A recusa usa uma credencial inexistente: para o código, é a
 * mesma resposta da credencial sem permissão — o destino diz não.
 */
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { pruneSnapshots } from '../../ops/backup/snapshot';
import { createStore } from '../../ops/backup/store';
import { snapshotId, type BackupConfig } from '../../src/domain/platform/backup-rules';

const storage = {
  endpoint: process.env.S3_ENDPOINT ?? 'http://localhost:9000',
  region: process.env.S3_REGION ?? 'us-east-1',
  accessKey: process.env.S3_ACCESS_KEY ?? '',
  secretKey: process.env.S3_SECRET_KEY ?? '',
};
const bucket = `f204-limpeza-${randomUUID().slice(0, 8)}`;
const config: BackupConfig = {
  databaseUrl: 'postgresql://ausente/ausente',
  recipient: '',
  intervalMinutes: 360,
  prefix: 'teste',
  destination: { ...storage, bucket },
};

const client = new S3Client({
  endpoint: storage.endpoint,
  region: storage.region,
  forcePathStyle: true,
  credentials: { accessKeyId: storage.accessKey, secretAccessKey: storage.secretKey },
});

const keys = async () =>
  ((await client.send(new ListObjectsV2Command({ Bucket: bucket }))).Contents ?? []).map((item) => item.Key ?? '');

async function writeSnapshot(id: string) {
  const part = { bytes: 1, sha256: 'a'.repeat(64) };
  const manifest = { version: 1, id, database: part, inventory: part, files: { total: 0, copied: 0 } };
  for (const [name, Body] of [['refs.txt', 'vivo.age'], ['banco.age', 'x'], ['manifest.json', JSON.stringify(manifest)]] as const) {
    await client.send(new PutObjectCommand({ Bucket: bucket, Key: `teste/snapshots/${id}/${name}`, Body }));
  }
}

const NOW = new Date();
const old = snapshotId(new Date(NOW.getTime() - 60 * 3_600_000));
const older = snapshotId(new Date(NOW.getTime() - 60 * 3_600_000 - 60_000));

beforeAll(async () => {
  await client.send(new CreateBucketCommand({ Bucket: bucket }));
  await writeSnapshot(snapshotId(NOW));
});

afterAll(async () => {
  await createStore(storage).remove(bucket, await keys());
  await client.send(new DeleteBucketCommand({ Bucket: bucket }));
});

describe('limpeza das cópias antigas', () => {
  it('sem nada a apagar, ainda prova que PODE apagar', async () => {
    await expect(pruneSnapshots(config, NOW)).resolves.toEqual({ kept: 1, removed: 0, orphans: 0 });
    expect(await keys()).toHaveLength(3);
  });

  it('credencial recusada falha já na primeira cópia, e não só quando há o que apagar', async () => {
    const refused = { ...config, destination: { ...config.destination, secretKey: 'outra-senha-qualquer' } };
    await expect(pruneSnapshots(refused, NOW)).rejects.toThrow();
  });

  it('apaga a cópia repetida do mesmo período e deixa a mais nova', async () => {
    await writeSnapshot(older);
    await writeSnapshot(old);

    const result = await pruneSnapshots(config, NOW);
    const left = await keys();

    expect(result.removed).toBe(1);
    expect(left.some((key) => key.includes(older))).toBe(false);
    expect(left.filter((key) => key.includes(old))).toHaveLength(3);
  });
});
