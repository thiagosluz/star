/**
 * Gancho de subida do servidor web (FASE 168 · ADR-585).
 *
 * É o único ponto que o Next garante executar ANTES da primeira requisição, e uma vez
 * por processo. Importar dentro do `if` mantém o módulo fora do bundle do Edge, onde
 * `process.exit` não existe.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  const { enforceBootSecurity } = await import('@/lib/platform/boot-security');
  enforceBootSecurity('web');
}
