/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CAMADA DE APLICAÇÃO — Sitemap global e OAI-PMH agregado (FASE 111)
 *
 *  Descobre instituições públicas ATIVAS via `systemClient()` (sem depender de
 *  `adminPrisma`) e agrega as leituras de cada instituição dentro de `withTenant`,
 *  preservando a RLS em 100% das consultas aos eventos e anais.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { SITEMAP_MAX_URLS, SITEMAP_STATIC_PAGES } from '@/domain/platform/crawl-rules';
import { PUBLIC_INDEXING_CACHE_TTL_SECONDS } from '@/domain/cache/public-cache-rules';
import { getOrSetVersionedPublicCache } from '@/lib/cache/public-read-cache';
import { systemClient } from '@/lib/db/tenant-client';
import { publicBaseUrl } from '@/lib/public-url';
import { tenantPath } from '@/domain/tenancy/resolution';
import { loadTenantPublishedProceedingsForIndexing } from '@/lib/proceedings/proceedings-service';
import type { OaiRecordDescriptor, OaiSetDescriptor } from '@/domain/proceedings/indexing-rules';

export interface PublicSitemapEntry {
  url: string;
  lastModified?: Date;
  changeFrequency: 'daily' | 'weekly' | 'monthly';
  priority: number;
}

async function listActivePublicTenants() {
  return systemClient().tenant.findMany({
    where: {
      status: 'ACTIVE',
      isPublic: true,
      deletedAt: null,
    },
    select: {
      id: true,
      slug: true,
      name: true,
      updatedAt: true,
    },
    take: 500,
  });
}

/**
 * As duas leituras abaixo percorrem TODAS as instituições, e quem as chama é visitante
 * anônimo. Ficam guardadas por cinco minutos; publicar ou despublicar evento e anais
 * derruba a cópia na hora, porque o que saiu do ar não pode continuar anunciado
 * (FASE 202 · ADR-733).
 */
function cachedIndex<T>(suffix: string, loader: () => Promise<T>): Promise<T> {
  return getOrSetVersionedPublicCache({
    namespace: 'public-directory',
    scopeId: 'global',
    suffix,
    ttlSeconds: PUBLIC_INDEXING_CACHE_TTL_SECONDS,
    loader,
  }).then(({ value }) => value);
}

export function listPublicSitemapEntries(): Promise<PublicSitemapEntry[]> {
  return cachedIndex('sitemap', loadPublicSitemapEntries);
}

async function loadPublicSitemapEntries(): Promise<PublicSitemapEntry[]> {
  const baseUrl = publicBaseUrl();
  // Sem `lastModified`: dizer "mudou agora" a cada visita ensina o buscador a ignorar a data.
  const entries: PublicSitemapEntry[] = SITEMAP_STATIC_PAGES.map(({ path, changeFrequency, priority }) => ({
    url: `${baseUrl}${path}`,
    changeFrequency,
    priority,
  }));

  const tenants = await listActivePublicTenants();

  for (const tenant of tenants) {
    entries.push({
      url: `${baseUrl}${tenantPath(tenant.slug, '')}`,
      lastModified: tenant.updatedAt,
      changeFrequency: 'weekly',
      priority: 0.7,
    });
    entries.push({
      url: `${baseUrl}${tenantPath(tenant.slug, '/eventos')}`,
      lastModified: tenant.updatedAt,
      changeFrequency: 'daily',
      priority: 0.7,
    });

    const indexed = await loadTenantPublishedProceedingsForIndexing({
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      tenantName: tenant.name,
    });

    for (const ev of indexed.publicEvents) {
      entries.push({
        url: `${baseUrl}${tenantPath(tenant.slug, `/eventos/${ev.slug}`)}`,
        lastModified: ev.updatedAt,
        changeFrequency: 'daily',
        priority: 0.8,
      });
      for (const activitySlug of ev.activitySlugs) {
        entries.push({
          url: `${baseUrl}${tenantPath(tenant.slug, `/eventos/${ev.slug}/atividades/${activitySlug}`)}`,
          lastModified: ev.updatedAt,
          changeFrequency: 'weekly',
          priority: 0.6,
        });
      }
    }

    for (const vol of indexed.publishedVolumes) {
      entries.push({
        url: `${baseUrl}${tenantPath(tenant.slug, `/eventos/${vol.eventSlug}/anais`)}`,
        lastModified: vol.updatedAt,
        changeFrequency: 'weekly',
        priority: 0.9,
      });
    }

    for (const record of indexed.records) {
      const workUrl = record.identifiers.find((id) => id.startsWith('http'));
      if (!workUrl) continue;
      entries.push({
        url: workUrl,
        lastModified: new Date(record.datestamp),
        changeFrequency: 'monthly',
        priority: 0.9,
      });
    }
  }

  return entries.slice(0, SITEMAP_MAX_URLS);
}

export interface GlobalOaiRepositoryData {
  repositoryName: string;
  adminEmail: string;
  earliestDatestamp: string;
  sets: OaiSetDescriptor[];
  records: OaiRecordDescriptor[];
}

export function loadGlobalOaiRepositoryData(): Promise<GlobalOaiRepositoryData> {
  return cachedIndex('oai', buildGlobalOaiRepositoryData);
}

async function buildGlobalOaiRepositoryData(): Promise<GlobalOaiRepositoryData> {
  const baseHost = new URL(publicBaseUrl()).hostname;
  const tenants = await listActivePublicTenants();

  const sets: OaiSetDescriptor[] = [];
  const records: OaiRecordDescriptor[] = [];

  for (const tenant of tenants) {
    const indexed = await loadTenantPublishedProceedingsForIndexing({
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      tenantName: tenant.name,
    });
    sets.push(...indexed.sets);
    records.push(...indexed.records);
  }

  const earliest =
    records
      .map((r) => r.datestamp)
      .sort()[0] ?? '2025-01-01T00:00:00Z';

  return {
    repositoryName: 'Koveno — Diretório Aberto de Anais Científicos',
    adminEmail: `proceedings@${baseHost}`,
    earliestDatestamp: earliest,
    sets,
    records,
  };
}
