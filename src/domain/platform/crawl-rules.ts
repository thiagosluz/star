/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O QUE O BUSCADOR PODE LER (FASE 202 · ADR-730)
 *
 *  A lista anterior bloqueava `/entrar` e `/cadastro`, que nunca existiram, e esquecia
 *  telas do painel. Ela é digitada, e por isso um teste a confere contra as pastas de
 *  rota: bloqueio de rota inexistente reprova, e tela nova do painel sem decisão também.
 *
 *  `robots.txt` pede para não VISITAR; quem decide se aparece na busca é o `noindex` da
 *  página. As telas por código (`/convite`, `/presenca`) entram aqui porque o endereço em
 *  si já é a credencial.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export const ROBOTS_DISALLOWED_ROOT = [
  '/superadmin',
  '/conta',
  '/login',
  '/signup',
  '/esqueci-senha',
  '/redefinir-senha',
  '/selecionar-instituicao',
  '/verificacao',
  '/instituicao-bloqueada',
  '/404-tenant',
] as const;

/** Segmentos logo abaixo de `/t/<instituição>/`. */
export const ROBOTS_DISALLOWED_TENANT = [
  'administracao',
  'ajuda',
  'cartas',
  'certificados',
  'comite',
  'conquistas',
  'credenciamento',
  'dashboard',
  'exemplo',
  'explorar',
  'meu-cracha',
  'meu-perfil-publico',
  'meus-compartilhamentos',
  'minha-agenda',
  'minhas-inscricoes',
  'minhas-mensagens',
  'palestrante',
  'panorama',
  'participantes',
  'patrocinador',
  'revisoes',
  'submissoes',
  // Públicas, mas abertas só por quem recebeu o código.
  'convite',
  'descadastro',
  'patrocinio',
  'presenca',
] as const;

/** `/api/oai` e o OAI de cada evento ficam livres: são a porta dos repositórios acadêmicos. */
export const ROBOTS_DISALLOWED_API = ['/api/auth', '/api/mobile', '/api/metrics'] as const;

export function robotsDisallowList(): string[] {
  return [
    ...ROBOTS_DISALLOWED_ROOT,
    ...ROBOTS_DISALLOWED_API,
    // Regra de robots casa por PREFIXO: `/t/*/palestrante` sozinho esconderia a página pública
    // `/t/x/eventos/y/palestrantes/<id>`. O `$` e a barra fecham o segmento.
    ...ROBOTS_DISALLOWED_TENANT.flatMap((segment) => [`/t/*/${segment}$`, `/t/*/${segment}/`]),
  ];
}

/** As páginas públicas fixas. `/organizacoes` fica fora: ela redireciona para `/eventos`. */
export const SITEMAP_STATIC_PAGES = [
  { path: '', changeFrequency: 'weekly', priority: 1.0 },
  { path: '/eventos', changeFrequency: 'daily', priority: 0.9 },
  { path: '/para-instituicoes', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/ajuda', changeFrequency: 'monthly', priority: 0.4 },
  { path: '/privacidade', changeFrequency: 'monthly', priority: 0.3 },
  { path: '/termos', changeFrequency: 'monthly', priority: 0.3 },
  { path: '/acessibilidade', changeFrequency: 'monthly', priority: 0.3 },
] as const;

/** O protocolo recusa arquivo com mais de 50 mil endereços — ele seria ignorado INTEIRO. */
export const SITEMAP_MAX_URLS = 50_000;
