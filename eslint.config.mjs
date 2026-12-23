import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  ESLint 9 — configuração "flat"
 *
 *  O `eslint-config-next` 16 já publica **flat config** (`Linter.Config[]`),
 *  então importamos diretamente. Não usamos `FlatCompat`: ele falha com
 *  "Converting circular structure to JSON" ao traduzir este preset, por causa
 *  das referências circulares entre os plugins do React.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
/**
 * ─── ONDE A POSIÇÃO É A IDENTIDADE (FASE 202 · ADR-736) ──────────────────────
 *  Chave por índice só é defeito quando a linha guarda alguma coisa (texto digitado, foco).
 *  Nestes arquivos ela não guarda: ou a lista é desenho fixo (esqueleto, texto da ajuda,
 *  prévia), ou o valor de cada campo vem do estado de quem é dono da lista. Arquivo novo
 *  não entra aqui sem um desses dois motivos; lista editável usa `useKeyedRows`.
 */
const POSITION_IS_IDENTITY = [
  'src/app/t/\\[tenantSlug\\]/\\(app\\)/participantes/\\[userId\\]/page.tsx',
  'src/components/admin/certificate-template/elements-fieldset.tsx',
  'src/components/admin/certificate-template/template-stage.tsx',
  'src/components/admin/sponsor-tier-form-fields.tsx',
  'src/components/help/help-blocks.tsx',
  'src/components/participants/participant-skeleton.tsx',
  'src/components/proposals/call-result-card.tsx',
  'src/components/proposals/call-result-public-view.tsx',
  'src/components/sponsors/media-kit-preview.tsx',
  'src/components/sponsors/media-kit/media-kit-tab-commercial.tsx',
  'src/components/sponsors/media-kit/media-kit-tab-demographics.tsx',
  'src/components/sponsors/media-kit/media-kit-tab-metrics.tsx',
  'src/components/sponsors/media-kit/media-kit-tab-portfolio.tsx',
  'src/components/ui/page-header.tsx',
  'src/components/ui/page-skeleton.tsx',
];

const config = [
  {
    // Não lintamos artefatos gerados nem dependências.
    ignores: [
      '.next/**',
      'node_modules/**',
      'src/generated/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      // O bundle do worker (`npm run build:worker`, FASE 174) é código gerado.
      'dist/**',
    ],
  },

  ...nextCoreWebVitals,
  ...nextTypescript,

  {
    rules: {
      // Permite parâmetros/variáveis intencionalmente não usados (prefixo `_`),
      // comum em assinaturas de teste e em stubs de fila.
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },

  {
    // FASE 202: promessa solta é erro que ninguém vê; chave por índice troca linha de lugar.
    files: ['src/**/*.ts', 'src/**/*.tsx'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: false }],
      'react/no-array-index-key': 'error',
    },
  },

  { files: POSITION_IS_IDENTITY, rules: { 'react/no-array-index-key': 'off' } },

  {
    // FASE 175 — "domínio puro" (AGENTS §3): `src/domain/**` não importa ORM, framework,
    // React nem a camada de aplicação. Antes, cada fase provava isso lendo o texto de
    // UM arquivo num teste; aqui a regra vale para todos, no lint, e aponta a linha.
    // Import só de TIPO passa: não carrega código, e o domínio pode citar o formato de
    // um valor que a aplicação define (ex.: `ThemeMode`).
    files: ['src/domain/**/*.ts', 'src/domain/**/*.tsx'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@prisma/*', '@/generated/*', 'next', 'next/*', 'react', 'react/*', 'react-dom', 'react-dom/*'],
              message: 'Domínio puro: regra de negócio não importa ORM, framework nem React (AGENTS §3).',
              allowTypeImports: true,
            },
            {
              group: ['@/lib/*', '@/app/*', '@/components/*', '@/hooks/*', '@/workers/*'],
              message: 'Domínio puro: o domínio não depende da aplicação — a aplicação depende dele (AGENTS §3).',
              allowTypeImports: true,
            },
          ],
        },
      ],
    },
  },
];

export default config;
