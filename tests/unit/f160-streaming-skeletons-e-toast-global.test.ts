/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FASE 160 — Streaming Skeletons (`loading.tsx`) + Toast Global Acessível
 *
 *  Valida:
 *   1. Regras puras da fila de toasts (duração por tom, dedupe, limite FIFO, título vazio).
 *   2. Store imperativo (`toast.success/error/warning/info`, `dismissToast`, `clearToasts`).
 *   3. Presença dos 5 arquivos `loading.tsx` nos segmentos principais do App Router.
 *   4. `PageSkeleton` é Server Component puro (sem `'use client'`) e `<Toaster />` está no RootLayout.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, beforeEach } from 'vitest';

import {
  MAX_VISIBLE_TOASTS,
  TOAST_DEDUPE_WINDOW_MS,
  defaultToastDurationMs,
  enqueueToast,
  normalizeToastDurationMs,
  removeToast,
  type ToastItem,
} from '@/domain/ui/toast-rules';
import { clearToasts, dismissToast, toast } from '@/components/ui/toast';

const ROOT = process.cwd();

describe('FASE 160 — Domínio de Toast Global (toast-rules)', () => {
  it('define durações padrão crescentes conforme a severidade do tom e aplica clamp seguro', () => {
    expect(defaultToastDurationMs('info')).toBe(4_000);
    expect(defaultToastDurationMs('success')).toBe(4_000);
    expect(defaultToastDurationMs('warning')).toBe(5_500);
    expect(defaultToastDurationMs('danger')).toBe(6_500);

    expect(normalizeToastDurationMs(200, 'info')).toBe(1_500);
    expect(normalizeToastDurationMs(99_999, 'danger')).toBe(15_000);
    expect(normalizeToastDurationMs(Number.NaN, 'warning')).toBe(5_500);
  });

  it('ignora título vazio e deduplica toasts idênticos dentro da janela anti-rajada', () => {
    let seq = 0;
    const genId = () => `t-${++seq}`;
    const t0 = 1_000;

    const empty = enqueueToast([], { title: '   ', tone: 'success' }, t0, genId);
    expect(empty.added).toBeNull();
    expect(empty.queue).toHaveLength(0);

    const first = enqueueToast([], { title: 'Link copiado.', tone: 'success' }, t0, genId);
    expect(first.added?.id).toBe('t-1');
    expect(first.queue).toHaveLength(1);

    // Dentro da janela de dedupe: não duplica
    const dup = enqueueToast(
      first.queue,
      { title: 'Link copiado.', tone: 'success' },
      t0 + TOAST_DEDUPE_WINDOW_MS - 100,
      genId,
    );
    expect(dup.added).toBeNull();
    expect(dup.queue).toHaveLength(1);

    // Depois da janela de dedupe: aceita novamente
    const after = enqueueToast(
      first.queue,
      { title: 'Link copiado.', tone: 'success' },
      t0 + TOAST_DEDUPE_WINDOW_MS + 1,
      genId,
    );
    expect(after.added?.id).toBe('t-2');
    expect(after.queue).toHaveLength(2);
  });

  it('respeita o limite máximo de toasts simultâneos descartando o mais antigo (FIFO)', () => {
    let queue: ToastItem[] = [];
    let seq = 0;
    const genId = () => `t-${++seq}`;

    for (let i = 1; i <= MAX_VISIBLE_TOASTS + 2; i += 1) {
      const res = enqueueToast(queue, { title: `Aviso ${i}`, tone: 'info' }, i * 100, genId);
      queue = res.queue;
    }

    expect(queue).toHaveLength(MAX_VISIBLE_TOASTS);
    expect(queue.map((item) => item.title)).toEqual(['Aviso 3', 'Aviso 4', 'Aviso 5', 'Aviso 6']);

    const afterRemove = removeToast(queue, queue[0]!.id);
    expect(afterRemove).toHaveLength(MAX_VISIBLE_TOASTS - 1);
  });
});

describe('FASE 160 — Store imperativo de Toast', () => {
  beforeEach(() => {
    clearToasts();
  });

  it('cria, deduplica e dispensa toasts sem lançar fora do DOM', () => {
    const id1 = toast.success('Salvo com sucesso.');
    expect(id1).toBeTruthy();

    const dup = toast.success('Salvo com sucesso.');
    expect(dup).toBeNull();

    const id2 = toast.error('Falha de rede.');
    expect(id2).toBeTruthy();

    dismissToast(id1!);
    dismissToast(id2!);
    clearToasts();
  });
});

describe('FASE 160 — Catracas estruturais de Streaming Skeletons e RootLayout', () => {
  it('mantém os 3 loading.tsx ativos apenas em rotas-folha (preservando ADR-410 em layouts pais)', () => {
    const expectedLeafLoadingFiles = [
      'src/app/(public)/eventos/loading.tsx',
      'src/app/t/[tenantSlug]/(app)/dashboard/loading.tsx',
      'src/app/t/[tenantSlug]/(app)/panorama/loading.tsx',
    ];

    for (const rel of expectedLeafLoadingFiles) {
      const full = path.join(ROOT, rel);
      expect(fs.existsSync(full), `Falta ${rel}`).toBe(true);
      const src = fs.readFileSync(full, 'utf8');
      expect(src).toContain('PageSkeleton');
    }

    // Armadilha 107 / ADR-410: layouts pais não devem ter loading.tsx para não
    // mascarar HTTP 404 das rotas filhas como HTTP 200 em streaming.
    // As duas últimas prometem funcionar SEM JavaScript (F65/F70): com `loading.tsx` o
    // conteúdo chega escondido, à espera do script que o revela — e nunca aparece (F168).
    const forbiddenParentLoadingFiles = [
      'src/app/t/[tenantSlug]/(app)/minhas-inscricoes/loading.tsx',
      'src/app/t/[tenantSlug]/(app)/minha-agenda/loading.tsx',
      'src/app/t/[tenantSlug]/(app)/loading.tsx',
      'src/app/t/[tenantSlug]/(public)/loading.tsx',
      'src/app/t/[tenantSlug]/(app)/administracao/eventos/[eventId]/loading.tsx',
      'src/app/superadmin/loading.tsx',
    ];

    for (const rel of forbiddenParentLoadingFiles) {
      expect(fs.existsSync(path.join(ROOT, rel)), `Não deve existir ${rel} (ADR-410)`).toBe(false);
    }
  });

  it('mantém PageSkeleton como Server Component puro e Toaster montado no RootLayout', () => {
    const skeletonSrc = fs.readFileSync(path.join(ROOT, 'src/components/ui/page-skeleton.tsx'), 'utf8');
    expect(skeletonSrc.slice(0, 120)).not.toMatch(/^['"]use client['"]/m);
    expect(skeletonSrc).toContain('aria-busy="true"');

    const layoutSrc = fs.readFileSync(path.join(ROOT, 'src/app/layout.tsx'), 'utf8');
    expect(layoutSrc).toContain('<Toaster />');

    const copyBtnSrc = fs.readFileSync(path.join(ROOT, 'src/components/ui/copy-button.tsx'), 'utf8');
    expect(copyBtnSrc).toContain('toast.success');
  });
});
