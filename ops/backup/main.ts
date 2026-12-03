/**
 * Entrada do contêiner de backup (FASE 170):
 *
 *   loop                  copia na cadência (padrão do contêiner)
 *   once                  copia agora e sai
 *   list                  instantâneos completos no destino
 *   restore [id|latest]   restaura em banco e storage VAZIOS
 */
import pg from 'pg';

import { readBackupConfig, snapshotDate, type BackupConfig } from '../../src/domain/platform/backup-rules.ts';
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

/** Só inclui linha; nunca derruba a cópia que já foi feita. */
async function recordRun(status: 'OK' | 'FAILED', startedAt: Date, items: number, error: string | null) {
  const url = env.BACKUP_DATABASE_URL?.trim();
  if (!url) return;
  const client = new pg.Client({ connectionString: url });
  try {
    await client.connect();
    await client.query('BEGIN READ WRITE');
    await client.query('SELECT public.record_backup_run($1, $2, $3, $4)', [status, startedAt, items, error]);
    await client.query('COMMIT');
  } catch (failure) {
    log('registro da execução falhou', { error: safe(messageOf(failure)) });
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function runOnce(): Promise<boolean> {
  const startedAt = new Date();
  const parsed = readBackupConfig(env);

  try {
    if (!parsed.ok) throw new Error(parsed.message);
    const manifest = await takeSnapshot(parsed.config, readSource(), startedAt);
    log('concluído', { id: manifest.id, bytes: manifest.database.bytes, ...manifest.files, ms: Date.now() - startedAt.getTime() });
    await recordRun('OK', startedAt, manifest.files.copied, null);
  } catch (error) {
    const message = safe(messageOf(error));
    log('FALHOU', { error: message });
    await recordRun('FAILED', startedAt, 0, message);
    return false;
  }

  // Separado: destino que recusa apagar não torna ruim a cópia que acabou de ser gravada.
  try {
    log('retenção aplicada', await pruneSnapshots(parsed.config, startedAt));
  } catch (error) {
    log('retenção falhou', { error: safe(messageOf(error)) });
  }
  return true;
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
