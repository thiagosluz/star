/**
 * Tamanhos menores da imagem enviada (FASE 171 · ADR-603)
 *
 * A medida e a existência das variantes ficam no NOME do objeto: `foto@1920x1080.webp` promete
 * `foto@1920x1080.w480.webp` e irmãs. Assim quem só tem a URL (um bloco em JSON, uma coluna)
 * monta o `srcset` sem consultar o banco, e imagem antiga, sem a marca, continua com um `src`.
 *
 * O navegador não volta para o `src` quando um candidato do `srcset` dá 404: por isso a marca só
 * é gravada depois de todas as variantes existirem, e só vale em endereço do nosso acervo. O `@`
 * não sobrevive a `sanitizeFileName`, então ninguém a fabrica pelo nome do arquivo.
 */
import type { ImageTarget } from '@/domain/events/image-rules';

export const RESPONSIVE_WIDTHS = [480, 960, 1440] as const;

/** Só o que ocupa largura de tela. Logotipo e avatar já nascem pequenos. */
export const RESPONSIVE_TARGETS: readonly ImageTarget[] = ['COVER', 'GALLERY', 'TENANT_COVER'];

const MARKED = /^(.*\/tenants\/[0-9a-f-]{36}\/.+@(\d{1,5})x(\d{1,5}))\.webp$/i;
const VARIANT = /^(.+@\d{1,5}x\d{1,5})\.w\d{1,5}\.webp$/i;

export function isResponsiveTarget(target: string): boolean {
  return (RESPONSIVE_TARGETS as readonly string[]).includes(target);
}

/** Variante quase do tamanho do original não economiza nada. */
export function variantWidths(width: number): number[] {
  return RESPONSIVE_WIDTHS.filter((candidate) => candidate <= width * 0.8);
}

export function markedKey(webpKey: string, width: number, height: number): string {
  return webpKey.replace(/\.webp$/i, `@${width}x${height}.webp`);
}

export function variantKey(key: string, width: number): string {
  return key.replace(/\.webp$/i, `.w${width}.webp`);
}

/** A chave (ou URL) tem a marca do acervo? Devolve a medida original. */
export function readMarkedSize(keyOrUrl: string): { width: number; height: number } | null {
  const match = MARKED.exec(`/${keyOrUrl}`);
  if (!match) return null;
  const width = Number(match[2]);
  const height = Number(match[3]);
  return width > 0 && height > 0 ? { width, height } : null;
}

/** Todas as chaves que pertencem a uma imagem: ela mesma e as variantes prometidas pelo nome. */
export function ownedKeys(key: string): string[] {
  const size = readMarkedSize(key);
  return size ? [key, ...variantWidths(size.width).map((width) => variantKey(key, width))] : [key];
}

/** De uma variante para a imagem a que ela pertence. */
export function baseKeyOfVariant(key: string): string | null {
  const match = VARIANT.exec(key);
  return match ? `${match[1]}.webp` : null;
}

export interface ResponsiveImage {
  width: number;
  height: number;
  srcSet?: string;
}

export function describeResponsiveImage(url: string): ResponsiveImage | null {
  const size = readMarkedSize(url);
  if (!size) return null;
  const widths = variantWidths(size.width);
  if (widths.length === 0) return size;

  return {
    ...size,
    srcSet: [
      ...widths.map((width) => `${variantKey(url, width)} ${width}w`),
      `${url} ${size.width}w`,
    ].join(', '),
  };
}
