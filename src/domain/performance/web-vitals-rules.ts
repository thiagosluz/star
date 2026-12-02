/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Budgets de Core Web Vitals para regressão E2E (FASE 162 · ADR-571)
 *
 *  Limites oficiais de referência ("Bom" segundo Google Web Vitals):
 *    • LCP <= 2.500 ms
 *    • CLS <= 0,10
 *    • TTFB <= 1.500 ms (orçamento pragmático para SSR dinâmico com Postgres local/CI)
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export interface WebVitalsSample {
  route: string;
  lcpMs: number | null;
  cls: number;
  ttfbMs: number;
}

export interface WebVitalsBudget {
  maxLcpMs: number;
  maxCls: number;
  maxTtfbMs: number;
}

export const DEFAULT_WEB_VITALS_BUDGET: WebVitalsBudget = {
  maxLcpMs: 2_500,
  maxCls: 0.1,
  maxTtfbMs: 1_500,
};

export interface WebVitalsEvaluation {
  ok: boolean;
  violations: string[];
}

export function evaluateWebVitalsBudget(
  sample: WebVitalsSample,
  budget: WebVitalsBudget = DEFAULT_WEB_VITALS_BUDGET,
): WebVitalsEvaluation {
  const violations: string[] = [];

  if (sample.lcpMs !== null && sample.lcpMs > budget.maxLcpMs) {
    violations.push(
      `${sample.route}: LCP ${Math.round(sample.lcpMs)}ms excedeu teto de ${budget.maxLcpMs}ms`,
    );
  }

  if (sample.cls > budget.maxCls) {
    violations.push(
      `${sample.route}: CLS ${sample.cls.toFixed(4)} excedeu teto de ${budget.maxCls}`,
    );
  }

  if (sample.ttfbMs > budget.maxTtfbMs) {
    violations.push(
      `${sample.route}: TTFB ${Math.round(sample.ttfbMs)}ms excedeu teto de ${budget.maxTtfbMs}ms`,
    );
  }

  return {
    ok: violations.length === 0,
    violations,
  };
}
