/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  BACKUP (FASE 170 · ADR-595 e ADR-596) — regras puras
 *
 *  Um instantâneo só existe quando o `manifest.json` dele existe: é o ÚLTIMO arquivo
 *  enviado. Cópia interrompida não tem manifesto, então não é restaurável nem conta como
 *  backup — o contrário faria a tela dizer "em dia" sobre um arquivo pela metade.
 *
 *  Sem imports com apelido: o contêiner de backup executa este arquivo direto no Node.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export const BACKUP_FORMAT_VERSION = 1;

export const BACKUP_DEFAULT_INTERVAL_MINUTES = 360;

/** Depois disto o backup está atrasado: a cadência mais uma folga para a própria cópia. */
export const BACKUP_STALE_AFTER_MINUTES = 420;

export const BACKUP_RETENTION = { recentHours: 48, daily: 7, weekly: 4, monthly: 6 } as const;

/** Instantâneo sem manifesto, ou objeto sem referência, só é lixo depois deste prazo. */
export const BACKUP_ORPHAN_GRACE_HOURS = 24;

const SNAPSHOT_ID = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/;

export function snapshotId(now: Date): string {
  return now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function snapshotDate(id: string): Date | null {
  const match = SNAPSHOT_ID.exec(id);
  if (!match) return null;

  const [, year, month, day, hour, minute, second] = match;
  const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`);
  return Number.isNaN(date.getTime()) || snapshotId(date) !== id ? null : date;
}

/** Segunda-feira da semana, em UTC. */
function weekKey(date: Date): string {
  const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

/**
 * Quais instantâneos ficam: tudo das últimas 48 horas e o mais novo de cada dia, semana e
 * mês, até a conta de cada um.
 *
 * A conta é de períodos QUE TÊM backup, não de dias corridos: se ele parar por um mês, o
 * calendário não pode apagar a última cópia boa.
 */
export function snapshotsToKeep(ids: readonly string[], now: Date): Set<string> {
  const dated = ids
    .map((id) => ({ id, date: snapshotDate(id) }))
    .filter((entry): entry is { id: string; date: Date } => entry.date !== null)
    .sort((a, b) => b.date.getTime() - a.date.getTime());

  const keep = new Set<string>();
  const newest = dated[0];
  if (newest) keep.add(newest.id);

  for (const { id, date } of dated) {
    if (now.getTime() - date.getTime() <= BACKUP_RETENTION.recentHours * 3_600_000) keep.add(id);
  }

  const periods: [number, (date: Date) => string][] = [
    [BACKUP_RETENTION.daily, (date) => date.toISOString().slice(0, 10)],
    [BACKUP_RETENTION.weekly, weekKey],
    [BACKUP_RETENTION.monthly, (date) => date.toISOString().slice(0, 7)],
  ];

  for (const [limit, keyOf] of periods) {
    const seen = new Set<string>();
    for (const { id, date } of dated) {
      const key = keyOf(date);
      if (seen.has(key)) continue;
      if (seen.size >= limit) break;
      seen.add(key);
      keep.add(id);
    }
  }

  return keep;
}

export interface BackupConfig {
  databaseUrl: string;
  recipient: string;
  intervalMinutes: number;
  prefix: string;
  destination: { endpoint: string; region: string; bucket: string; accessKey: string; secretKey: string };
}

const REQUIRED = [
  'BACKUP_DATABASE_URL',
  'BACKUP_AGE_RECIPIENT',
  'BACKUP_S3_ENDPOINT',
  'BACKUP_S3_BUCKET',
  'BACKUP_S3_ACCESS_KEY',
  'BACKUP_S3_SECRET_KEY',
] as const;

/**
 * Falta de configuração tem mensagem própria, com os NOMES do que falta: "não configurado"
 * e "falhou" levam a providências diferentes. Nunca o valor: a mensagem vai para a tela.
 */
export function readBackupConfig(
  env: Readonly<Record<string, string | undefined>>,
): { ok: true; config: BackupConfig } | { ok: false; message: string } {
  const missing = REQUIRED.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    return { ok: false, message: `Backup não configurado: falta ${missing.join(', ')}.` };
  }

  const value = (name: string) => (env[name] ?? '').trim();

  if (!/^age1[0-9a-z]{58}$/.test(value('BACKUP_AGE_RECIPIENT'))) {
    return {
      ok: false,
      message: 'BACKUP_AGE_RECIPIENT não é uma chave PÚBLICA do age (age1…). A privada não entra no servidor.',
    };
  }

  const rawInterval = value('BACKUP_INTERVAL_MINUTES');
  const interval = rawInterval ? Number(rawInterval) : BACKUP_DEFAULT_INTERVAL_MINUTES;
  if (!Number.isInteger(interval) || interval < 15 || interval > BACKUP_DEFAULT_INTERVAL_MINUTES) {
    return { ok: false, message: 'BACKUP_INTERVAL_MINUTES precisa ser um inteiro entre 15 e 360.' };
  }

  return {
    ok: true,
    config: {
      databaseUrl: value('BACKUP_DATABASE_URL'),
      recipient: value('BACKUP_AGE_RECIPIENT'),
      intervalMinutes: interval,
      prefix: value('BACKUP_S3_PREFIX').replace(/^\/+|\/+$/g, ''),
      destination: {
        endpoint: value('BACKUP_S3_ENDPOINT'),
        region: value('BACKUP_S3_REGION') || 'us-east-1',
        bucket: value('BACKUP_S3_BUCKET'),
        accessKey: value('BACKUP_S3_ACCESS_KEY'),
        secretKey: value('BACKUP_S3_SECRET_KEY'),
      },
    },
  };
}

/**
 * A política da credencial no destino (FASE 204 · ADR-741): só este bucket e só as pastas
 * do backup. Apagar faz parte: sem `s3:DeleteObject` a cópia sai, mas as antigas nunca.
 */
export function backupDestinationPolicy(bucket: string, prefix = '') {
  const root = `arn:aws:s3:::${bucket}`;
  const folder = prefix ? `${prefix}/` : '';
  return {
    Version: '2012-10-17',
    Statement: [
      { Effect: 'Allow', Action: ['s3:ListBucket', 's3:GetBucketLocation'], Resource: [root] },
      {
        Effect: 'Allow',
        Action: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject'],
        Resource: [`${root}/${folder}snapshots/*`, `${root}/${folder}objects/*`],
      },
    ],
  };
}

/** A recusa de permissão vira providência: a mensagem aparece na tela de rotinas. */
export function backupCleanupFailureMessage(cause: string): string {
  return /AccessDenied|\b403\b/.test(cause)
    ? 'O destino não deixa apagar as cópias antigas: falta a permissão s3:DeleteObject na credencial do backup. As cópias novas continuam sendo feitas.'
    : `As cópias antigas não foram apagadas: ${cause} As cópias novas continuam sendo feitas.`;
}

/** O PostgreSQL ainda subindo (ou o nome dele ainda sem resposta): esperar resolve. */
export function isDatabaseStarting(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return ['57P03', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(String(code));
}

export interface BackupManifest {
  version: number;
  id: string;
  /** SHA-256 do que está GRAVADO (cifrado): confere a cópia sem a chave. */
  database: { bytes: number; sha256: string };
  inventory: { bytes: number; sha256: string };
  files: { total: number; copied: number };
}

const isPart = (value: unknown): value is { bytes: number; sha256: string } => {
  const part = value as { bytes?: unknown; sha256?: unknown } | null;
  return (
    typeof part?.bytes === 'number' &&
    part.bytes > 0 &&
    typeof part.sha256 === 'string' &&
    /^[0-9a-f]{64}$/.test(part.sha256)
  );
};

export function parseBackupManifest(text: string): BackupManifest | null {
  try {
    const value = JSON.parse(text) as BackupManifest;
    const valid =
      value.version === BACKUP_FORMAT_VERSION &&
      snapshotDate(value.id) !== null &&
      isPart(value.database) &&
      isPart(value.inventory) &&
      Number.isInteger(value.files?.total);
    return valid ? value : null;
  } catch {
    return null;
  }
}

/** Diferença entre o que o backup contou e o que foi restaurado. Vazio = idêntico. */
export function compareCounts(
  expected: Readonly<Record<string, number>>,
  actual: Readonly<Record<string, number>>,
): string[] {
  const names = [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort();
  return names
    .filter((name) => expected[name] !== actual[name])
    .map((name) => `${name}: backup ${expected[name] ?? 'ausente'}, restaurado ${actual[name] ?? 'ausente'}`);
}
