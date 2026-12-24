#!/usr/bin/env node
/**
 * Comandos de backup a partir da máquina (FASE 170):
 *
 *   npm run backup:keygen  -- <arquivo-da-chave>
 *   npm run backup:now
 *   npm run backup:list
 *   npm run backup:policy
 *   npm run backup:restore -- <arquivo-da-chave> [id|latest]
 *   npm run backup:verify  -- <arquivo-da-chave>
 *
 * `verify` restaura num Postgres e num MinIO descartáveis e roda os contratos do projeto
 * contra eles: backup que nunca foi restaurado é esperança, não backup.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [command, ...args] = process.argv.slice(2);
const IMAGE = 'koveno/backup:local';

function run(program, parameters, options = {}) {
  const result = spawnSync(program, parameters, {
    stdio: options.capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    env: { ...process.env, MSYS_NO_PATHCONV: '1', ...options.env },
    encoding: 'utf8',
    shell: false,
  });
  if (result.error) fail(result.error.message);
  if (result.status !== 0 && !options.allowFailure) fail(`${program} ${parameters[0]} saiu com ${result.status}`);
  return (result.stdout ?? '').trim();
}

class Failure extends Error {}

function fail(message) {
  throw new Failure(message);
}

const docker = (...parameters) => run('docker', parameters);
const backup = (...parameters) =>
  docker('compose', '--profile', 'backup', 'run', '--rm', '--no-deps', '-T', ...parameters);

function identityArgument() {
  const file = args[0] ? path.resolve(args[0]) : '';
  if (!file || !existsSync(file)) fail('informe o arquivo da chave privada.');
  return file;
}

const identityMount = (file) => ['-v', `${file}:/run/identity:ro`, '-e', 'BACKUP_IDENTITY_FILE=/run/identity'];

function keygen() {
  const file = args[0] ? path.resolve(args[0]) : '';
  if (!file) fail('informe onde gravar a chave privada, FORA do servidor e do repositório.');
  if (existsSync(file)) fail('o arquivo já existe: sobrescrever uma chave perde todos os backups feitos com ela.');
  if (!path.relative(process.cwd(), file).startsWith('..') && !path.isAbsolute(path.relative(process.cwd(), file))) {
    fail('a chave privada não pode ficar dentro do repositório.');
  }

  const identity = run('docker', ['run', '--rm', '--entrypoint', 'age-keygen', IMAGE], { capture: true });
  const recipient = /public key: (age1\w+)/.exec(identity)?.[1];
  if (!recipient) fail('age-keygen não devolveu uma chave.');

  writeFileSync(file, `${identity}\n`, { mode: 0o600, flag: 'wx' });
  console.log(`Chave privada gravada em ${file}. Guarde em cofre: sem ela não há restauração.`);
  console.log(`BACKUP_AGE_RECIPIENT=${recipient}`);
}

async function verify() {
  const identity = identityArgument();
  const startedAt = Date.now();
  const tag = randomBytes(3).toString('hex');
  const names = { pg: `koveno-verify-pg-${tag}`, s3: `koveno-verify-s3-${tag}` };
  const password = randomBytes(16).toString('hex');
  const network = JSON.parse(
    run('docker', ['compose', 'config', '--format', 'json'], { capture: true }),
  ).networks.eventflow.name;

  try {
    console.log('→ Postgres e storage descartáveis');
    // Valores por variável herdada (`-e NOME`): no argumento, a senha apareceria na lista de processos.
    const secrets = {
      POSTGRES_PASSWORD: password,
      APP_DB_PASSWORD: password,
      PLATFORM_DB_PASSWORD: password,
      BACKUP_DB_PASSWORD: password,
      MINIO_ROOT_PASSWORD: password,
      S3_SECRET_KEY: password,
      RESTORE_S3_SECRET_KEY: password,
      RESTORE_DATABASE_URL: `postgresql://eventflow_admin:${password}@${names.pg}:5432/eventflow`,
    };
    run('docker', [
      'run', '-d', '--rm', '--name', names.pg, '--network', network, '-p', '127.0.0.1::5432',
      '-e', 'POSTGRES_USER=eventflow_admin', '-e', 'POSTGRES_DB=eventflow', '-e', 'POSTGRES_PASSWORD',
      '-e', 'APP_DB_PASSWORD', '-e', 'PLATFORM_DB_PASSWORD', '-e', 'BACKUP_DB_PASSWORD',
      '-e', 'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
      '-v', `${path.resolve('docker/postgres/init')}:/docker-entrypoint-initdb.d:ro`,
      'postgres:18-trixie',
    ], { env: secrets });
    run('docker', [
      'run', '-d', '--rm', '--name', names.s3, '--network', network, '-p', '127.0.0.1::9000',
      '-e', 'MINIO_ROOT_USER=koveno_verify', '-e', 'MINIO_ROOT_PASSWORD', 'eventflow/minio:local', 'server', '/data',
    ], { env: secrets });

    await waitFor(() =>
      // Por TCP: durante o `init` o servidor só atende no soquete local.
      run('docker', ['exec', names.pg, 'pg_isready', '-h', '127.0.0.1', '-U', 'eventflow_admin'], {
        capture: true, allowFailure: true,
      }).includes('accepting'),
    );
    run('docker', [
      'run', '--rm', '--network', network, '-e', `S3_ENDPOINT=http://${names.s3}:9000`,
      '-e', 'S3_ACCESS_KEY=koveno_verify', '-e', 'S3_SECRET_KEY', 'eventflow/minio-init:local',
    ], { env: secrets, capture: true });

    console.log('→ Restauração');
    run('docker', [
      'compose', '--profile', 'backup', 'run', '--rm', '--no-deps', '-T',
      ...identityMount(identity),
      '-e', 'RESTORE_DATABASE_URL', '-e', 'RESTORE_S3_SECRET_KEY',
      '-e', `RESTORE_S3_ENDPOINT=http://${names.s3}:9000`, '-e', 'RESTORE_S3_ACCESS_KEY=koveno_verify',
      'backup', 'restore', 'latest',
    ], { env: { RESTORE_DATABASE_URL: secrets.RESTORE_DATABASE_URL, RESTORE_S3_SECRET_KEY: password } });

    const pgPort = run('docker', ['port', names.pg, '5432/tcp'], { capture: true }).split(':').pop();
    const s3Port = run('docker', ['port', names.s3, '9000/tcp'], { capture: true }).split(':').pop();
    const restored = {
      MIGRATE_DATABASE_URL: `postgresql://eventflow_admin:${password}@127.0.0.1:${pgPort}/eventflow`,
      APP_DATABASE_URL: `postgresql://eventflow_app:${password}@127.0.0.1:${pgPort}/eventflow`,
      PLATFORM_DATABASE_URL: '',
      S3_ENDPOINT: `http://127.0.0.1:${s3Port}`,
      S3_ACCESS_KEY: 'koveno_verify',
      S3_SECRET_KEY: password,
    };

    const node = (...parameters) => run(process.execPath, parameters, { env: restored });
    console.log('→ Contrato do banco restaurado');
    node('--env-file=.env', 'prisma/scripts/assert-schema-contract.mjs');
    console.log('→ Isolamento do banco restaurado');
    node('--env-file=.env', 'prisma/scripts/assert-tenant-isolation.mjs');
    console.log('→ Certificados');
    node('--env-file=.env', 'node_modules/tsx/dist/cli.mjs', 'ops/backup/check-certificates.ts');

    console.log(`✓ Backup restaurado e conferido em ${Math.round((Date.now() - startedAt) / 1000)} s.`);
  } finally {
    run('docker', ['rm', '-f', names.pg, names.s3], { capture: true, allowFailure: true });
  }
}

async function waitFor(ready) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (ready()) return;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  fail('o Postgres descartável não ficou pronto.');
}

try {
  if (command === 'keygen') keygen();
  else if (command === 'now') backup('backup', 'once');
  else if (command === 'list') backup('backup', 'list');
  else if (command === 'policy') backup('backup', 'policy');
  else if (command === 'restore') {
    const inherited = ['RESTORE_DATABASE_URL', 'RESTORE_S3_ENDPOINT', 'RESTORE_S3_ACCESS_KEY', 'RESTORE_S3_SECRET_KEY'];
    backup(...identityMount(identityArgument()), ...inherited.flatMap((name) => ['-e', name]), 'backup', 'restore', args[1] ?? 'latest');
  } else if (command === 'verify') await verify();
  else fail(`comando desconhecido: ${command ?? ''}`);
} catch (error) {
  console.error(`✗ ${error instanceof Failure ? error.message : error.stack}`);
  process.exitCode = 1;
}
