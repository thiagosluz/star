/**
 * Rota POST pré-hidratação — Inscrição em evento e atividade (FASE 190 · E76).
 */
import { registerForActivityAction, registerForEventAction } from '@/app/actions/registration-actions';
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

  const kind = formData.get('kind');
  const eventSlug = typeof formData.get('eventSlug') === 'string' ? (formData.get('eventSlug') as string).trim() : '';
  const activitySlug =
    typeof formData.get('activitySlug') === 'string' ? (formData.get('activitySlug') as string).trim() : '';

  const fallback =
    kind === 'activity' && eventSlug && activitySlug
      ? tenantPath(tenantSlug, `/eventos/${eventSlug}/atividades/${activitySlug}`)
      : eventSlug
        ? tenantPath(tenantSlug, `/eventos/${eventSlug}/inscricao`)
        : tenantPath(tenantSlug, '/eventos');

  try {
    const result =
      kind === 'activity'
        ? await registerForActivityAction(null, formData)
        : await registerForEventAction(null, formData);

    return redirectTenantReturn(
      tenantSlug,
      formData.get('returnTo'),
      fallback,
      result.ok ? undefined : { inscricaoErro: result.code ?? 'INVALID_INPUT' },
    );
  } catch (error) {
    const redirectLocation = extractNextRedirectLocation(error);
    if (redirectLocation) return redirectSeeOther(redirectLocation);
    throw error;
  }
}
