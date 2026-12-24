/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  TIRAR UM INSTANTÂNEO (FASE 170 · ADR-595)
 *
 *  O BANCO VEM ANTES DOS ARQUIVOS: todo arquivo citado na cópia do banco já existia quando
 *  os arquivos foram lidos. Na ordem inversa, o envio feito no meio viraria uma linha
 *  apontando para o nada.
 *
 *  As contagens e o `pg_dump` usam o MESMO instantâneo do PostgreSQL: é o que deixa a
 *  restauração ser conferida com igualdade exata, com o sistema em uso.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { createHash } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';

import pg from 'pg';

import {
  BACKUP_FORMAT_VERSION,
  BACKUP_ORPHAN_GRACE_HOURS,
  parseBackupManifest,
  snapshotDate,
  snapshotId,
  snapshotsToKeep,
  type BackupConfig,
  type BackupManifest,
} from '../../src/domain/platform/backup-rules.ts';
import { encryptStep, measureFile, pipeToFile, postgresEnv, withTempDir } from './shell.ts';
import { createStore, eachLimited, type Store, type StoreConfig } from './store.ts';

export interface InventoryFile {
  bucket: string;
  key: string;
  size: number;
  object: string;
  contentType: string | null;
  cacheControl: string | null;
  contentDisposition: string | null;
  metadata: Record<string, string>;
}

export interface Inventory {
  tables: Record<string, number>;
  files: Omit<InventoryFile, 'contentType' | 'cacheControl' | 'contentDisposition' | 'metadata'>[];
}

export interface Source {
  store: StoreConfig;
  buckets: string[];
}

export const paths = (prefix: string) => {
  const root = prefix ? `${prefix}/` : '';
  return {
    snapshots: `${root}snapshots/`,
    objects: `${root}objects/`,
    snapshot: (id: string, name: string) => `${root}snapshots/${id}/${name}`,
    object: (name: string) => `${root}objects/${name}`,
  };
};

/** O nome no destino não revela instituição nem arquivo, e muda quando o conteúdo muda. */
function objectName(bucket: string, key: string, etag: string): string {
  return `${createHash('sha256').update(`${bucket}\0${key}\0${etag}`).digest('hex')}.age`;
}

export async function countTables(client: pg.Client): Promise<Record<string, number>> {
  const { rows } = await client.query<{ name: string }>(
    `SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') ORDER BY 1`,
  );
  const counts: Record<string, number> = {};
  for (const { name } of rows) {
    const result = await client.query<{ total: string }>(
      `SELECT count(*) AS total FROM public.${client.escapeIdentifier(name)}`,
    );
    counts[name] = Number(result.rows[0]?.total ?? 0);
  }
  return counts;
}

async function dumpDatabase(config: BackupConfig, file: string): Promise<Record<string, number>> {
  const client = new pg.Client({ connectionString: config.databaseUrl });
  await client.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows } = await client.query<{ id: string }>('SELECT pg_export_snapshot() AS id');
    const tables = await countTables(client);

    await pipeToFile(
      [
        {
          command: 'pg_dump',
          args: ['--format=custom', `--snapshot=${rows[0]!.id}`, '--lock-wait-timeout=60s'],
          env: postgresEnv(config.databaseUrl),
        },
        encryptStep(config.recipient),
      ],
      null,
      file,
    );
    return tables;
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function copyFiles(config: BackupConfig, source: Source, destination: Store, dir: string) {
  const origin = createStore(source.store);
  const where = paths(config.prefix);
  const bucket = config.destination.bucket;
  const existing = new Set((await destination.list(bucket, where.objects)).map((item) => item.key));

  const files: Inventory['files'] = [];
  let copied = 0;

  for (const from of source.buckets) {
    await eachLimited(await origin.list(from), 6, async (item) => {
      const name = objectName(from, item.key, item.etag);

      if (!existing.has(where.object(name))) {
        const temp = path.join(dir, name);
        const current = await origin.read(from, item.key);
        // Trocado entre a listagem e a leitura: o nome mentiria sobre o conteúdo.
        if (current.etag !== item.etag) {
          current.body.destroy();
          throw new Error('um arquivo mudou durante a cópia; a próxima passada o alcança');
        }
        await pipeToFile([encryptStep(config.recipient)], current.body, temp);

        // Os cabeçalhos vão cifrados ao lado: o nome original está no Content-Disposition.
        const headers = path.join(dir, `${name}.json`);
        await writeFile(
          headers,
          JSON.stringify({
            contentType: current.contentType,
            cacheControl: current.cacheControl,
            contentDisposition: current.contentDisposition,
            metadata: current.metadata,
          }),
          { mode: 0o600 },
        );
        await pipeToFile([encryptStep(config.recipient)], createReadStream(headers), `${headers}.age`);
        await destination.putFile(bucket, where.object(`${name}.meta`), `${headers}.age`);
        // O conteúdo por último: a presença dele é o que diz "já copiado".
        await destination.putFile(bucket, where.object(name), temp, {
          contentType: 'application/octet-stream',
        });
        copied += 1;
        await Promise.all([temp, headers, `${headers}.age`].map((file) => rm(file, { force: true })));
      }

      files.push({ bucket: from, key: item.key, size: item.size, object: name });
    });
  }

  return { files, copied };
}

export async function takeSnapshot(config: BackupConfig, source: Source, now = new Date()): Promise<BackupManifest> {
  const destination = createStore(config.destination);
  const bucket = config.destination.bucket;
  const where = paths(config.prefix);
  const id = snapshotId(now);

  return withTempDir(async (dir) => {
    const dump = path.join(dir, 'database.dump.age');
    const tables = await dumpDatabase(config, dump);
    const { files, copied } = await copyFiles(config, source, destination, dir);

    const plain = path.join(dir, 'inventory.json');
    const inventory = path.join(dir, 'inventory.json.age');
    await writeFile(plain, JSON.stringify({ tables, files } satisfies Inventory), { mode: 0o600 });
    await pipeToFile([encryptStep(config.recipient)], createReadStream(plain), inventory);

    await destination.putFile(bucket, where.snapshot(id, 'database.dump.age'), dump);
    await destination.putFile(bucket, where.snapshot(id, 'inventory.json.age'), inventory);
    // Às claras de propósito: a limpeza roda aqui, sem a chave que abre o inventário.
    await destination.putText(bucket, where.snapshot(id, 'refs.txt'), files.map((file) => file.object).join('\n'));

    const manifest: BackupManifest = {
      version: BACKUP_FORMAT_VERSION,
      id,
      database: await measureFile(dump),
      inventory: await measureFile(inventory),
      files: { total: files.length, copied },
    };
    await destination.putText(bucket, where.snapshot(id, 'manifest.json'), JSON.stringify(manifest));
    return manifest;
  });
}

/** Só instantâneos COM manifesto válido, do mais novo para o mais velho. */
export async function listSnapshots(config: BackupConfig): Promise<BackupManifest[]> {
  const store = createStore(config.destination);
  const where = paths(config.prefix);
  const found: BackupManifest[] = [];

  for (const item of await store.list(config.destination.bucket, where.snapshots)) {
    if (!item.key.endsWith('/manifest.json')) continue;
    const manifest = parseBackupManifest(await store.readText(config.destination.bucket, item.key));
    if (manifest) found.push(manifest);
  }
  return found.sort((a, b) => b.id.localeCompare(a.id));
}

/** Aplica a retenção. Chamado só DEPOIS de um instantâneo novo concluído. */
export async function pruneSnapshots(config: BackupConfig, now = new Date()) {
  const store = createStore(config.destination);
  const bucket = config.destination.bucket;
  const where = paths(config.prefix);
  const graceEnd = now.getTime() - BACKUP_ORPHAN_GRACE_HOURS * 3_600_000;

  const complete = (await listSnapshots(config)).map((manifest) => manifest.id);
  const keep = snapshotsToKeep(complete, now);
  const entries = await store.list(bucket, where.snapshots);

  const discard = entries.filter(({ key }) => {
    const id = key.slice(where.snapshots.length).split('/')[0] ?? '';
    const date = snapshotDate(id);
    if (!date || keep.has(id)) return false;
    return complete.includes(id) || date.getTime() < graceEnd;
  });
  // O manifesto sai primeiro: remoção interrompida não pode deixar um instantâneo "completo".
  const isManifest = (key: string) => key.endsWith('/manifest.json');
  await store.remove(bucket, discard.map((item) => item.key).filter(isManifest));
  await store.remove(bucket, discard.map((item) => item.key).filter((key) => !isManifest(key)));

  // Referências lidas por último, de TUDO o que restou (inclusive cópia em andamento).
  const referenced = new Set<string>();
  for (const item of await store.list(bucket, where.snapshots)) {
    if (!item.key.endsWith('/refs.txt')) continue;
    for (const name of (await store.readText(bucket, item.key)).split('\n')) if (name) referenced.add(name);
  }
  const orphans = (await store.list(bucket, where.objects)).filter(
    (item) =>
      item.modifiedAt.getTime() < graceEnd &&
      !referenced.has(item.key.slice(where.objects.length).replace(/\.meta$/, '')),
  );
  await store.remove(bucket, orphans.map((item) => item.key));

  // Nos primeiros dias não há o que apagar. Sem esta prova, a credencial sem permissão só
  // apareceria depois de as cópias começarem a se acumular.
  if (discard.length + orphans.length === 0) await store.remove(bucket, [`${where.snapshots}prova-de-limpeza`]);

  return { kept: keep.size, removed: complete.length - keep.size, orphans: orphans.length };
}
