import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function countLines(relPath: string): number {
  return readFileSync(join(ROOT, relPath), 'utf8').split(/\r?\n/).length;
}

describe('FASE 157 — Catraca SRP do MediaKitEditor e higiene global (ADR-563)', () => {
  it('mantém o orquestrador media-kit-editor.tsx enxuto (<= 450 linhas, antes 1419)', () => {
    const lines = countLines('src/components/sponsors/media-kit-editor.tsx');
    expect(lines, `media-kit-editor.tsx cresceu para ${lines} linhas`).toBeLessThanOrEqual(450);
  });

  it('mantém todos os 8 subcomponentes do Mídia Kit dentro do teto de 300 linhas', () => {
    const submodules = [
      'src/components/sponsors/media-kit/media-kit-top-bar.tsx',
      'src/components/sponsors/media-kit/media-kit-sticky-bar.tsx',
      'src/components/sponsors/media-kit/media-kit-tab-profile.tsx',
      'src/components/sponsors/media-kit/media-kit-tab-metrics.tsx',
      'src/components/sponsors/media-kit/media-kit-tab-demographics.tsx',
      'src/components/sponsors/media-kit/media-kit-tab-portfolio.tsx',
      'src/components/sponsors/media-kit/media-kit-tab-commercial.tsx',
      'src/components/sponsors/media-kit/media-kit-tab-contact.tsx',
    ];

    for (const relPath of submodules) {
      const lines = countLines(relPath);
      expect(lines, `${relPath} passou de 300 linhas (${lines})`).toBeLessThanOrEqual(300);
    }
  });

  it('preserva os data-testid críticos nos subcomponentes extraídos', () => {
    const topBar = readFileSync(
      join(ROOT, 'src/components/sponsors/media-kit/media-kit-top-bar.tsx'),
      'utf8',
    );
    const stickyBar = readFileSync(
      join(ROOT, 'src/components/sponsors/media-kit/media-kit-sticky-bar.tsx'),
      'utf8',
    );
    const profileTab = readFileSync(
      join(ROOT, 'src/components/sponsors/media-kit/media-kit-tab-profile.tsx'),
      'utf8',
    );

    expect(topBar).toContain('mediakit-saved-status');
    expect(topBar).toContain('mediakit-dirty-badge');
    expect(topBar).toContain('mediakit-export-pdf-a4');
    expect(stickyBar).toContain('mediakit-publish-toggle');
    expect(stickyBar).toContain('mediakit-save');
    expect(stickyBar).toContain('mediakit-discard');
    expect(profileTab).toContain('mediakit-bio');
    expect(profileTab).toContain('mediakit-improve-bio');
  });
});
