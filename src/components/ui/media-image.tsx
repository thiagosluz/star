import type { ComponentProps, ReactNode } from 'react';

import { describeResponsiveImage } from '@/domain/media/responsive-image-rules';
import {
  resolveMediaImageLoading,
  sanitizeMediaImageSrc,
} from '@/domain/ui/media-image-rules';
import { cn } from '@/lib/utils/cn';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  UI — Primitivo responsivo `<MediaImage />` (FASE 162 · ADR-570)
 *
 *  Server/Client-safe (sem `'use client'`): sanitiza `src`, aplica `loading` /
 *  `decoding` / `fetchPriority` coerentes com `priority` e aceita dimensões
 *  explícitas (`width`/`height`) para prevenir Cumulative Layout Shift (CLS).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export interface MediaImageProps
  extends Omit<ComponentProps<'img'>, 'src' | 'loading' | 'decoding' | 'fetchPriority'> {
  src: string | null | undefined;
  alt: string;
  /** Quando `true`, prioriza o download (ex.: imagem hero acima da dobra). */
  priority?: boolean;
  /** Conteúdo de fallback quando `src` for nulo ou inválido. */
  fallback?: ReactNode;
}

export function MediaImage({
  src,
  alt,
  priority = false,
  fallback = null,
  className,
  sizes,
  ...props
}: MediaImageProps) {
  const safeSrc = sanitizeMediaImageSrc(src);
  if (!safeSrc) {
    return <>{fallback}</>;
  }

  const attrs = resolveMediaImageLoading(priority);
  // Imagem do acervo com tamanhos menores: o navegador escolhe, e a medida reserva o espaço.
  const responsive = describeResponsiveImage(safeSrc);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={safeSrc}
      srcSet={responsive?.srcSet}
      sizes={responsive?.srcSet ? (sizes ?? '100vw') : undefined}
      width={responsive?.width}
      height={responsive?.height}
      alt={alt}
      loading={attrs.loading}
      decoding={attrs.decoding}
      fetchPriority={attrs.fetchPriority}
      className={cn('object-cover', className)}
      {...props}
    />
  );
}
