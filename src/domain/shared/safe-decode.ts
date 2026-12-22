/**
 * `decodeURIComponent` LANÇA com sequência malformada (`%E0%A4%A`), e quem escreve a URL é
 * o visitante: sem isto, um endereço quebrado virava erro 500 numa rota pública (F198).
 */
export function safeDecodeURIComponent(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}
