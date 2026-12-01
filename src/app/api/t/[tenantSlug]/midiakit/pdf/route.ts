import { PERMISSIONS } from '@/domain/rbac/permissions';
import { isMediaKitPdfFormat, type MediaKitPdfFormat } from '@/domain/sponsors/media-kit-rules';
import { isUuid } from '@/domain/validation/id-rules';
import { tenantApiError } from '@/lib/api/tenant-api-error';
import { guardAction } from '@/lib/auth/guard-action';
import { exportEventMediaKitPdf } from '@/lib/sponsors/media-kit-service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  EXPORTAÇÃO PDF VETORIAL DO MÍDIA KIT (FASE 152 · ADR-552)
 *  `GET /api/t/<tenantSlug>/midiakit/pdf?eventId=<uuid>&formato=a4|presentation`
 *
 *  Fica em `/api/t/[tenantSlug]/midiakit/pdf` (e não sob `/eventos/[eventId]`)
 *  porque `/api/t/[tenantSlug]/eventos/[eventSlug]` já ocupa o segmento dinâmico.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
): Promise<Response> {
  const { tenantSlug } = await context.params;
  const url = new URL(request.url);
  const eventId = url.searchParams.get('eventId') ?? '';

  if (eventId.length === 0) {
    return tenantApiError(400, 'INVALID_INPUT', 'Informe o evento para exportar o Mídia Kit em PDF.');
  }

  if (!isUuid(eventId)) {
    return tenantApiError(
      400,
      'INVALID_INPUT',
      'O evento informado para exportação do Mídia Kit não é um identificador válido.',
    );
  }

  const rawFormat = url.searchParams.get('formato') ?? 'a4';
  if (!isMediaKitPdfFormat(rawFormat)) {
    return tenantApiError(
      400,
      'INVALID_INPUT',
      'Formato inválido. Use "a4" ou "presentation".',
    );
  }
  const format: MediaKitPdfFormat = rawFormat;

  const auth = await guardAction({
    tenantSlug,
    permission: PERMISSIONS.SPONSOR_MANAGE,
    allowedScopes: ['TENANT', 'EVENT'],
    eventId,
  });

  if (!auth.ok) {
    return tenantApiError(
      403,
      auth.state.code ?? 'FORBIDDEN',
      auth.state.message ?? 'Permissão negada para exportar o Mídia Kit em PDF.',
    );
  }

  const exported = await exportEventMediaKitPdf({
    tenantId: auth.tenantId,
    tenantSlug,
    eventId,
    actorId: auth.userId,
    format,
  });

  if (!exported.ok) {
    return tenantApiError(
      exported.code === 'NOT_FOUND' ? 404 : 500,
      exported.code,
      exported.message,
    );
  }

  return new Response(new Uint8Array(exported.pdf), {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${exported.filename}"`,
      'cache-control': 'no-store',
    },
  });
}
