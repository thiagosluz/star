import { adminPrisma } from '@/lib/db/admin-client';
import { isTrafficAllowed } from '@/domain/platform/platform-rules';

/**
 * A instituição pode OPERAR agora? — o resolvedor único (FASE 168 · ADR-584).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ISTO EXISTE
 * ─────────────────────────────────────────────────────────────────────────────
 *  A suspensão bloqueava as PÁGINAS (o layout manda para `/instituicao-bloqueada`)
 *  e o `getTenantContext` já recusava quem não está `ACTIVE`. Mas cada action e cada
 *  rota que resolvia a instituição por conta própria lia só `{ id }` do slug — e uma
 *  instituição suspensa continuava gravando, exportando e transmitindo por ali. O
 *  bloqueio era da tela, não da instituição.
 *
 *  A leitura é SEMPRE fresca (sem `React.cache` nem Redis): suspender é um ato que
 *  vale na requisição seguinte, e o SSE do sorteio chama isto de novo dentro da MESMA
 *  requisição justamente para perceber a mudança no meio da transmissão.
 *
 *  O bloqueio é TOTAL — leitura e exportação incluídas (decisão da FASE 168). O que
 *  continua no ar não passa por aqui: a conta da pessoa (`/conta`), o painel de
 *  governança e a validação pública de certificado, que são da pessoa e da
 *  plataforma, não da instituição.
 */
export const TENANT_SUSPENDED_MESSAGE =
  'Esta instituição está com o acesso suspenso. Fale com a administração da plataforma.';

export interface OperationalTenant {
  id: string;
  slug: string;
  name: string;
}

export type OperationalTenantResult =
  | { ok: true; tenant: OperationalTenant }
  | { ok: false; code: 'NOT_FOUND' | 'TENANT_SUSPENDED'; message: string };

export async function resolveOperationalTenant(slug: string): Promise<OperationalTenantResult> {
  const tenant = await adminPrisma.tenant.findUnique({
    where: { slug },
    select: { id: true, slug: true, name: true, status: true, deletedAt: true },
  });

  if (!tenant || tenant.deletedAt) {
    return { ok: false, code: 'NOT_FOUND', message: 'Instituição não encontrada.' };
  }

  if (!isTrafficAllowed(tenant.status)) {
    return { ok: false, code: 'TENANT_SUSPENDED', message: TENANT_SUSPENDED_MESSAGE };
  }

  return { ok: true, tenant: { id: tenant.id, slug: tenant.slug, name: tenant.name } };
}
