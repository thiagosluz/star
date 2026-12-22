'use client';

import { useEffect, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';

/**
 * Miniatura do acervo que diz quando o arquivo sumiu (FASE 198): o registro existe e o
 * objeto não, e o navegador desenhava só o ícone de imagem quebrada.
 */
export function MediaThumbnail({ src, alt }: { src: string; alt: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const [missing, setMissing] = useState(false);

  /** A imagem pode falhar ANTES da hidratação, e aí o `onError` do React não ouve. */
  useEffect(() => {
    const image = ref.current;
    if (image?.complete && image.currentSrc && image.naturalWidth === 0) {
      const frame = requestAnimationFrame(() => setMissing(true));
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, []);

  if (missing) {
    return (
      <span
        className="flex flex-col items-center gap-1 px-1 text-center text-xs leading-tight text-muted-foreground"
        data-testid="media-thumbnail-missing"
      >
        <ImageOff className="size-4" aria-hidden />
        Arquivo indisponível
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={src}
      alt={alt}
      loading="lazy"
      className="size-full object-cover"
      onError={() => setMissing(true)}
    />
  );
}
