import { safeDecodeURIComponent } from '@/domain/shared/safe-decode';
import { getTenantContext } from '@/lib/events/event-repository';
import { getObjectBuffer } from '@/lib/storage/s3-client';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ASSETS_BUCKET = process.env.S3_BUCKET_ASSETS ?? 'eventflow-assets';

function mimeFromKey(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'application/octet-stream';
}

/**
 * Extrai a chave segura dentro do bucket público de mídia (`eventflow-assets`),
 * restringindo a leitura estritamente ao prefixo `tenants/<tenantId>/`.
 */
function extractTenantAssetKey(rawUrl: string, tenantId: string): string | null {
  let pathname = '';
  try {
    pathname = new URL(rawUrl).pathname;
  } catch {
    return null;
  }

  const marker = `/${ASSETS_BUCKET}/`;
  const idx = pathname.indexOf(marker);
  if (idx === -1) return null;

  const key = safeDecodeURIComponent(pathname.slice(idx + marker.length));
  if (!key?.startsWith(`tenants/${tenantId}/`)) return null;
  if (key.includes('..') || key.includes('\\')) return null;

  return key;
}

/**
 * Proxy same-origin para imagens do Mídia Kit (capa, logo, portfólio, parceiros).
 *
 * Serve objetos públicos do bucket `eventflow-assets` do próprio tenant pelo
 * mesmo host da aplicação, evitando quebra quando o navegador acessa por outro
 * host/HTTPS ou durante a geração de PDF/impressão.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
): Promise<Response> {
  const { tenantSlug } = await context.params;
  const tenant = await getTenantContext(tenantSlug);
  if (!tenant) {
    return new Response('Instituição não encontrada.', { status: 404 });
  }

  const url = new URL(request.url);
  const src = url.searchParams.get('src') ?? '';
  const key = extractTenantAssetKey(src, tenant.tenantId);

  if (!key) {
    return new Response('Imagem não permitida.', { status: 400 });
  }

  try {
    const buffer = await getObjectBuffer(ASSETS_BUCKET, key);
    return new Response(new Uint8Array(buffer), {
      headers: {
        'content-type': mimeFromKey(key),
        'cache-control': 'public, max-age=3600',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return new Response('Imagem não encontrada.', { status: 404 });
  }
}
