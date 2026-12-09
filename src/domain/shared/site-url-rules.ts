/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — URL base e segurança de rotas/origem (FASE 190)
 *
 *  Regras puras sem Next nem rede para:
 *    1. Resolver `metadataBase` a partir de `APP_URL` sem nunca lançar em valor
 *       malformado, garantindo URLs absolutas de OpenGraph/WhatsApp em produção.
 *    2. Validar `returnTo` em rotas POST pré-hidratação, bloqueando open redirect.
 *    3. Validar mesma origem (`Origin`/`Host`/`Sec-Fetch-Site`) contra CSRF.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

const DEFAULT_APP_ORIGIN = 'http://localhost:3000';

/**
 * Resolve `metadataBase` a partir de uma URL configurada. Aceita apenas `http:`
 * e `https:`; valores vazios ou inválidos caem no fallback local sem lançar.
 */
export function resolveMetadataBase(rawUrl?: string | null): URL {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return new URL(DEFAULT_APP_ORIGIN);

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return new URL(DEFAULT_APP_ORIGIN);
    }
    return parsed;
  } catch {
    return new URL(DEFAULT_APP_ORIGIN);
  }
}

/**
 * Aceita apenas caminhos relativos internos à instituição (`/t/<slug>/...`),
 * sem prefixo duplo (`//`), barra invertida (`\`) ou caracteres de controle.
 */
export function safeTenantReturnPath(
  tenantSlug: string,
  raw: string | null | undefined,
  fallback: string,
): string {
  const value = (raw ?? '').trim();
  const prefix = `/t/${tenantSlug}/`;
  if (!value.startsWith(prefix)) return fallback;
  if (value.startsWith('//') || value.includes('\\')) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  return value;
}

function parseOriginHost(rawOrigin: string): { origin: string; host: string } | null {
  try {
    const url = new URL(rawOrigin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return { origin: url.origin, host: url.host.toLowerCase() };
  } catch {
    return null;
  }
}

/**
 * Garante que um POST de formulário HTML nativo partiu da mesma origem da aplicação.
 * Se o navegador enviar `Origin`, o host (ou origem configurada em `APP_URL`) precisa
 * coincidir. Sem `Origin`, recusa apenas quando `Sec-Fetch-Site` indica `cross-site`.
 */
export function isSameOriginRequest(input: {
  origin: string | null;
  host: string | null;
  appUrl?: string | null;
  secFetchSite?: string | null;
}): boolean {
  if (!input.origin) {
    return input.secFetchSite?.toLowerCase() !== 'cross-site';
  }

  const parsedOrigin = parseOriginHost(input.origin);
  if (!parsedOrigin) return false;

  const allowedHosts = new Set<string>();
  const requestHost = (input.host ?? '').trim().toLowerCase();
  if (requestHost) allowedHosts.add(requestHost);

  const rawAppUrl = (input.appUrl ?? '').trim();
  if (rawAppUrl) {
    const appOrigin = parseOriginHost(rawAppUrl);
    if (appOrigin) allowedHosts.add(appOrigin.host);
  }

  return allowedHosts.has(parsedOrigin.host);
}
