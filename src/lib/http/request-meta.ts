/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  HTTP / AUDITORIA — Metadados de requisição (FASE 117 · ADR-473)
 *
 *  Centraliza a extração de IP do cliente (só dos proxies declarados) e
 *  `user-agent` para Server Actions, rotas HTTP e trilha de auditoria.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { clientIpFromForwarded, parseTrustedProxyHops } from '@/domain/platform/client-ip-rules';

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

/**
 * IP do cliente, ou `null` quando não há proxy confiável que o ateste.
 *
 * `x-real-ip` não serve de reserva: sem proxy declarado, quem o escreve é o cliente.
 */
export function extractClientIp(
  headerList: Pick<Headers, 'get'>,
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | null {
  return clientIpFromForwarded(
    headerList.get('x-forwarded-for'),
    parseTrustedProxyHops(env.TRUSTED_PROXY_HOPS),
  );
}

/** Lê IP e `user-agent` da requisição atual sem lançar fora de contexto HTTP. */
export async function readRequestMeta(): Promise<RequestMeta> {
  try {
    const { headers } = await import('next/headers');
    const headerList = await headers();
    return {
      ipAddress: extractClientIp(headerList),
      userAgent: headerList.get('user-agent'),
    };
  } catch {
    return { ipAddress: null, userAgent: null };
  }
}
