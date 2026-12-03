/**
 * RESTAURAR (FASE 170 · ADR-596). Só em lugar VAZIO: restaurar por cima do que existe
 * mistura dois momentos, e é a forma mais comum de transformar um susto em perda.
 *
 * Tudo é conferido contra o inventário no fim. Sem igualdade, a restauração falha.
 */
import { createReadStream } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';

import pg from 'pg';

import { compareCounts, type BackupConfig, type BackupManifest } from '../../src/domain/platform/backup-rules.ts';
import { decryptStep, measureFile, pipeSteps, pipeToFile, postgresEnv, withTempDir } from './shell.ts';
import { countTables, listSnapshots, paths, type Inventory, type InventoryFile } from './snapshot.ts';
import { createStore, eachLimited, type Store, type StoreConfig } from './store.ts';

export interface RestoreTarget {
  databaseUrl: string;
  store: StoreConfig;
  identityFile: string;
}

async function fetchVerified(
  store: Store,
  config: BackupConfig,
  manifest: BackupManifest,
  part: 'database' | 'inventory',
  dir: string,
): Promise<string> {
  const name = part === 'database' ? 'database.dump.age' : 'inventory.json.age';
  const file = path.join(dir, name);
  await store.download(config.destination.bucket, paths(config.prefix).snapshot(manifest.id, name), file);

  const measured = await measureFile(file);
  if (measured.sha256 !== manifest[part].sha256) throw new Error(`${name}: conteúdo diferente do manifesto.`);
  return file;
}

async function assertEmptyDatabase(client: pg.Client): Promise<void> {
  const { rows } = await client.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')`,
  );
  if ((rows[0]?.total ?? 0) > 0) {
    throw new Error(`o banco de destino tem ${rows[0]?.total} tabelas: a restauração exige um banco vazio.`);
  }
  const { rows: roles } = await client.query<{ rolname: string }>(
    `SELECT rolname FROM pg_roles WHERE rolname IN ('eventflow_app', 'eventflow_platform', 'eventflow_backup')`,
  );
  if (roles.length !== 3) throw new Error('faltam as roles da aplicação: suba o Postgres com docker/postgres/init.');
}

/**
 * O banco recém-criado concede CRUD à aplicação em toda tabela que NASCE. A restauração cria
 * tabelas, então as que a produção esconde (2FA, trilhas, rotinas) voltariam abertas. A cópia
 * traz os privilégios certos e recoloca os padrões no fim.
 */
async function dropDefaultPrivileges(client: pg.Client): Promise<void> {
  const { rows } = await client.query<{ owner: string; kind: string; grantee: string }>(
    `SELECT DISTINCT d.defaclrole::regrole::text AS owner,
            CASE d.defaclobjtype WHEN 'r' THEN 'TABLES' WHEN 'S' THEN 'SEQUENCES' WHEN 'f' THEN 'FUNCTIONS' END AS kind,
            a.grantee::regrole::text AS grantee
       FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
      WHERE d.defaclnamespace = 'public'::regnamespace AND a.grantee <> 0 AND d.defaclobjtype IN ('r', 'S', 'f')`,
  );
  for (const { owner, kind, grantee } of rows) {
    await client.query(
      `ALTER DEFAULT PRIVILEGES FOR ROLE ${owner} IN SCHEMA public REVOKE ALL ON ${kind} FROM ${grantee}`,
    );
  }
}

export async function restoreSnapshot(config: BackupConfig, target: RestoreTarget, wanted: string) {
  const snapshots = await listSnapshots(config);
  const manifest = wanted === 'latest' ? snapshots[0] : snapshots.find((item) => item.id === wanted);
  if (!manifest) throw new Error(wanted === 'latest' ? 'nenhum instantâneo completo.' : `instantâneo ${wanted} não existe.`);

  const origin = createStore(config.destination);
  const destination = createStore(target.store);

  return withTempDir(async (dir) => {
    const inventoryFile = await fetchVerified(origin, config, manifest, 'inventory', dir);
    const plain = path.join(dir, 'inventory.json');
    await pipeToFile([decryptStep(target.identityFile)], createReadStream(inventoryFile), plain);
    const inventory = JSON.parse(await readFile(plain, 'utf8')) as Inventory;

    const client = new pg.Client({ connectionString: target.databaseUrl });
    await client.connect();
    try {
      await assertEmptyDatabase(client);
      const buckets = [...new Set(inventory.files.map((file) => file.bucket))];
      for (const bucket of buckets) {
        if ((await destination.list(bucket)).length > 0) {
          throw new Error(`o bucket ${bucket} não está vazio: a restauração exige um storage vazio.`);
        }
      }

      await dropDefaultPrivileges(client);
      const dump = await fetchVerified(origin, config, manifest, 'database', dir);
      await pipeSteps(
        [
          decryptStep(target.identityFile),
          {
            command: 'pg_restore',
            args: [
              `--dbname=${new URL(target.databaseUrl).pathname.slice(1)}`,
              '--single-transaction',
              '--exit-on-error',
              // O banco recém-criado já traz as funções e extensões do `init`.
              '--clean',
              '--if-exists',
              '--no-owner',
            ],
            env: postgresEnv(target.databaseUrl),
          },
        ],
        createReadStream(dump),
        null,
      );

      await eachLimited(inventory.files, 6, (file) =>
        restoreFile(origin, destination, config, target, file, dir),
      );

      const problems = compareCounts(inventory.tables, await countTables(client));
      for (const bucket of buckets) {
        const expected = inventory.files.filter((file) => file.bucket === bucket);
        const actual = new Map((await destination.list(bucket)).map((item) => [item.key, item.size]));
        const missing = expected.filter((file) => actual.get(file.key) !== file.size).length;
        if (missing > 0 || actual.size !== expected.length) {
          problems.push(`bucket ${bucket}: ${missing} arquivo(s) diferentes, ${actual.size} de ${expected.length}`);
        }
      }
      if (problems.length > 0) throw new Error(`restauração divergente: ${problems.slice(0, 10).join('; ')}`);

      return {
        id: manifest.id,
        tables: Object.keys(inventory.tables).length,
        rows: Object.values(inventory.tables).reduce((sum, total) => sum + total, 0),
        files: inventory.files.length,
      };
    } finally {
      await client.end().catch(() => undefined);
    }
  });
}

async function restoreFile(
  origin: Store,
  destination: Store,
  config: BackupConfig,
  target: RestoreTarget,
  file: Inventory['files'][number],
  dir: string,
): Promise<void> {
  const where = paths(config.prefix);
  const content = path.join(dir, file.object);
  const headers = `${content}.json`;
  try {
    const stored = await origin.read(config.destination.bucket, where.object(file.object));
    await pipeToFile([decryptStep(target.identityFile)], stored.body, content);
    const meta = await origin.read(config.destination.bucket, where.object(`${file.object}.meta`));
    await pipeToFile([decryptStep(target.identityFile)], meta.body, headers);

    await destination.putFile(
      file.bucket,
      file.key,
      content,
      JSON.parse(await readFile(headers, 'utf8')) as Pick<
        InventoryFile,
        'contentType' | 'cacheControl' | 'contentDisposition' | 'metadata'
      >,
    );
  } finally {
    await Promise.all([rm(content, { force: true }), rm(headers, { force: true })]);
  }
}
