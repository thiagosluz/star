/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POLÍTICA DE CONTEÚDO (CSP) — FASE 169 · ADR-593
 *
 *  Script só roda com o nonce DESTA resposta (`strict-dynamic` deixa o que ele carrega
 *  rodar também). É o que impede um HTML injetado de virar código.
 *
 *  Limite assumido: `style-src 'unsafe-inline'`. As telas usam atributo `style` para cor
 *  e medida que são DADO (tema do evento, desenho do certificado), e atributo não aceita
 *  nonce. Estilo injetado desfigura; não executa.
 *
 *  `img-src https:` é amplo porque a instituição aponta logo e foto para fora.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export interface CspInput {
  nonce: string;
  isDevelopment: boolean;
  /** Origem pública do storage: o navegador envia e lê arquivos direto dela. */
  storageOrigin: string | null;
  /** Domínio raiz: um formulário pode terminar no subdomínio da instituição. */
  rootDomain: string | null;
  reportUri: string | null;
}

/** Só a ORIGEM: um valor torto (espaço, `;`) não pode injetar diretiva. */
export function originOf(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

/** URL inteira, com caminho, mas sem o que separaria diretivas. */
export function reportTargetOf(value: string | undefined): string | null {
  const target = value?.trim() ?? '';
  return originOf(target) && /^[^\s;,]+$/.test(target) ? target : null;
}

function safeDomain(value: string | null): string | null {
  return value && /^[a-z0-9.-]+$/i.test(value) ? value : null;
}

export function buildContentSecurityPolicy(input: CspInput): string {
  const storage = input.storageOrigin ? [input.storageOrigin] : [];
  const root = safeDomain(input.rootDomain);
  const formTargets = root ? [`https://${root}`, `https://*.${root}`] : [];

  const directives: [string, string[]][] = [
    ['default-src', ["'self'"]],
    [
      'script-src',
      [
        "'self'",
        `'nonce-${input.nonce}'`,
        "'strict-dynamic'",
        // O modo de desenvolvimento do React reconstrói pilhas com `eval`.
        ...(input.isDevelopment ? ["'unsafe-eval'"] : []),
      ],
    ],
    ['style-src', ["'self'", "'unsafe-inline'"]],
    ['img-src', ["'self'", 'data:', 'blob:', 'https:', ...storage]],
    ['font-src', ["'self'", 'data:']],
    ['connect-src', ["'self'", ...storage, ...(input.isDevelopment ? ['ws:'] : [])]],
    ['media-src', ["'self'", 'blob:', 'https:', ...storage]],
    ['worker-src', ["'self'", 'blob:']],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'", ...formTargets]],
    ['frame-ancestors', ["'self'"]],
  ];

  if (input.reportUri) directives.push(['report-uri', [input.reportUri]]);

  return directives.map(([name, values]) => `${name} ${values.join(' ')}`).join('; ');
}

/** Sem `includeSubDomains`: o domínio próprio da instituição tem serviços que não são nossos. */
export const HSTS_VALUE = 'max-age=31536000';
