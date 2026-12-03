/** FASE 170 — regras do backup, do alerta e do cache separado. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';

import {
  BACKUP_STALE_AFTER_MINUTES,
  compareCounts,
  parseBackupManifest,
  readBackupConfig,
  snapshotDate,
  snapshotId,
  snapshotsToKeep,
} from '../../src/domain/platform/backup-rules';
import { evaluateOperationalAlerts } from '../../src/domain/observability/alert-rules';
import { JOB_CATALOG, jobHealthOf } from '../../src/domain/platform/job-catalog';
import { findBootSecurityProblems } from '../../src/domain/platform/boot-security-rules';
import { getRedisCacheUrl } from '../../src/lib/redis/config';

const NOW = new Date('2026-12-03T18:00:00Z');
const at = (hoursAgo: number) => snapshotId(new Date(NOW.getTime() - hoursAgo * 3_600_000));

const ENV = {
  BACKUP_DATABASE_URL: 'postgresql://eventflow_backup:x@postgres/eventflow',
  BACKUP_AGE_RECIPIENT: `age1${'q'.repeat(58)}`,
  BACKUP_S3_ENDPOINT: 'https://s3.exemplo.org',
  BACKUP_S3_BUCKET: 'b',
  BACKUP_S3_ACCESS_KEY: 'a',
  BACKUP_S3_SECRET_KEY: 'segredo-de-teste',
};

describe('instantâneo', () => {
  it('o identificador vai e volta, e o inválido não vira data', () => {
    expect(snapshotDate(snapshotId(NOW))?.getTime()).toBe(NOW.getTime());
    for (const id of ['', '20261332T000000Z', '20260230T000000Z', '../x', '20261203']) {
      expect(snapshotDate(id)).toBeNull();
    }
  });

  it('manifesto parcial, de outra versão ou que não é JSON não é backup', () => {
    const part = { bytes: 10, sha256: 'a'.repeat(64) };
    const good = { version: 1, id: at(0), database: part, inventory: part, files: { total: 1, copied: 1 } };
    expect(parseBackupManifest(JSON.stringify(good))).not.toBeNull();
    for (const bad of [
      { ...good, version: 2 },
      { ...good, id: 'x' },
      { ...good, database: undefined },
      { ...good, inventory: { bytes: 0, sha256: part.sha256 } },
      { ...good, files: undefined },
    ]) {
      expect(parseBackupManifest(JSON.stringify(bad))).toBeNull();
    }
    expect(parseBackupManifest('{')).toBeNull();
    expect(parseBackupManifest('null')).toBeNull();
  });
});

describe('retenção', () => {
  it('guarda tudo das 48 horas e depois um por dia, semana e mês', () => {
    const ids = Array.from({ length: 4 * 300 }, (_, index) => at(index * 6));
    const keep = snapshotsToKeep(ids, NOW);

    expect(ids.filter((id) => keep.has(id)).slice(0, 9)).toEqual(ids.slice(0, 9));
    const months = new Set([...keep].map((id) => id.slice(0, 6)));
    expect(months.size).toBe(6);
    expect(keep.size).toBeLessThanOrEqual(9 + 7 + 4 + 6);
  });

  it('backup parado por um ano não perde a última cópia boa', () => {
    const old = [at(9_000), at(9_006), at(9_030)];
    expect(snapshotsToKeep(old, NOW)).toContain(old[0]);
    expect(snapshotsToKeep([], NOW).size).toBe(0);
  });

  it('ignora nome que não é instantâneo', () => {
    expect([...snapshotsToKeep(['lixo', at(1)], NOW)]).toEqual([at(1)]);
  });
});

describe('configuração', () => {
  it('diz o que falta pelo nome, sem valor', () => {
    const result = readBackupConfig({ ...ENV, BACKUP_S3_BUCKET: ' ' });
    expect(result).toEqual({ ok: false, message: 'Backup não configurado: falta BACKUP_S3_BUCKET.' });
    expect(JSON.stringify(readBackupConfig({ ...ENV, BACKUP_AGE_RECIPIENT: 'x' }))).not.toContain('segredo');
  });

  it('recusa a chave PRIVADA no servidor e cadência fora da faixa', () => {
    expect(readBackupConfig({ ...ENV, BACKUP_AGE_RECIPIENT: 'AGE-SECRET-KEY-1ABC' }).ok).toBe(false);
    for (const value of ['0', '5', '720', 'abc', '60.5']) {
      expect(readBackupConfig({ ...ENV, BACKUP_INTERVAL_MINUTES: value }).ok).toBe(false);
    }
    expect(readBackupConfig({ ...ENV, BACKUP_INTERVAL_MINUTES: '60' }).ok).toBe(true);
    expect(readBackupConfig(ENV)).toMatchObject({ ok: true, config: { intervalMinutes: 360 } });
  });
});

it('a conferência acusa tabela a mais, a menos e contagem diferente', () => {
  expect(compareCounts({ a: 1, b: 2 }, { a: 1, b: 2 })).toEqual([]);
  expect(compareCounts({ a: 1, b: 2 }, { a: 0, c: 3 })).toHaveLength(3);
});

describe('alerta e rotina', () => {
  const base = {
    queueUp: true, queueWorkers: 1, waitingJobs: 0, failedJobs: 0, http5xxTotal: 0, scrapeDeniedTotal: 0,
  };
  const backupOf = (age?: number | null) =>
    evaluateOperationalAlerts({ ...base, backupAgeMinutes: age }).find((alert) => alert.name === 'BackupStale');

  it('nunca feito e atrasado disparam; em dia não; sem resposta do banco não opina', () => {
    expect(backupOf(null)?.firing).toBe(true);
    expect(backupOf(BACKUP_STALE_AFTER_MINUTES + 1)?.firing).toBe(true);
    expect(backupOf(BACKUP_STALE_AFTER_MINUTES)?.firing).toBe(false);
    expect(backupOf(undefined)).toBeUndefined();
  });

  it('a rotina atrasa em 7 horas, e não em duas cadências', () => {
    const job = JOB_CATALOG.backup;
    const health = (minutes: number) =>
      jobHealthOf({
        lastStatus: 'OK',
        lastStartedAt: new Date(NOW.getTime() - minutes * 60_000),
        pattern: job.pattern,
        lateAfterMinutes: job.lateAfterMinutes,
        now: NOW,
      });
    expect(health(400)).toBe('OK');
    expect(health(430)).toBe('LATE');
    expect(job.external).toBe(true);
  });
});

describe('Redis do cache', () => {
  const before = process.env.REDIS_CACHE_URL;
  afterEach(() => {
    if (before === undefined) delete process.env.REDIS_CACHE_URL;
    else process.env.REDIS_CACHE_URL = before;
  });

  it('sem a variável é o mesmo das filas', () => {
    delete process.env.REDIS_CACHE_URL;
    const shared = getRedisCacheUrl();
    process.env.REDIS_CACHE_URL = 'redis://cache:6379';
    expect(getRedisCacheUrl()).toBe('redis://cache:6379');
    expect(shared).not.toBe('redis://cache:6379');
  });

  it('em produção, o cache declarado também precisa de senha', () => {
    const problems = (url?: string) =>
      findBootSecurityProblems({ REDIS_CACHE_URL: url }, 'web').filter((text) => text.includes('REDIS_CACHE_URL'));
    expect(problems()).toEqual([]);
    expect(problems('redis://cache:6379')).toHaveLength(1);
    expect(problems('redis://:uma-senha-longa-123@cache:6379')).toEqual([]);
  });

  it('só o cache usa a conexão que descarta; limite e fila usam a que recusa', () => {
    for (const file of ['src/lib/auth/rate-limit-storage.ts', 'src/lib/certificates/queue.ts', 'src/lib/tenancy/cache-bus.ts']) {
      expect(readFileSync(file, 'utf8')).not.toContain('getRedisCacheUrl');
    }
    const compose = readFileSync('docker-compose.yml', 'utf8');
    expect(compose).toMatch(/redis-cache:[\s\S]*?volatile-lru/);
  });
});

it('a credencial de backup só existe no contêiner de backup', () => {
  const compose = readFileSync('docker-compose.yml', 'utf8').replaceAll('\r\n', '\n');
  for (const service of ['web', 'worker']) {
    const block = new RegExp(`\\n  ${service}:\\n([\\s\\S]*?)\\n  [a-z-]+:\\n`).exec(`${compose}\n  fim:\n`)?.[1] ?? '';
    expect(block.length).toBeGreaterThan(100);
    expect(block).not.toMatch(/BACKUP_/);
  }
});
