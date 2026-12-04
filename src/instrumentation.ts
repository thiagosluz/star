/**
 * Gancho de subida do servidor web (FASE 168 · ADR-585).
 *
 * É o único ponto que o Next garante executar ANTES da primeira requisição, e uma vez
 * por processo. Importar dentro do `if` mantém o módulo fora do bundle do Edge, onde
 * `process.exit` não existe.
 */
import type { Instrumentation } from 'next';

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  const { enforceBootSecurity } = await import('@/lib/platform/boot-security');
  enforceBootSecurity('web');

  const { reportLoggedErrors } = await import('@/lib/observability/error-sink');
  reportLoggedErrors('web');

  const { startMetricsBridge } = await import('@/lib/observability/process-metrics');
  startMetricsBridge();

  const { warnAboutDatabaseCeiling } = await import('@/lib/platform/pool-check');
  void warnAboutDatabaseCeiling();
}

/**
 * O que escapa do servidor (página, ação, rota). `routePath` é o PADRÃO da rota; o endereço
 * pedido, que tem id e busca, não sai daqui (FASE 170 · ADR-597).
 */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  const { reportException } = await import('@/lib/observability/error-tracking');
  reportException(error, { origin: 'web', route: context.routePath });
};
