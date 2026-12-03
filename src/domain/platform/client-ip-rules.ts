/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  QUAL É O IP DE QUEM PEDIU? (FASE 169 · ADR-588)
 *
 *  `x-forwarded-for` é uma lista que cada proxy ESTENDE À DIREITA. O começo dela é o
 *  que o cliente escreveu: ler o primeiro valor, como se fazia, é deixar a pessoa
 *  escolher o IP que entra na auditoria e no limite de tentativas.
 *
 *  Só são confiáveis os últimos N valores, escritos pelos N proxies que a operação
 *  declara ter na frente (`TRUSTED_PROXY_HOPS`). O cliente é o mais à esquerda desses.
 *  Sem declaração, N = 0 e não há IP: registrar `null` é honesto, registrar um valor
 *  que qualquer um escreve é prova falsa.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { isIP } from 'node:net';

const MAX_HOPS = 10;

/** Valor torto vale 0: configuração errada não pode abrir a confiança. */
export function parseTrustedProxyHops(value: string | undefined): number {
  const trimmed = value?.trim() ?? '';
  if (!/^\d{1,2}$/.test(trimmed)) return 0;
  const hops = Number(trimmed);
  return hops <= MAX_HOPS ? hops : 0;
}

export function clientIpFromForwarded(forwardedFor: string | null, hops: number): string | null {
  if (!forwardedFor || hops < 1) return null;

  const chain = forwardedFor.split(',').map((entry) => entry.trim());
  // Lista mais curta que a cadeia declarada: a requisição não passou por todos os proxies.
  const candidate = chain.at(-hops);

  return candidate && isIP(candidate) !== 0 ? candidate : null;
}
