import {
  buildMobileCertificateDownloadPath,
  parseMobileEventIdParam,
  parseMobileLimitParam,
} from '@/domain/mobile/mobile-participant-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  guardMobileTenantRoute,
  mobileJsonError,
  mobileJsonOk,
} from '@/lib/auth/guard-mobile-api';
import { listCertificates } from '@/lib/certificates/certificate-read-service';

export const dynamic = 'force-dynamic';

/**
 * GET /api/mobile/v1/t/[tenantSlug]/certificados
 * Lista os certificados emitidos para o participante autenticado, com link autenticado do PDF.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string }> },
) {
  const { tenantSlug } = await context.params;
  const guard = await guardMobileTenantRoute({
    request,
    tenantSlug,
    permission: PERMISSIONS.CERTIFICATE_READ_OWN,
  });
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const parsedEventId = parseMobileEventIdParam(url.searchParams.get('evento'));
  if (!parsedEventId.ok) {
    return mobileJsonError('INVALID_INPUT', parsedEventId.message);
  }
  const limit = parseMobileLimitParam(url.searchParams.get('limite'), 50, 100);

  const result = await listCertificates({
    tenantId: guard.tenantId,
    userId: guard.user.id,
    eventId: parsedEventId.eventId ?? undefined,
    limit,
  });

  if (!result.ok) {
    return mobileJsonError('INTERNAL_ERROR', result.message);
  }

  return mobileJsonOk({
    certificates: result.certificates.map((certificate) => ({
      ...certificate,
      downloadPath: certificate.hasFile
        ? buildMobileCertificateDownloadPath(certificate.validationCode)
        : null,
    })),
    total: result.certificates.length,
  });
}
