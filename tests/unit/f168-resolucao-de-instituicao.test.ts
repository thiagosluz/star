/**
 * FASE 168 · ADR-584 — catraca: ninguém resolve a instituição pelo slug por conta própria.
 *
 * Era assim que a suspensão vazava: cada porta lia `{ id }` do slug e esquecia o status.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

/** Resolvem por slug de propósito — e cada uma diz por quê. */
const PERMITIDOS: Record<string, string> = {
  'src/lib/tenancy/operational-tenant.ts': 'é o resolvedor',
  'src/lib/tenancy/tenant-resolver.ts': 'contexto da requisição; devolve o status ao Proxy',
  'src/lib/events/event-repository.ts': 'getTenantContext: recusa quem não está ACTIVE',
  'src/lib/auth/guard-mobile-api.ts': 'confere status e responde no envelope móvel',
  'src/lib/cache/public-read-cache.ts': 'só INVALIDA cache — e precisa alcançar a suspensa',
};

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('resolução de instituição por slug', () => {
  const offenders = [...files('src/app'), ...files('src/lib')]
    .map((path) => path.split(sep).join('/'))
    // Governança opera sobre a suspensa (é quem reativa).
    .filter((path) => !path.startsWith('src/lib/platform/'))
    .filter((path) => {
      const source = readFileSync(path, 'utf8');
      return /\btenant\.find(Unique|First)(OrThrow)?\(\{\s*where:\s*\{\s*slug\b/.test(source);
    });

  it('só os arquivos declarados resolvem por slug', () => {
    expect(offenders.filter((path) => !(path in PERMITIDOS))).toEqual([]);
  });

  it('o arquivo que sai da lista precisa sair daqui também', () => {
    const stale = Object.keys(PERMITIDOS).filter(
      (path) => !offenders.includes(path) && path !== 'src/lib/tenancy/tenant-resolver.ts',
    );
    expect(stale).toEqual([]);
  });

  it('getTenantContext e a guarda móvel recusam quem não está ACTIVE', () => {
    for (const path of ['src/lib/events/event-repository.ts', 'src/lib/auth/guard-mobile-api.ts']) {
      expect(readFileSync(path, 'utf8')).toMatch(/tenant\.status !== 'ACTIVE'/);
    }
  });
});
