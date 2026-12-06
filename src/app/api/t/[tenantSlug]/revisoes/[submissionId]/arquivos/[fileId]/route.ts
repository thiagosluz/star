import { Readable } from 'node:stream';

import { getAuthenticatedUser } from '@/lib/auth/session';
import { resolveOperationalTenant } from '@/lib/tenancy/operational-tenant';
import { openReviewerFile } from '@/lib/review/submission-service';
import { getObjectStream, sanitizeFileName } from '@/lib/storage/s3-client';
import { tenantApiError } from '@/lib/api/tenant-api-error';
import { logger } from '@/lib/observability/logger';
import { errorMessage } from '@/lib/db/prisma-errors';
import { isUuid } from '@/domain/validation/id-rules';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  GET /api/t/<slug>/revisoes/<submissionId>/arquivos/<fileId>   (FASE 182 · ADR-643)
 *
 *  O arquivo que o REVISOR baixa. Não é URL assinada porque a chave do objeto
 *  carrega o nome que o autor deu ao arquivo — e na revisão cega esse nome é
 *  pista de autoria. A rota confere a sessão e a ATRIBUIÇÃO a cada clique e manda
 *  os bytes como "Trabalho <protocolo>.pdf".
 *
 *  Sem sessão → 401; sem atribuição, arquivo de outra submissão ou de outra
 *  instituição → 404 (o mesmo "não encontrado": distinguir contaria informação);
 *  arquivo em inspeção ou bloqueado → 409/403 com o motivo.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  context: { params: Promise<{ tenantSlug: string; submissionId: string; fileId: string }> },
): Promise<Response> {
  const { tenantSlug, submissionId, fileId } = await context.params;

  if (!isUuid(submissionId)) {
    return tenantApiError(404, 'NOT_FOUND', 'Arquivo não encontrado.');
  }
  if (!isUuid(fileId)) {
    return tenantApiError(404, 'NOT_FOUND', 'Arquivo não encontrado.');
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return tenantApiError(401, 'NOT_AUTHENTICATED', 'Sessão expirada. Entre novamente.');
  }

  const operational = await resolveOperationalTenant(tenantSlug);
  if (!operational.ok) {
    return tenantApiError(
      operational.code === 'TENANT_SUSPENDED' ? 403 : 404,
      operational.code,
      operational.message,
    );
  }

  const opened = await openReviewerFile(operational.tenant.id, {
    submissionId,
    fileId,
    reviewerId: user.id,
  });

  if (!opened.ok) {
    const status =
      opened.code === 'FILE_SCANNING'
        ? 409
        : opened.code === 'FILE_BLOCKED' || opened.code === 'FORBIDDEN'
          ? 403
          : opened.code === 'NOT_FOUND'
            ? 404
            : 500;
    return tenantApiError(status, opened.code, opened.message);
  }

  try {
    const nodeStream = await getObjectStream(opened.bucket, opened.storageKey);
    const webStream = Readable.toWeb(nodeStream as Readable) as ReadableStream;
    /** O nome ASCII para navegadores antigos e o UTF-8 (RFC 5987) para os demais. */
    const asciiName = sanitizeFileName(opened.downloadName);

    return new Response(webStream, {
      status: 200,
      headers: {
        'Content-Type': opened.mimeType || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(opened.downloadName)}`,
        'Content-Length': String(opened.sizeBytes),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    logger.error(`[reviewer-file] falha ao transmitir o arquivo ${fileId}: ${errorMessage(error)}`);
    return tenantApiError(500, 'INTERNAL', 'Não foi possível ler o arquivo no armazenamento.');
  }
}
