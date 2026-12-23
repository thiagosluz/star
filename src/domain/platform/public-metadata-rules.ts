/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  METADADOS DAS PÁGINAS PÚBLICAS (FASE 202 · ADR-729)
 *
 *  A home e a página da instituição saíam sem endereço canônico e sem imagem: o link
 *  colado no WhatsApp virava uma linha de texto, e cada `?pagina=` contava como outra
 *  página para o buscador.
 *
 *  O Next não herda `openGraph` do layout campo a campo: a página que declara o dela
 *  descarta o do pai INTEIRO. Por isso o objeto completo é montado aqui, em vez de cada
 *  tela lembrar de repetir nome do site, idioma e imagem.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import type { Metadata } from 'next';

export const DEFAULT_SHARE_IMAGE = {
  url: '/compartilhar-koveno.png',
  width: 1200,
  height: 630,
  alt: 'Koveno — eventos acadêmicos, corporativos e comunitários',
} as const;

const DESCRIPTION_LIMIT = 200;

/** Corta em palavra inteira: o buscador e o cartão do link cortariam no meio. */
export function shareDescription(text: string | null | undefined): string | undefined {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return undefined;
  if (clean.length <= DESCRIPTION_LIMIT) return clean;
  const cut = clean.slice(0, DESCRIPTION_LIMIT);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > 0 ? lastSpace : DESCRIPTION_LIMIT).trimEnd()}…`;
}

export function publicPageMetadata(input: {
  title: string;
  description?: string | null;
  /** Caminho sem o domínio; o layout raiz o completa com `metadataBase`. */
  path: string;
  imageUrl?: string | null;
  /** O título já traz a marca, e o "· Koveno" do layout a repetiria. */
  absoluteTitle?: boolean;
}): Metadata {
  const description = shareDescription(input.description);
  const imageUrl = input.imageUrl?.trim();
  const images = imageUrl ? [{ url: imageUrl, alt: input.title }] : [{ ...DEFAULT_SHARE_IMAGE }];

  return {
    title: input.absoluteTitle ? { absolute: input.title } : input.title,
    description,
    alternates: { canonical: input.path },
    openGraph: {
      type: 'website',
      siteName: 'Koveno',
      locale: 'pt_BR',
      url: input.path,
      title: input.title,
      description,
      images,
    },
    twitter: { card: 'summary_large_image', title: input.title, description, images: images.map((i) => i.url) },
  };
}

/**
 * O canônico de uma lista guarda só o que muda o CONTEÚDO dela: a aba e a página. Busca e
 * filtro são recortes da mesma lista e apontam para ela.
 */
export function listCanonicalPath(
  base: string,
  input: { tab?: string | null; page?: string | null } = {},
): string {
  const params = new URLSearchParams();
  if (input.tab) params.set('aba', input.tab);
  if (input.page && /^\d+$/.test(input.page) && Number(input.page) > 1) {
    params.set('pagina', String(Number(input.page)));
  }
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}
