/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CONTRATO & SEGURANÇA — OpenAPI 3.1.0 e Catraca Spec × Disco (FASE 167)
 *
 *  Garante permanentemente que:
 *    1. Toda rota operacional em `src/app/api/mobile/v1/**` está documentada no
 *       documento OpenAPI 3.1 (`listMobileOpenApiOperationKeys`), e vice-versa.
 *    2. Todas as 13 rotas operacionais usam `force-dynamic`, envelope padronizado e
 *       guarda de autenticação Bearer/tenant.
 *    3. Nenhuma das 12 rotas `/t/[tenantSlug]/**` importa `adminPrisma`.
 *    4. `GET /api/mobile/v1/openapi.json` responde HTTP 200 com o schema completo.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

import { GET as getOpenApiSpec } from '../../src/app/api/mobile/v1/openapi.json/route';
import { MOBILE_API_VERSION } from '@/domain/mobile/mobile-api-rules';
import { MOBILE_SYNC_MAX_BATCH } from '@/domain/mobile/mobile-checkin-rules';
import {
  buildMobileOpenApiSpec,
  listMobileOpenApiOperationKeys,
} from '@/domain/mobile/mobile-openapi-spec';

const MOBILE_API_ROOT = join(process.cwd(), 'src', 'app', 'api', 'mobile', 'v1');

function collectRouteFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      files.push(...collectRouteFiles(fullPath));
    } else if (entry === 'route.ts') {
      files.push(fullPath);
    }
  }
  return files;
}

function toOpenApiPath(routeFile: string): string {
  const rel = relative(MOBILE_API_ROOT, routeFile).split(sep).join('/');
  const withoutRoute = rel === 'route.ts' ? '' : `/${rel.replace(/\/route\.ts$/, '')}`;
  const normalized = withoutRoute.replace(/\[([^\]]+)\]/g, '{$1}');
  return `/api/mobile/v1${normalized}`;
}

function extractExportedMethods(source: string): string[] {
  const methods: string[] = [];
  const pattern = /export\s+(?:async\s+function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/g;
  for (const match of source.matchAll(pattern)) {
    const method = match[1];
    if (method && !methods.includes(method)) methods.push(method);
  }
  return methods;
}

describe('FASE 167 — Especificação OpenAPI 3.1.0 da API Mobile v1', () => {
  it('gera documento OpenAPI 3.1.0 válido com Bearer Auth, schemas e teto de sync', () => {
    const spec = buildMobileOpenApiSpec({ serverUrl: 'https://koveno.test' });

    expect(spec.openapi).toBe('3.1.0');
    expect(spec.servers[0]?.url).toBe('https://koveno.test');
    expect(spec.components.securitySchemes.bearerAuth).toMatchObject({
      type: 'http',
      scheme: 'bearer',
    });

    const syncSchema = spec.components.schemas.MobileSyncBatchRequest as {
      properties?: { scans?: { maxItems?: number } };
    };
    expect(syncSchema.properties?.scans?.maxItems).toBe(MOBILE_SYNC_MAX_BATCH);

    const operations = listMobileOpenApiOperationKeys(spec);
    expect(operations).toHaveLength(27);
    expect(operations).toContain('GET /api/mobile/v1/t/{tenantSlug}/credenciamento/lista-offline');
    expect(operations).toContain('GET /api/mobile/v1/me');
    expect(operations).toContain('GET /api/mobile/v1/t/{tenantSlug}/meu-cracha');
    expect(operations).toContain('POST /api/mobile/v1/t/{tenantSlug}/credenciamento/sync');
    expect(operations).toContain('GET /api/mobile/v1/t/{tenantSlug}/credenciamento/eventos');
    expect(operations).toContain('GET /api/mobile/v1/t/{tenantSlug}/credenciamento/buscar');
    expect(operations).toContain(
      'POST /api/mobile/v1/t/{tenantSlug}/gamificacao/missoes/{taskDefinitionId}/resgatar',
    );
    expect(operations).toContain(
      'POST /api/mobile/v1/t/{tenantSlug}/gamificacao/cartas/{userCardId}/destacar',
    );
    expect(operations).toContain(
      'POST /api/mobile/v1/t/{tenantSlug}/gamificacao/cartas/{userCardId}/trocar',
    );
    expect(operations).toContain(
      'POST /api/mobile/v1/t/{tenantSlug}/gamificacao/cartas/{userCardId}/compartilhar',
    );
  });

  it('GET /api/mobile/v1/openapi.json responde 200 com cabeçalho v1 e 27 operações', async () => {
    const res = await getOpenApiSpec();
    expect(res.status).toBe(200);
    expect(res.headers.get('x-koveno-mobile-api')).toBe(MOBILE_API_VERSION);

    const json = (await res.json()) as ReturnType<typeof buildMobileOpenApiSpec>;
    expect(json.openapi).toBe('3.1.0');
    expect(listMobileOpenApiOperationKeys(json)).toHaveLength(27);
  });
});

describe('FASE 167 — Catraca bidirecional Spec × Disco e invariantes de segurança', () => {
  const allRouteFiles = collectRouteFiles(MOBILE_API_ROOT);
  const operationalRouteFiles = allRouteFiles.filter(
    (file) => !file.split(sep).join('/').endsWith('/openapi.json/route.ts'),
  );

  it('disco e especificação OpenAPI declaram exatamente as mesmas 27 operações HTTP', () => {
    const diskOps: string[] = [];

    for (const file of operationalRouteFiles) {
      const source = readFileSync(file, 'utf8');
      const openApiPath = toOpenApiPath(file);
      for (const method of extractExportedMethods(source)) {
        diskOps.push(`${method} ${openApiPath}`);
      }
    }

    const specOps = listMobileOpenApiOperationKeys(buildMobileOpenApiSpec());
    expect(diskOps.sort()).toEqual(specOps);
  });

  it('todas as rotas operacionais exigem force-dynamic, guarda auth e envelope mobileJsonOk', () => {
    expect(operationalRouteFiles).toHaveLength(25);

    for (const file of operationalRouteFiles) {
      const source = readFileSync(file, 'utf8');
      const normalized = relative(process.cwd(), file).split(sep).join('/');
      // Pública de propósito: a tela que quebra pode ser a de login (porta dos erros do app).
      const isPublic = normalized.endsWith('/api/mobile/v1/erros/route.ts');

      expect(source, `${normalized} deve exportar force-dynamic`).toContain(
        "export const dynamic = 'force-dynamic'",
      );
      expect(
        isPublic ||
          source.includes('guardMobileTenantRoute') ||
          source.includes('authenticateMobileRequest'),
        `${normalized} deve usar guardMobileTenantRoute ou authenticateMobileRequest`,
      ).toBe(true);
      expect(source, `${normalized} deve responder via mobileJsonOk`).toContain('mobileJsonOk');

      if (normalized.includes('/api/mobile/v1/t/[tenantSlug]/')) {
        expect(source, `${normalized} não pode importar adminPrisma`).not.toContain('adminPrisma');
      }
    }
  });
});
