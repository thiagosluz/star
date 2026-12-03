/**
 * Liga o `logger.error` ao rastreamento (FASE 170 · ADR-597). A maioria das falhas daqui é
 * capturada e vira valor: sem isto, o rastreador só veria o que ninguém tratou.
 */
import type { ErrorOrigin } from '@/domain/observability/error-report-rules';

import { reportError } from './error-tracking';
import { setErrorSink } from './logger';

export function reportLoggedErrors(origin: ErrorOrigin): void {
  setErrorSink((event, fields) => {
    const cause = fields.error ?? fields.message;
    const known = cause instanceof Error ? cause : null;

    reportError({
      origin,
      name: known?.name ?? 'LoggedError',
      // Só o evento e a causa: os outros campos são identificadores e valores.
      message: known?.message ?? (typeof cause === 'string' ? `${event}: ${cause}` : event),
      stack: known?.stack ?? null,
    });
  });
}
