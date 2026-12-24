/** FASE 204 — regras da limpeza do backup e do prazo dos e-mails guardados. */
import { describe, expect, it } from 'vitest';

import {
  EMAIL_RETENTION_MAX_DAYS,
  emailRetentionCutoff,
  readEmailRetentionDays,
} from '../../src/domain/communication/email-retention-rules';
import { evaluateOperationalAlerts, presentOperationalAlerts } from '../../src/domain/observability/alert-rules';
import {
  backupCleanupFailureMessage,
  backupDestinationPolicy,
  isDatabaseStarting,
} from '../../src/domain/platform/backup-rules';
import { JOB_CATALOG } from '../../src/domain/platform/job-catalog';
import { DATA_PROCESSING_INVENTORY } from '../../src/domain/privacy/privacy-consent-rules';
import { SCHEDULED_JOBS } from '../../src/lib/communication/email-queue';

describe('limpeza das cópias antigas', () => {
  it('a permissão alcança só as pastas do backup, e inclui apagar', () => {
    const [bucket, objects] = backupDestinationPolicy('copias', 'dev').Statement;
    expect(bucket!.Resource).toEqual(['arn:aws:s3:::copias']);
    expect(bucket!.Action).not.toContain('s3:DeleteObject');
    expect(objects!.Action).toContain('s3:DeleteObject');
    expect(objects!.Resource).toEqual(['arn:aws:s3:::copias/dev/snapshots/*', 'arn:aws:s3:::copias/dev/objects/*']);
    expect(backupDestinationPolicy('copias').Statement[1]!.Resource[0]).toBe('arn:aws:s3:::copias/snapshots/*');
  });

  it('a recusa diz o que fazer, e outra falha mostra a causa', () => {
    expect(backupCleanupFailureMessage('remoção recusada: AccessDenied.')).toContain('s3:DeleteObject');
    expect(backupCleanupFailureMessage('tempo esgotado.')).toContain('tempo esgotado.');
    for (const cause of ['AccessDenied', 'x']) {
      expect(backupCleanupFailureMessage(cause)).toContain('continuam sendo feitas');
    }
  });

  it('só espera o banco que está subindo; senha errada falha na hora', () => {
    for (const code of ['57P03', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN']) {
      expect(isDatabaseStarting(Object.assign(new Error('x'), { code }))).toBe(true);
    }
    for (const error of [Object.assign(new Error('x'), { code: '28P01' }), new Error('x'), null, undefined]) {
      expect(isDatabaseStarting(error)).toBe(false);
    }
  });

  it('o aviso acende na falha, apaga no sucesso e não opina sem registro', () => {
    const base = {
      queueUp: true, queueWorkers: 1, waitingJobs: 0, failedJobs: 0, http5xxTotal: 0, scrapeDeniedTotal: 0,
      backupAgeMinutes: 5,
    };
    const alertOf = (backupCleanupFailing?: boolean) => {
      const snapshot = { ...base, backupCleanupFailing };
      return presentOperationalAlerts(snapshot, evaluateOperationalAlerts(snapshot)).find(
        (item) => item.name === 'BackupCleanupFailing',
      );
    };
    expect(alertOf(true)).toMatchObject({ firing: true, severity: 'warning', category: 'backup', observedLabel: 'Falhou' });
    expect(alertOf(false)).toMatchObject({ firing: false, observedLabel: 'Em dia' });
    expect(alertOf()).toBeUndefined();
    // A cópia do dia continua boa: a limpeza parada não pode acusar backup atrasado.
    expect(evaluateOperationalAlerts({ ...base, backupCleanupFailing: true }).find((a) => a.name === 'BackupStale')?.firing).toBe(false);
  });
});

describe('prazo dos e-mails guardados', () => {
  it('vazio é o teto; encurtar pode; esticar, zerar e texto não', () => {
    for (const empty of [undefined, null, '', '  ']) {
      expect(readEmailRetentionDays(empty)).toEqual({ ok: true, days: EMAIL_RETENTION_MAX_DAYS });
    }
    expect(readEmailRetentionDays('30')).toEqual({ ok: true, days: 30 });
    for (const bad of ['0', '29', '181', '-1', '90.5', 'off', 'abc']) {
      expect(readEmailRetentionDays(bad)).toMatchObject({ ok: false });
    }
  });

  it('o corte é contado em dias corridos', () => {
    expect(emailRetentionCutoff(new Date('2026-12-24T12:00:00Z'), 30).toISOString()).toBe('2026-11-24T12:00:00.000Z');
  });

  it('a página de privacidade declara o mesmo teto que a rotina aplica', () => {
    const row = DATA_PROCESSING_INVENTORY.find((item) => item.category === 'E-mails enviados pela plataforma');
    expect(row?.retention).toContain(`${EMAIL_RETENTION_MAX_DAYS} dias`);
  });

  it('toda rotina do worker está agendada, e as do backup não', () => {
    const scheduled = SCHEDULED_JOBS.map((job) => job.name as string).sort();
    const expected = Object.values(JOB_CATALOG).filter((job) => !job.external).map((job) => job.key as string).sort();
    expect(scheduled).toEqual(expected);
  });
});
