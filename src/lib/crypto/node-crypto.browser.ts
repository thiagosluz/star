/**
 * O que o NAVEGADOR recebe no lugar de `node:crypto` (FASE 169 · ADR-593).
 *
 * Regras de domínio usadas por telas trazem, no mesmo arquivo, hash que só o servidor
 * calcula. Sem esta troca o empacotador mandava a criptografia inteira do Node (mais de
 * 400 KB) para o navegador, e ela sonda `eval` ao carregar. Falha alto: hash no cliente
 * seria defeito, não recurso.
 */
function serverOnly(): never {
  throw new Error('node:crypto só existe no servidor.');
}

export const createHash = serverOnly;
export const randomBytes = serverOnly;
