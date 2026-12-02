/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Regras puras do primitivo `<MediaImage />` (FASE 162 · ADR-570)
 *
 *  Sanitiza URLs de mídia (aceitando caminhos relativos `/...` e HTTP/HTTPS,
 *  recusando protocolos perigosos como `javascript:` ou `data:text/html`) e
 *  define atributos de carregamento para reduzir LCP e zerar CLS.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|avif|gif);base64,[a-z0-9+/=]+$/i;

export function sanitizeMediaImageSrc(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Caminho relativo interno (ex.: /api/media/..., /images/...) — bloqueia //evil.com
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }

  if (SAFE_DATA_IMAGE_RE.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export interface MediaImageLoadingAttrs {
  loading: 'eager' | 'lazy';
  decoding: 'sync' | 'async';
  fetchPriority: 'high' | 'auto';
}

export function resolveMediaImageLoading(priority = false): MediaImageLoadingAttrs {
  if (priority) {
    return {
      loading: 'eager',
      decoding: 'sync',
      fetchPriority: 'high',
    };
  }

  return {
    loading: 'lazy',
    decoding: 'async',
    fetchPriority: 'auto',
  };
}
