/**
 * Entrada do contêiner de backup (FASE 170):
 *
 *   loop                  copia na cadência (padrão do contêiner)
 *   once                  copia agora e sai
 *   list                  instantâneos completos no destino
 *   policy                a permissão que a credencial do destino precisa ter
 *   restore [id|latest]   restaura em banco e storage VAZIOS
 */
import pg from 'pg';

import {
  backupCleanupFailureMessage,
  backupDestinationPolicy,
  isDatabaseStarting,
  readBackupConfig,
  snapshotDate,
  type BackupConfig,
} from '../../src/domain/platform/backup-rules.ts';
import { restoreSnapshot } from './restore.ts';
import { listSnapshots, pruneSnapshots, takeSnapshot, type Source } from './snapshot.ts';

const env = process.env;

const log = (event: string, fields: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ timestamp: new Date().toISOString(), event: `backup: ${event}`, ...fields }));

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Endereço com senha pode vir na mensagem de um cliente: nada disso vai para a tela. */
const safe = (message: string) => message.replace(/:\/\/[^@\s/]+@/g, '://***@').slice(0, 1_000);

function required(name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`falta ${name}.`);
  return value;
}

function readSource(): Source {
  return {
    store: {
      endpoint: required('S3_ENDPOINT'),
      region: env.S3_REGION?.trim() || 'us-east-1',
      accessKey: required('S3_ACCESS_KEY'),
      secretKey: required('S3_SECRET_KEY'),
    },
    // O bucket temporário fica de fora: ele expira sozinho.
    buckets: ['SUBMISSIONS', 'CERTIFICATES', 'ASSETS', 'AVATARS'].map((name) => required(`S3_BUCKET_${name}`)),
  };
}

const DATABASE_WAIT_MS = 2 * 60_000;

/**
 * Quando a máquina liga, este contêiner costuma ficar pronto antes do PostgreSQL. Sem a
 * espera, a cópia e o registro da falha caíam juntos, e a próxima tentativa levava 15 min.
 */
async function connectWhenReady(url: string): Promise<pg.Client> {
  const deadline = Date.now() + DATABASE_WAIT_MS;
  for (;;) {
    const client = new pg.Client({ connectionString: url });
    try {
      await client.connect();
      return client;
    } catch (error) {
      await client.end().catch(() => undefined);
      if (!isDatabaseStarting(error) || Date.now() >= deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 3_000));
    }
  }
}

const RECORDERS = { copy: 'record_backup_run', cleanup: 'record_backup_cleanup' } as const;

/** Só inclui linha; nunca derruba a cópia que já foi feita. */
async function recordRun(
  what: keyof typeof RECORDERS,
  status: 'OK' | 'FAILED',
  startedAt: Date,
  items: number,
  error: string | null,
) {
  const url = env.BACKUP_DATABASE_URL?.trim();
  if (!url) return;
  let client: pg.Client | undefined;
  try {
    client = await connectWhenReady(url);
    await client.query('BEGIN READ WRITE');
    await client.query(`SELECT public.${RECORDERS[what]}($1, $2, $3, $4)`, [status, startedAt, items, error]);
    await client.query('COMMIT');
  } catch (failure) {
    log('registro da execução falhou', { error: safe(messageOf(failure)) });
  } finally {
    await client?.end().catch(() => undefined);
  }
}

async function runOnce(): Promise<boolean> {
  const startedAt = new Date();
  const parsed = readBackupConfig(env);

  try {
    if (!parsed.ok) throw new Error(parsed.message);
    await (await connectWhenReady(parsed.config.databaseUrl)).end();
    const manifest = await takeSnapshot(parsed.config, readSource(), startedAt);
    log('concluído', { id: manifest.id, bytes: manifest.database.bytes, ...manifest.files, ms: Date.now() - startedAt.getTime() });
    await recordRun('copy', 'OK', startedAt, manifest.files.copied, null);
  } catch (error) {
    const message = safe(messageOf(error));
    log('FALHOU', { error: message });
    await recordRun('copy', 'FAILED', startedAt, 0, message);
    return false;
  }

  await cleanUp(parsed.config);
  return true;
}

/**
 * Rotina própria (FASE 204 · ADR-741): destino que recusa apagar não torna ruim a cópia que
 * acabou de ser gravada, mas também não pode ficar só no log — ficou, por duas semanas.
 */
async function cleanUp(config: BackupConfig) {
  const startedAt = new Date();
  try {
    const result = await pruneSnapshots(config, startedAt);
    log('retenção aplicada', result);
    await recordRun('cleanup', 'OK', startedAt, result.removed, null);
  } catch (error) {
    const cause = safe(messageOf(error));
    log('retenção falhou', { error: cause });
    await recordRun('cleanup', 'FAILED', startedAt, 0, backupCleanupFailureMessage(cause));
  }
}

async function millisecondsUntilDue(config: BackupConfig): Promise<number> {
  const newest = snapshotDate((await listSnapshots(config))[0]?.id ?? '');
  return newest ? newest.getTime() + config.intervalMinutes * 60_000 - Date.now() : 0;
}

async function loop(): Promise<void> {
  const RETRY_MS = 15 * 60_000;
  for (;;) {
    let wait = 0;
    const parsed = readBackupConfig(env);
    // A agenda vem do DESTINO: reiniciar o contêiner não refaz a cópia nem perde a hora.
    if (parsed.ok) wait = await millisecondsUntilDue(parsed.config).catch(() => 0);

    if (wait <= 0) {
      const done = await runOnce();
      wait = done && parsed.ok ? parsed.config.intervalMinutes * 60_000 : RETRY_MS;
    }
    log('aguardando', { minutes: Math.ceil(wait / 60_000) });
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

async function main(): Promise<void> {
  const [command = 'loop', argument] = process.argv.slice(2);

  if (command === 'loop') return loop();
  if (command === 'once') {
    process.exitCode = (await runOnce()) ? 0 : 1;
    return;
  }

  // Só o bucket e a pasta: a política é pedida ANTES de a credencial existir.
  if (command === 'policy') {
    const folder = (env.BACKUP_S3_PREFIX ?? '').trim().replace(/^\/+|\/+$/g, '');
    console.log(JSON.stringify(backupDestinationPolicy(required('BACKUP_S3_BUCKET'), folder), null, 2));
    return;
  }

  // Ler e restaurar não usam o banco de origem: num desastre ele não existe mais.
  const parsed = readBackupConfig({ BACKUP_DATABASE_URL: 'postgresql://ausente/ausente', ...env });
  if (!parsed.ok) throw new Error(parsed.message);

  if (command === 'list') {
    for (const item of await listSnapshots(parsed.config)) {
      console.log(`${item.id}  banco ${item.database.bytes} bytes  ${item.files.total} arquivos`);
    }
    return;
  }

  if (command === 'restore') {
    const startedAt = Date.now();
    const result = await restoreSnapshot(
      parsed.config,
      {
        databaseUrl: required('RESTORE_DATABASE_URL'),
        identityFile: required('BACKUP_IDENTITY_FILE'),
        store: {
          endpoint: required('RESTORE_S3_ENDPOINT'),
          region: env.S3_REGION?.trim() || 'us-east-1',
          accessKey: required('RESTORE_S3_ACCESS_KEY'),
          secretKey: required('RESTORE_S3_SECRET_KEY'),
        },
      },
      argument ?? 'latest',
    );
    log('restaurado e conferido', { ...result, ms: Date.now() - startedAt });
    return;
  }

  throw new Error(`comando desconhecido: ${command}`);
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => process.exit(0));

main().catch((error: unknown) => {
  log('FALHOU', { error: safe(messageOf(error)) });
  process.exit(1);
});
