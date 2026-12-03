import { extractClientIp } from '@/lib/http/request-meta';

/**
 * A mesma requisição, com o IP confiável no cabeçalho interno (FASE 169 · ADR-588).
 *
 * Montada campo a campo: em produção o Next entrega um `Proxy` no lugar da requisição, e
 * `new Request(request, …)` lê campo privado de quem não o tem (500 em todo login).
 */
export function withTrustedIp(
  request: Request,
  headerName: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Request {
  const headers = new Headers(request.headers);
  const ip = extractClientIp(request.headers, env);

  headers.delete(headerName);
  if (ip) headers.set(headerName, ip);

  const init: RequestInit & { duplex: 'half' } = { method: request.method, headers, duplex: 'half' };
  if (request.method !== 'GET' && request.method !== 'HEAD') init.body = request.body;

  return new Request(request.url, init);
}
