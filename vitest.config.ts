import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Configuração do Vitest
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  SOBRE OS CAMINHOS DE IMPORT (`@/` vs relativo)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Os testes importam a aplicação por caminho RELATIVO (`../../src/...`).
 *
 *  Motivo: o Vitest resolve os módulos dos arquivos de TESTE por conta própria
 *  (module runner), e nem `resolve.alias` nem o `resolve.tsconfigPaths` do
 *  Vite 8 chegam até esse resolvedor — o resultado era
 *  `Cannot find package '@/domain/...'`.
 *
 *  Já os módulos de `src/` SÃO processados pelo Vite (forçados via
 *  `server.deps.inline` abaixo), então dentro deles o alias `@/` funciona
 *  normalmente. Sem o `inline`, o Vitest externaliza esses arquivos para o
 *  loader nativo do Node, que não conhece o alias — e o erro reaparece.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default defineConfig(({ mode }) => ({
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },

  test: {
    environment: 'node',
    globals: true,
    exclude: ['node_modules', '.next', 'tests/e2e/**'],

    // Carrega o .env para os testes de integração que falam com o banco real.
    //
    // FASE 182 (ADR-638): e roda no fuso de PRODUÇÃO. O contêiner web tem `TZ: UTC`; a
    // máquina de desenvolvimento, UTC−3. Com a suíte no fuso da máquina, todo código
    // que lia hora de parede no relógio do processo (`new Date("2026-12-18T09:00")`,
    // `setHours`, `getHours`) passava aqui e gravava o evento 3 h antes lá. Fixar UTC
    // faz o teste enxergar o que o usuário enxerga.
    env: { ...loadEnv(mode, process.cwd(), ''), TZ: 'UTC' },

    server: {
      deps: {
        // Processa TODO o código-fonte da aplicação pelo Vite, em vez de
        // delegar ao Node. É o que faz o alias `@/` funcionar dentro de `src/`.
        inline: [/src\//],
      },
    },

    testTimeout: 30_000,
    hookTimeout: 30_000,

    // FASE 130: unitários puros rodam em paralelo entre arquivos (`test:unit`);
    // integração permanece sequencial (`fileParallelism: false`) porque compartilha
    // o mesmo banco real. `npm test` (`vitest run`) continua rodando ambos.
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts'],
          fileParallelism: true,
        },
      },
      {
        // FASE 175: componentes RENDERIZADOS e usados como a pessoa usa (Testing
        // Library + jsdom). É aqui que mora o teste de comportamento de tela — e não
        // na leitura do texto do `.tsx`, que reprova em refatoração inofensiva e
        // aprova componente quebrado.
        extends: true,
        test: {
          name: 'componentes',
          include: ['tests/componentes/**/*.test.tsx'],
          environment: 'jsdom',
          setupFiles: ['tests/componentes/setup.ts'],
          fileParallelism: true,
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          globalSetup: ['tests/global-setup.ts'],
          fileParallelism: false,
        },
      },
    ],

    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: ['src/domain/**/*.ts', 'src/lib/**/*.ts'],
      exclude: ['src/generated/**'],
    },
  },
}))
