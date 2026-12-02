import { expect, test } from '@playwright/test';

import {
  DEFAULT_WEB_VITALS_BUDGET,
  evaluateWebVitalsBudget,
} from '../../src/domain/performance/web-vitals-rules';

/**
 * FASE 162 — Regressão automatizada de Core Web Vitals (LCP, CLS e TTFB) nas
 * rotas públicas críticas (`/`, `/para-instituicoes` e `/eventos`).
 */
const PUBLIC_ROUTES = ['/', '/para-instituicoes', '/eventos'] as const;

test('FASE 162: rotas públicas críticas respeitam budgets de LCP, CLS e TTFB', async ({ page }) => {
  test.setTimeout(90_000);

  // Registra observadores de LCP e CLS antes da primeira navegação
  await page.addInitScript(() => {
    const win = window as unknown as {
      __kovenoVitals?: { lcpMs: number | null; cls: number };
    };
    win.__kovenoVitals = { lcpMs: null, cls: 0 };

    try {
      new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last && win.__kovenoVitals) {
          win.__kovenoVitals.lcpMs = last.startTime;
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {
      // Navegador sem suporte ao observer
    }

    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Array<
          PerformanceEntry & { hadRecentInput?: boolean; value?: number }
        >) {
          if (!entry.hadRecentInput && typeof entry.value === 'number' && win.__kovenoVitals) {
            win.__kovenoVitals.cls += entry.value;
          }
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {
      // Navegador sem suporte ao observer
    }
  });

  // Warmup inicial para evitar cold start do primeiro hit no container
  await page.goto('/', { waitUntil: 'networkidle' });

  for (const route of PUBLIC_ROUTES) {
    const response = await page.goto(route, { waitUntil: 'networkidle' });
    expect(response?.status(), `${route} deve responder 200`).toBe(200);

    // Pequena janela para estabilizar layout shifts pós-hidratação
    await page.waitForTimeout(300);

    const sample = await page.evaluate((currentRoute) => {
      const win = window as unknown as {
        __kovenoVitals?: { lcpMs: number | null; cls: number };
      };
      const nav = performance.getEntriesByType('navigation')[0] as
        | PerformanceNavigationTiming
        | undefined;
      const ttfbMs = nav ? Math.max(0, nav.responseStart - nav.requestStart) : 0;

      return {
        route: currentRoute,
        lcpMs: win.__kovenoVitals?.lcpMs ?? null,
        cls: win.__kovenoVitals?.cls ?? 0,
        ttfbMs,
      };
    }, route);

    const evaluation = evaluateWebVitalsBudget(sample, DEFAULT_WEB_VITALS_BUDGET);
    expect(evaluation.ok, evaluation.violations.join('; ')).toBe(true);
  }
});
