import { PERMISSIONS } from '@/domain/rbac/permissions';
import { isUuid } from '@/domain/validation/id-rules';
import { tenantApiError } from '@/lib/api/tenant-api-error';
import { guardAction } from '@/lib/auth/guard-action';
import { exportEventSurveyReportPdf } from '@/lib/surveys/survey-service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Relatório Executivo Pós-Evento em PDF (FASE 154 · ADR-560).
 * `GET /api/t/<tenantSlug>/pesquisa/relatorio-pdf?eventId=<uuid>`
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
): Promise<Response> {
  const { tenantSlug } = await context.params;
  const url = new URL(request.url);
  const eventId = url.searchParams.get('eventId') ?? '';

  if (eventId.length === 0) {
    return tenantApiError(400, 'INVALID_INPUT', 'Informe o evento para gerar o relatório PDF.');
  }

  if (!isUuid(eventId)) {
    return tenantApiError(
      400,
      'INVALID_INPUT',
      'O evento informado para o relatório da pesquisa não é um identificador válido.',
    );
  }

  const auth = await guardAction({
    tenantSlug,
    permission: PERMISSIONS.EVENT_UPDATE,
    allowedScopes: ['TENANT', 'EVENT'],
    eventId,
  });

  if (!auth.ok) {
    return tenantApiError(
      403,
      auth.state.code ?? 'FORBIDDEN',
      auth.state.message ?? 'Permissão negada para gerar o relatório da pesquisa.',
    );
  }

  const exported = await exportEventSurveyReportPdf({
    tenantId: auth.tenantId,
    eventId,
    actorId: auth.userId,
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
