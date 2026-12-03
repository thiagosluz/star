/** Processos filhos e arquivos temporários do backup (FASE 170). */
import { spawn, type ChildProcess, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const TEMP_ROOT = process.env.BACKUP_TMP_DIR ?? '/var/tmp/backup';

export interface Step {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

function finished(child: ChildProcess, command: string): Promise<void> {
  let stderr = '';
  child.stderr?.on('data', (chunk: Buffer) => {
    if (stderr.length < 4_000) stderr += chunk.toString();
  });
  return new Promise((resolve, reject) => {
    child.on('error', (error) => reject(new Error(`${command}: ${error.message}`)));
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`${command} saiu com ${code}: ${stderr.trim().slice(0, 800)}`)),
    );
  });
}

/**
 * `origem | passo | passo | destino`, exigindo sucesso de TODOS. No encanamento do shell o
 * `pg_dump` pode morrer no meio e o arquivo cifrado sair válido e incompleto.
 */
export async function pipeSteps(steps: Step[], source: Readable | null, target: Writable | null): Promise<void> {
  const children = steps.map((step): ChildProcessWithoutNullStreams =>
    spawn(step.command, step.args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      // O ambiente inteiro não: a credencial do destino não é assunto do `pg_dump`.
      env: { NODE_ENV: 'production', PATH: process.env.PATH, HOME: '/tmp', TZ: 'UTC', ...step.env },
    }),
  );

  const work: Promise<unknown>[] = children.map((child, index) => finished(child, steps[index]!.command));
  const first = children[0]!;
  const last = children[children.length - 1]!;

  if (source) work.push(pipeline(source, first.stdin));
  else first.stdin.end();

  children.slice(0, -1).forEach((child, index) => {
    work.push(pipeline(child.stdout, children[index + 1]!.stdin));
  });

  if (target) work.push(pipeline(last.stdout, target));
  else last.stdout.resume();

  const results = await Promise.allSettled(work);
  const failures = results.filter((result) => result.status === 'rejected').map((r) => String(r.reason?.message));
  // Cano quebrado é consequência: a causa é quem saiu com erro PRÓPRIO.
  const broken = /reset by peer|broken pipe|EPIPE|premature close/i;
  const cause = failures.find((message) => / saiu com /.test(message) && !broken.test(message)) ?? failures[0];
  if (cause) throw new Error(cause);
}

export async function withTempDir<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(TEMP_ROOT, 'k-'));
  try {
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export const encryptStep = (recipient: string): Step => ({ command: 'age', args: ['-r', recipient] });
export const decryptStep = (identityFile: string): Step => ({ command: 'age', args: ['-d', '-i', identityFile] });

export async function pipeToFile(steps: Step[], source: Readable | null, file: string): Promise<void> {
  await pipeSteps(steps, source, createWriteStream(file, { mode: 0o600 }));
}

export async function measureFile(file: string): Promise<{ bytes: number; sha256: string }> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return { bytes: (await stat(file)).size, sha256: hash.digest('hex') };
}

/** A senha vai por variável: argumento aparece na lista de processos. */
export function postgresEnv(databaseUrl: string): Record<string, string> {
  const url = new URL(databaseUrl);
  return {
    PGHOST: url.hostname,
    PGPORT: url.port || '5432',
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
  };
}
