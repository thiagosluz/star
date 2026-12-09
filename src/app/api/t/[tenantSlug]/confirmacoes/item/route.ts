/**
 * Rota POST pré-hidratação — Confirmação de item do checklist (FASE 190 · E76).
 *
 * Sem bundle (4G lento) ou sem JS, o clique no botão de confirmação envia um POST
 * HTTP comum para esta rota em vez de depender do replay do React.
 */
import { z } from 'zod';

import { resolveConfirmationItemAction } from '@/app/actions/admin-actions';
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

  const parsedEventId = z.string().uuid().safeParse(formData.get('eventId'));
  const fallback = parsedEventId.success
    ? tenantPath(tenantSlug, `/administracao/eventos/${parsedEventId.data}/confirmacoes`)
    : tenantPath(tenantSlug, '/administracao');

  try {
    const result = await resolveConfirmationItemAction(null, formData);
    return redirectTenantReturn(
      tenantSlug,
      formData.get('returnTo'),
      fallback,
      result.ok ? undefined : { erroItem: result.code ?? 'FAILED' },
    );
  } catch (error) {
    const redirectLocation = extractNextRedirectLocation(error);
    if (redirectLocation) return redirectSeeOther(redirectLocation);
    throw error;
  }
}
