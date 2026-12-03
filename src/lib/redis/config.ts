/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  INFRAESTRUTURA — Configuração canônica do Redis (FASE 117 · ADR-472)
 * ═══════════════════════════════════════════════════════════════════════════════
 */

const DEFAULT_REDIS_URL = 'redis://localhost:6379';

/** URL de conexão do Redis com fallback local de desenvolvimento. */
export function getRedisUrl(): string {
  const configured = process.env.REDIS_URL?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_REDIS_URL;
}

export interface RedisEndpoint {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db?: number;
  tls?: Record<string, never>;
}

/**
 * A URL INTEIRA, em objeto. A fila lia só host e porta: com senha no Redis, nenhum job rodava
 * e o cadastro ficava preso esperando a fila (achado no ensaio da FASE 170).
 */
export function parseRedisUrl(raw: string): RedisEndpoint {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { host: 'localhost', port: 6379 };
  }

  const db = Number(url.pathname.slice(1));
  return {
    host: url.hostname || 'localhost',
    port: Number(url.port) || 6379,
    ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ...(Number.isInteger(db) && db > 0 ? { db } : {}),
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
  };
}

/**
 * Redis do CACHE de leitura (FASE 170 · ADR-598). Separado porque a política é a oposta:
 * o das filas recusa escrita quando enche (perder job é pior), o do cache descarta. Sem a
 * variável, os dois são o mesmo, como antes.
 */
export function getRedisCacheUrl(): string {
  return process.env.REDIS_CACHE_URL?.trim() || getRedisUrl();
}
