/**
 * Senha que já apareceu em vazamento (FASE 202 · ADR-731).
 *
 * A consulta é por faixa: sai o COMEÇO do SHA-1 (5 de 40 caracteres), volta uma lista com
 * centenas de finais, e a comparação acontece aqui. A senha, o e-mail e o hash inteiro
 * nunca saem do servidor.
 */
export const BREACHED_PASSWORD_CODE = 'PASSWORD_COMPROMISED';

export const BREACHED_PASSWORD_MESSAGE =
  'Esta senha já apareceu em vazamentos de outros sites. Escolha uma senha diferente.';

/** Só com declaração explícita: teste e desenvolvimento não dependem da internet. */
export function isPasswordBreachCheckEnabled(env: Record<string, string | undefined>): boolean {
  return env.BREACH_CHECK_ENABLED?.trim().toLowerCase() === 'true';
}

export function splitPasswordHash(sha1Hex: string): { prefix: string; suffix: string } {
  const upper = sha1Hex.toUpperCase();
  return { prefix: upper.slice(0, 5), suffix: upper.slice(5) };
}

/**
 * A resposta traz `FINAL:CONTAGEM` por linha. Contagem zero é enchimento: o serviço
 * completa a lista para o tamanho dela não revelar a faixa pedida.
 */
export function isSuffixBreached(body: string, suffix: string): boolean {
  const wanted = suffix.toUpperCase();
  return body.split(/\r?\n/).some((line) => {
    const [candidate, count] = line.trim().split(':');
    return candidate?.toUpperCase() === wanted && Number(count) > 0;
  });
}
