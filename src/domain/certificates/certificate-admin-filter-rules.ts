/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Paginação de certificados no painel administrativo (FASE 190 · E96)
 *
 *  Segue o mesmo contrato puro de `media-filter-rules.ts` (F119): página via URL
 *  (`?pagina=`), clamp seguro ao intervalo real e preservação dos filtros ativos.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export const ADMIN_CERTIFICATES_PAGE_SIZE = 50;

export function parseCertificateAdminPage(raw: string | null | undefined): number {
  const text = (raw ?? '').trim();
  if (!/^\d+$/.test(text)) return 1;
  const parsed = Number.parseInt(text, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return parsed;
}

export interface CertificateAdminPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  skip: number;
  startItem: number;
  endItem: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export function computeCertificatePagination(input: {
  total: number;
  page: number;
  pageSize?: number;
}): CertificateAdminPagination {
  const pageSize = Math.max(1, input.pageSize ?? ADMIN_CERTIFICATES_PAGE_SIZE);
  const total = Math.max(0, input.total);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.trunc(input.page) || 1), totalPages);
  const skip = (page - 1) * pageSize;
  const startItem = total === 0 ? 0 : skip + 1;
  const endItem = total === 0 ? 0 : Math.min(total, skip + pageSize);

  return {
    page,
    pageSize,
    total,
    totalPages,
    skip,
    startItem,
    endItem,
    hasPrev: page > 1,
    hasNext: page < totalPages,
  };
}

export function buildCertificateAdminHref(
  basePath: string,
  filters: {
    situacao?: string | null;
    evento?: string | null;
    q?: string | null;
    pagina?: number | null;
  },
): string {
  const params = new URLSearchParams();
  const situacao = (filters.situacao ?? '').trim();
  const evento = (filters.evento ?? '').trim();
  const q = (filters.q ?? '').trim();
  const pagina = filters.pagina ?? 1;

  if (situacao && situacao !== 'ALL') params.set('situacao', situacao);
  if (evento) params.set('evento', evento);
  if (q) params.set('q', q);
  if (pagina > 1) params.set('pagina', String(pagina));

  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}
