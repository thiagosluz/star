/**
 * Rota POST pré-hidratação — Entrada/saída manual no balcão (FASE 190 · E76).
 */
import { checkInAction, checkOutAction } from '@/app/actions/attendance-actions';
import { tenantPath } from '@/domain/tenancy/resolution';
import {
  assertSameOriginPost,
  extractNextRedirectLocation,
  redirectSeeOther,
  redirectTenantReturn,
} from '@/lib/http/native-form-post';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ tenantSlug: string }> },
) {
  const originError = assertSameOriginPost(request);
  if (originError) return originError;

  const { tenantSlug } = await params;
  const formData = await request.formData();
  formData.set('tenantSlug', tenantSlug);

  const fallback = tenantPath(tenantSlug, '/credenciamento');
  const mode = formData.get('mode');

  try {
    const result =
      mode === 'out'
        ? await checkOutAction(null, formData)
        : await checkInAction(null, formData);

    return redirectTenantReturn(
      tenantSlug,
      formData.get('returnTo'),
      fallback,
      result.ok ? undefined : { erroBalcao: result.code ?? 'FAILED' },
    );
  } catch (error) {
    const redirectLocation = extractNextRedirectLocation(error);
    if (redirectLocation) return redirectSeeOther(redirectLocation);
    throw error;
  }
}
