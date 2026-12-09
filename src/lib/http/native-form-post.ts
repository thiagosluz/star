/**
 * Helpers compartilhados pelas rotas POST pré-hidratação (FASE 190 · E76).
 *
 * Mantém a trava same-origin contra CSRF e redireciona em 303 See Other apenas
 * para caminhos relativos da própria instituição (`safeTenantReturnPath`).
 */
import { NextResponse } from 'next/server';

import { isSameOriginRequest, safeTenantReturnPath } from '@/domain/shared/site-url-rules';

export function assertSameOriginPost(request: Request): NextResponse | null {
  const allowed = isSameOriginRequest({
    origin: request.headers.get('origin'),
    host: request.headers.get('host'),
    appUrl: process.env.APP_URL,
    secFetchSite: request.headers.get('sec-fetch-site'),
  });

  if (allowed) return null;

  return NextResponse.json(
    { ok: false, code: 'INVALID_ORIGIN', message: 'Origem da requisição não autorizada.' },
    { status: 403 },
  );
}

function toSafeRelativeLocation(rawPath: string, fallback = '/'): string {
  const cleaned = rawPath.trim();
  if (
    !cleaned.startsWith('/') ||
    cleaned.startsWith('//') ||
    cleaned.includes('\r') ||
    cleaned.includes('\n')
  ) {
    return fallback;
  }
  return cleaned;
}

/**
 * Redireciona em HTTP 303 com Location RELATIVA (`/t/...`), nunca usando
 * `request.url` (que dentro de `next start -H 0.0.0.0` resolve para `0.0.0.0:3000`
 * e faz o navegador abortar a navegação com ERR_ABORTED).
 */
export function redirectSeeOther(path: string): NextResponse {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: toSafeRelativeLocation(path) },
  });
}

export function redirectTenantReturn(
  tenantSlug: string,
  rawReturnTo: FormDataEntryValue | null,
  fallbackPath: string,
  queryExtras?: Record<string, string | null | undefined>,
): NextResponse {
  const basePath = safeTenantReturnPath(
    tenantSlug,
    typeof rawReturnTo === 'string' ? rawReturnTo : null,
    fallbackPath,
  );
  const url = new URL(basePath, 'http://localhost');

  if (queryExtras) {
    for (const [key, value] of Object.entries(queryExtras)) {
      if (value) url.searchParams.set(key, value);
    }
  }

  return redirectSeeOther(`${url.pathname}${url.search}${url.hash}`);
}

/**
 * Quando uma Server Action reaproveitada chama `redirect(...)` do Next.js (ex.:
 * visitante anônimo redirecionado para `/login?redirectTo=...`), o erro traz
 * `digest` iniciando em `NEXT_REDIRECT;`. Propagamos o destino em HTTP 303.
 */
export function extractNextRedirectLocation(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('digest' in error)) return null;
  const digest = (error as { digest?: unknown }).digest;
  if (typeof digest !== 'string' || !digest.startsWith('NEXT_REDIRECT;')) return null;

  const parts = digest.split(';');
  const location = parts[2];
  if (!location || !location.startsWith('/') || location.startsWith('//')) return null;
  return location;
}
