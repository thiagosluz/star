/**
 * Envio de erros no protocolo do Sentry (FASE 170 · ADR-597). Sem `ERROR_TRACKING_DSN`,
 * nada sai do processo.
 *
 * Nunca lança e nunca é esperado por quem falhou: o rastreamento não pode transformar um
 * erro em dois.
 */
import { randomUUID } from 'node:crypto';

import {
  buildErrorEnvelope,
  buildErrorReport,
  errorFingerprint,
  parseErrorDsn,
  type ErrorReportInput,
} from '@/domain/observability/error-report-rules';

const REPEAT_AFTER_MS = 60_000;
const MAX_PER_MINUTE = 30;
/**
 * Folgado de propósito: com o banco fora do ar, as consultas de DNS dele ocupam a fila do
 * processo, e 3 segundos perdiam justamente o relato da queda. Ninguém espera por este envio.
 */
const SEND_TIMEOUT_MS = 15_000;
const MAX_IN_FLIGHT = 10;

interface TrackerState {
  seen: Map<string, number>;
  windowStart: number;
  sentInWindow: number;
  pending: Set<Promise<void>>;
}

/** Global: o Next duplica módulos entre bundles, e o teto é do PROCESSO. */
const holder = globalThis as unknown as { __kovenoErrorTracker?: TrackerState };

function state(): TrackerState {
  return (holder.__kovenoErrorTracker ??= {
    seen: new Map(),
    windowStart: 0,
    sentInWindow: 0,
    pending: new Set(),
  });
}

export function isErrorTrackingEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return parseErrorDsn(env.ERROR_TRACKING_DSN) !== null;
}

/** `true` = aceito para envio. */
export function reportError(
  input: ErrorReportInput,
  deps: { env?: NodeJS.ProcessEnv; fetch?: typeof fetch; now?: Date } = {},
): boolean {
  try {
    const env = deps.env ?? process.env;
    const destination = parseErrorDsn(env.ERROR_TRACKING_DSN);
    if (!destination) return false;

    const now = deps.now ?? new Date();
    const report = buildErrorReport(input);
    const tracker = state();

    const key = errorFingerprint(report);
    const last = tracker.seen.get(key);
    if (last !== undefined && now.getTime() - last < REPEAT_AFTER_MS) return false;

    if (now.getTime() - tracker.windowStart >= REPEAT_AFTER_MS) {
      tracker.windowStart = now.getTime();
      tracker.sentInWindow = 0;
      tracker.seen.clear();
    }
    if (tracker.sentInWindow >= MAX_PER_MINUTE || tracker.pending.size >= MAX_IN_FLIGHT) return false;

    tracker.seen.set(key, now.getTime());
    tracker.sentInWindow += 1;

    const body = buildErrorEnvelope(report, {
      eventId: randomUUID().replaceAll('-', ''),
      now,
      environment: env.ERROR_TRACKING_ENVIRONMENT?.trim() || env.NODE_ENV || 'development',
      release: env.APP_RELEASE?.trim() || null,
    });

    const sending: Promise<void> = (deps.fetch ?? fetch)(destination.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-sentry-envelope',
        'x-sentry-auth': `Sentry sentry_version=7, sentry_client=koveno/1.0, sentry_key=${destination.publicKey}`,
      },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
      .then((response) => response.body?.cancel())
      // Nem log: o logger chama este módulo, e coletor fora do ar viraria um laço.
      .catch(() => undefined)
      .finally(() => tracker.pending.delete(sending));

    tracker.pending.add(sending);
    return true;
  } catch {
    return false;
  }
}

/** O mesmo, a partir do que um `catch` recebe. */
export function reportException(
  error: unknown,
  context: Pick<ErrorReportInput, 'origin' | 'route'>,
): boolean {
  const known = error instanceof Error ? error : null;
  const digest = (error as { digest?: unknown } | null)?.digest;

  return reportError({
    ...context,
    name: known?.name ?? 'Error',
    message: known?.message ?? 'valor lançado não é um erro',
    stack: known?.stack ?? null,
    digest: typeof digest === 'string' ? digest : null,
  });
}

/** Espera o que está saindo, antes de o processo encerrar. */
export async function flushErrorReports(): Promise<void> {
  await Promise.allSettled([...state().pending]);
}
