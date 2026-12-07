/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PROXY (antigo Middleware) — resolução de tenant
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  NOTA SOBRE O NEXT.JS 16
 *  ─────────────────────────────────────────────────────────────────────────────
 *  No Next.js 16 o Middleware passou a se chamar **Proxy** e roda por padrão no
 *  **runtime Node.js** (não mais no Edge). Isso é decisivo aqui: podemos usar o
 *  Prisma diretamente para resolver o tenant, sem um hop HTTP para uma API
 *  interna nem um cache distribuído só para isso.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE ESTE ARQUIVO FAZ (E O QUE NÃO FAZ)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  FAZ:
 *    • descobre a qual instituição a requisição pertence (subdomínio, domínio
 *      customizado ou prefixo de path);
 *    • reescreve a URL para o segmento `/t/<slug>` quando o tenant vem do host,
 *      de modo que o restante da aplicação use sempre a mesma estrutura;
 *    • injeta headers com o tenant resolvido, evitando uma segunda consulta ao
 *      banco nas camadas seguintes;
 *    • bloqueia rotas administrativas de tenant quando não há tenant no host.
 *
 *  NÃO FAZ:
 *    • autenticação ou autorização. A documentação do Next é explícita: o Proxy
 *      serve para verificações OTIMISTAS, não como solução de autorização. Toda
 *      checagem real acontece em `requirePermission()` na camada de dados, perto
 *      do dado. Confiar no Proxy para autorizar seria uma vulnerabilidade.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { NextResponse, type NextRequest } from 'next/server';
import { resolveTenant, tenantPath, PATH_TENANT_PREFIX } from '@/domain/tenancy/resolution';
import { incCounter, observeDuration } from '@/lib/observability/metrics';
import { reportException } from '@/lib/observability/error-tracking';
import { routeLabel } from '@/lib/observability/route-label';
import {
  buildContentSecurityPolicy,
  HSTS_VALUE,
  originOf,
  reportTargetOf,
} from '@/domain/platform/csp-rules';
import { isLocalDeployment, type BootEnv } from '@/domain/platform/boot-security-rules';
import { lookupTenant } from '@/lib/tenancy/tenant-resolver';

/** Headers internos com o resultado da resolução. */
export const TENANT_HEADERS = {
  id: 'x-ef-tenant-id',
  slug: 'x-ef-tenant-slug',
  source: 'x-ef-tenant-source',
  /**
   * O caminho canônico pedido (`/t/<slug>/...` + query). O layout do painel não recebe
   * a URL; sem este cabeçalho, quem abria `/t/<slug>/explorar` sem sessão voltava do
   * login para o painel, não para onde ia (F188 · S19). Escrito só aqui, como os outros.
   */
  path: 'x-ef-tenant-path',
} as const;

/** Override de instituição para E2E e ambientes sem DNS wildcard. */
const FORCED_TENANT_HEADER = 'x-ef-tenant';

/**
 * Cabeçalhos da requisição SEM os nossos: o prefixo interno é escrito pelo Proxy e nunca
 * pelo cliente. Sem esta limpeza, a resposta que não injeta nada repassava adiante o que
 * veio de fora (FASE 169 · ADR-589).
 */
export function stripInternalHeaders(source: Headers): Headers {
  const headers = new Headers(source);
  for (const name of [...headers.keys()]) {
    if (name.startsWith('x-ef-')) headers.delete(name);
  }
  return headers;
}

/** O override é ferramenta de bancada: em produção de verdade ele não existe. */
export function allowsForcedTenant(env: BootEnv): boolean {
  if (env.NODE_ENV !== 'production') return true;
  return env.ALLOW_INSECURE_LOCAL === 'true' && isLocalDeployment(env);
}

/** Rota da página amigável de instituição bloqueada (fora de `/t/`). */
const BLOCKED_PATH = '/instituicao-bloqueada';

/**
 * Instituição existe, mas o tráfego não é permitido.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ISTO NÃO É UM 404
 * ─────────────────────────────────────────────────────────────────────────────
 *  Um 404 diz "não existe", e o dono da instituição suspensa passaria a achar que
 *  o sistema perdeu os dados dele. O que aconteceu é diferente: a instituição
 *  existe e está bloqueada, com um motivo que ele precisa ler. A resposta é 403
 *  com a explicação — e o corte vale para TUDO que estiver sob esse host/slug, não
 *  apenas para o painel.
 *
 *  A decisão é tomada aqui, no caminho de toda requisição, e não em um cache: uma
 *  suspensão passa a valer na requisição seguinte, sem esperar expirar nada.
 */
function blockedResponse(
  request: NextRequest,
  headers: Headers,
  slug: string,
  status: string,
): NextResponse {
  const url = new URL(BLOCKED_PATH, request.url);
  url.searchParams.set('slug', slug);
  url.searchParams.set('estado', status);

  return NextResponse.rewrite(url, { status: 403, request: { headers } });
}

function notFoundResponse(request: NextRequest, headers: Headers): NextResponse {
  return NextResponse.rewrite(new URL('/404-tenant', request.url), {
    status: 404,
    request: { headers },
  });
}

/**
 * Segmentos que pertencem à INSTITUIÇÃO e por isso, quando o host não identifica
 * um tenant, não fazem sentido e devem responder 404 em vez de cair na landing
 * da plataforma.
 */
const TENANT_ONLY_SEGMENTS = new Set(['dashboard', 'admin']);

/** Segmentos reservados da plataforma que nunca viram rota de tenant. */
const PLATFORM_SEGMENTS = new Set([
  'api',
  '_next',
  'login',
  'signup',
  'onboarding',
  'selecionar-instituicao',
  'eventos',
  'para-instituicoes',
  'organizacoes',
  'favicon.ico',
  'robots.txt',
  'sitemap.xml',
]);

function firstSegment(pathname: string): string {
  const withoutLeading = pathname.startsWith('/') ? pathname.slice(1) : pathname;
  const index = withoutLeading.indexOf('/');
  return index === -1 ? withoutLeading : withoutLeading.slice(0, index);
}

/**
 * Corpo do proxy, sem instrumentação, para que o wrapper possa medir a duração
 * e o status de TODAS as saídas (next, rewrite 403 e rewrite 404) sem repetir
 * contabilidade em cada `return`.
 */
async function handle(request: NextRequest, cleanHeaders: Headers): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;

  const rootDomain = process.env.ROOT_DOMAIN ?? 'lvh.me';
  const host = request.headers.get('host');

  // Header de override para E2E e ambientes sem DNS wildcard.
  // Só é aceito quando o host é o domínio raiz (ver `resolveTenant`).
  const forcedTenant = allowsForcedTenant(process.env)
    ? request.headers.get(FORCED_TENANT_HEADER)
    : null;

  const resolution = resolveTenant({
    host,
    pathname,
    rootDomain,
    forcedTenantHeader: forcedTenant,
    allowPathStrategy: true,
  });

  // ── Path strategy: `/t/<slug>/...` já é a URL canônica.
  //    Resolvemos o tenant para injetar os headers e para exibir 404 em slug
  //    inexistente antes de renderizar a página.
  if (resolution.kind === 'resolved' && resolution.source === 'path') {
    const lookup = await lookupTenant(resolution);

    if (lookup.kind === 'not-operational') {
      return blockedResponse(request, cleanHeaders, lookup.tenant.slug, lookup.reason);
    }

    if (lookup.kind !== 'ok') {
      return notFoundResponse(request, cleanHeaders);
    }

    const headers = new Headers(cleanHeaders);
    headers.set(TENANT_HEADERS.id, lookup.tenant.id);
    headers.set(TENANT_HEADERS.slug, lookup.tenant.slug);
    headers.set(TENANT_HEADERS.source, 'path');
    headers.set(TENANT_HEADERS.path, `${pathname}${search}`);

    return NextResponse.next({ request: { headers } });
  }

  // ── Nenhum tenant no host ──────────────────────────────────────────────────
  if (resolution.kind !== 'resolved') {
    const segment = firstSegment(pathname);

    // Rota de instituição sem instituição no host: não existe.
    if (TENANT_ONLY_SEGMENTS.has(segment)) {
      return notFoundResponse(request, cleanHeaders);
    }

    return NextResponse.next({ request: { headers: cleanHeaders } });
  }

  // ── Tenant vindo do host (subdomínio ou domínio customizado) ───────────────
  const lookup = await lookupTenant(resolution);

  if (lookup.kind === 'not-operational') {
    return blockedResponse(request, cleanHeaders, lookup.tenant.slug, lookup.reason);
  }

  if (lookup.kind !== 'ok') {
    return notFoundResponse(request, cleanHeaders);
  }

  const { tenant } = lookup;

  // Rotas de plataforma continuam acessíveis mesmo em host de tenant
  // (ex.: o endpoint de auth precisa responder no domínio do tenant para que o
  // cookie de sessão seja do mesmo site).
  const segment = firstSegment(pathname);
  if (PLATFORM_SEGMENTS.has(segment)) {
    const headers = new Headers(cleanHeaders);
    headers.set(TENANT_HEADERS.id, tenant.id);
    headers.set(TENANT_HEADERS.slug, tenant.slug);
    headers.set(TENANT_HEADERS.source, resolution.source);
    return NextResponse.next({ request: { headers } });
  }

  // Reescreve para a rota canônica por path, mantendo a URL visível no browser.
  const target = `${tenantPath(tenant.slug, pathname)}${search}`;
  const headers = new Headers(cleanHeaders);
  headers.set(TENANT_HEADERS.id, tenant.id);
  headers.set(TENANT_HEADERS.slug, tenant.slug);
  headers.set(TENANT_HEADERS.source, resolution.source);
  headers.set(TENANT_HEADERS.path, target);

  return NextResponse.rewrite(new URL(target, request.url), {
    request: { headers },
  });
}

/** Uma política nova por resposta: nonce repetido deixa de ser segredo. */
function contentSecurityPolicy(): { header: string; value: string } {
  return {
    header:
      process.env.CSP_REPORT_ONLY === 'true'
        ? 'content-security-policy-report-only'
        : 'content-security-policy',
    value: buildContentSecurityPolicy({
      nonce: crypto.randomUUID().replaceAll('-', ''),
      isDevelopment: process.env.NODE_ENV !== 'production',
      storageOrigin: originOf(process.env.S3_PUBLIC_ENDPOINT ?? process.env.S3_ENDPOINT),
      rootDomain: process.env.ROOT_DOMAIN ?? null,
      reportUri: reportTargetOf(process.env.CSP_REPORT_URI),
    }),
  };
}

/**
 * Ponto de entrada do Proxy: mede e conta, depois delega.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE A INSTRUMENTAÇÃO FICA AQUI
 * ─────────────────────────────────────────────────────────────────────────────
 *  O Proxy vê 100% da navegação (o matcher exclui `/api` e assets), então é o
 *  único lugar onde uma contagem de requisições é realmente completa. O rótulo
 *  de status captura o que importa operacionalmente: 403 de instituição suspensa
 *  e 404 de tenant inexistente deixam de ser invisíveis.
 *
 *  O registro de métricas vive no `globalThis` do processo (`metrics.ts`), e o
 *  Proxy é empacotado em um bundle separado das páginas e das rotas de API — o
 *  `globalThis` é o mesmo processo, portanto as séries se somam no `/api/metrics`.
 *  Nenhuma decisão de acesso depende disto: instrumentação falhar não muda a
 *  resposta (por isso o `try/catch`).
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const started = performance.now();
  const route = routeLabel(request.nextUrl.pathname);

  let response: NextResponse;

  try {
    const headers = stripInternalHeaders(request.headers);
    const policy = contentSecurityPolicy();

    // O Next lê o nonce da política na REQUISIÇÃO e o põe nos próprios scripts. As duas
    // versões do cabeçalho saem antes: a do cliente não pode escolher o nonce.
    headers.delete('content-security-policy');
    headers.delete('content-security-policy-report-only');
    headers.set(policy.header, policy.value);

    response = await handle(request, headers);
    response.headers.set(policy.header, policy.value);
    if (process.env.APP_URL?.startsWith('https://')) {
      response.headers.set('Strict-Transport-Security', HSTS_VALUE);
    }
  } catch (error) {
    // Erro inesperado no proxy não pode virar página em branco sem diagnóstico.
    incCounter('http_requests_total', {
      route,
      method: request.method,
      status: '500',
    });
    // O `onRequestError` do Next não recebe o que falha aqui.
    reportException(error, { origin: 'web', route });
    throw error;
  }

  incCounter('http_requests_total', {
    route,
    method: request.method,
    status: String(response.status),
  });
  observeDuration('http_request_duration_ms', performance.now() - started, { route });

  return response;
}

export const config = {
  /**
   * Roda em tudo, EXCETO:
   *  - `/api/*`         os route handlers resolvem o tenant por conta própria
   *  - `/_next/*`       assets do framework
   *  - arquivos estáticos, por EXTENSÃO CONHECIDA: "qualquer caminho com ponto" deixava
   *    uma página sair sem a política de conteúdo só por ter um ponto no endereço
   *
   * Manter o Proxy fora de `/api` evita custo desnecessário: uma Server Action
   * ou Route Handler já recebe os headers que o Proxy injetou na navegação.
   */
  matcher: [
    '/((?!api/|_next/static|_next/image|.*\\.(?:ico|png|jpe?g|gif|svg|webp|avif|woff2?|css|js|map|txt|xml|webmanifest)$).*)',
  ],
};

export { PATH_TENANT_PREFIX };
