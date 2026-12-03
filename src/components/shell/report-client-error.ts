/**
 * Lado do navegador do rastreamento (FASE 170 · ADR-597). Sem dependências: este arquivo
 * vai em toda página.
 */
const MAX_PER_PAGE = 5;
let sent = 0;

export function reportClientError(error: unknown): void {
  if (sent >= MAX_PER_PAGE) return;

  // `digest` = o erro nasceu no servidor, e já foi relatado lá com a pilha de verdade.
  if ((error as { digest?: unknown } | null)?.digest) return;
  sent += 1;

  const known = error instanceof Error ? error : null;
  try {
    void fetch('/api/erros', {
      method: 'POST',
      keepalive: true,
      credentials: 'omit',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: known?.name ?? 'Error',
        message: (known?.message ?? String(error)).slice(0, 2_000),
        stack: known?.stack?.slice(0, 8_000) ?? null,
        path: window.location.pathname.slice(0, 500),
      }),
    }).catch(() => undefined);
  } catch {
    // O relato nunca vira um segundo erro.
  }
}
