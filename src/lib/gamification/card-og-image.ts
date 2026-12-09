/**
 * Resolução segura da arte da carta para OpenGraph (Fatia 1 · H1).
 *
 * Nunca permite que `ImageResponse`/Satori faça `fetch` para URL arbitrária
 * configurada no banco (SSRF). Apenas objetos armazenados no bucket público
 * de mídia configurado pela plataforma são lidos pelo cliente S3 interno e
 * convertidos em PNG inline (`data:image/png;base64,...`).
 */
import sharp from 'sharp';

import { BUCKETS, getObjectBuffer } from '@/lib/storage/s3-client';

const MAX_OG_SOURCE_BYTES = 5 * 1024 * 1024;
const OG_ART_SIZE = 680;

function trustedStorageOrigins(): Set<string> {
  const origins = new Set<string>();
  for (const raw of [
    process.env.S3_PUBLIC_URL,
    process.env.S3_PUBLIC_ENDPOINT,
    process.env.S3_ENDPOINT,
  ]) {
    if (!raw) continue;
    try {
      origins.add(new URL(raw).origin);
    } catch {
      // ignora URL malformada
    }
  }
  return origins;
}

/**
 * Extrai a chave no bucket `assets` se e somente se a URL apontar para o
 * endpoint S3 configurado pela plataforma e para o bucket de assets.
 */
export function extractTrustedAssetKey(
  imageUrl: string | null | undefined,
  assetsBucket: string,
  allowedOrigins: ReadonlySet<string> = trustedStorageOrigins(),
): string | null {
  if (!imageUrl || !assetsBucket) return null;

  let parsed: URL;
  try {
    parsed = new URL(imageUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (!allowedOrigins.has(parsed.origin)) return null;
  if (parsed.username || parsed.password) return null;

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }

  if (
    decodedPath.includes('..') ||
    decodedPath.includes('\\') ||
    /[\x00-\x1f\x7f]/.test(decodedPath)
  ) {
    return null;
  }

  const bucketPrefix = `/${assetsBucket}/`;
  if (!decodedPath.startsWith(bucketPrefix)) return null;

  const key = decodedPath.slice(bucketPrefix.length);
  if (!key || key.startsWith('/') || key.includes('//')) return null;

  return key;
}

export async function resolveSafeCardOgImage(
  imageUrl: string | null | undefined,
): Promise<string | null> {
  let assetsBucket: string;
  try {
    assetsBucket = BUCKETS.assets();
  } catch {
    return null;
  }

  const key = extractTrustedAssetKey(imageUrl, assetsBucket);
  if (!key) return null;

  try {
    const raw = await getObjectBuffer(assetsBucket, key);
    if (raw.length === 0 || raw.length > MAX_OG_SOURCE_BYTES) return null;

    // Satori não suporta WebP em todos os cenários; normalizar para PNG garante
    // renderização consistente e valida o conteúdo da imagem.
    const png = await sharp(raw, { limitInputPixels: 25_000_000 })
      .resize({ width: OG_ART_SIZE, height: OG_ART_SIZE, fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer();

    return `data:image/png;base64,${png.toString('base64')}`;
  } catch {
    return null;
  }
}
