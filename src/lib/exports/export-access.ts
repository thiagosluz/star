/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Quem pode exportar (e baixar) cada tipo de arquivo (FASE 49)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ISTO NÃO MORA NA SERVER ACTION
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A autorização precisa valer nos DOIS momentos: ao PEDIR a exportação (Server
 *  Action) e ao BAIXAR o arquivo (rota). Se cada uma tivesse a própria cópia da
 *  regra, bastaria a segunda esquecer o vínculo do patrocinador para o arquivo sair
 *  por um caminho que a tela não abriria — e é justamente a rota, e não a tela, que
 *  um atacante chama.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  DOIS PÚBLICOS, UMA REGRA POR TIPO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  • DIRETÓRIO: quem já vê o diretório (`participant:read`).
 *  • CONTATOS DE PATROCINADOR: quem administra patrocínio (`sponsor:manage`) OU o
 *    PRÓPRIO patrocinador, pelo vínculo ativo com aquele patrocinador (FASE 42) —
 *    sem o vínculo, trocar o `sponsorId` entregaria a lista de outra empresa.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { readLiveMembership } from '@/lib/tenancy/membership';
import { resolveOperationalTenant } from '@/lib/tenancy/operational-tenant';
import { getAuthenticatedUser, loadPrincipal } from '@/lib/auth/session';
import type { Principal } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { listSponsorAccess } from '@/lib/sponsors/sponsor-portal-service';
import { canExportEventData, type ExportKind } from '@/domain/exports/export-rules';
import { canOnEventItem } from '@/lib/auth/event-target';

export type ExportAccess =
  | { ok: true; tenantId: string; tenantName: string; userId: string; principal: Principal }
  | { ok: false; status: number; code: string; message: string };

export async function authorizeDataExport(input: {
  tenantSlug: string;
  kind: ExportKind;
  /** Só para `SPONSOR_CONTACTS_CSV`. */
  sponsorId?: string | null;
  /**
   * O recorte do arquivo. Quem tem o papel só em um evento exporta quando o arquivo é
   * DAQUELE evento; sem recorte o arquivo é da instituição (FASE 199).
   */
  eventId?: string | null;
}): Promise<ExportAccess> {
  const user = await getAuthenticatedUser();

  if (!user) {
    return { ok: false, status: 401, code: 'NOT_AUTHENTICATED', message: 'Sessão expirada. Entre novamente.' };
  }

  const operational = await resolveOperationalTenant(input.tenantSlug);

  if (!operational.ok) {
    return {
      ok: false,
      status: operational.code === 'TENANT_SUSPENDED' ? 403 : 404,
      code: operational.code,
      message: operational.message,
    };
  }

  const { tenant } = operational;

  /**
   * DIRETÓRIO **e** PRESENÇAS (FASE 77 · fatia 2): os dois são dado pessoal com o
   * mesmo público — quem lê o diretório. Não existe permissão de "presença" no
   * catálogo, e criar uma só para o arquivo faria o organizador com `participant:read`
   * exportar a lista de inscritos e não a de presença, que é a mesma pessoa no mesmo
   * evento.
   */
  if (input.kind === 'PARTICIPANTS_CSV' || input.kind === 'ATTENDANCES_CSV') {
    const membership = await readLiveMembership(tenant.id, user.id);

    if (!membership || membership.status !== 'ACTIVE') {
      return {
        ok: false,
        status: 403,
        code: 'FORBIDDEN',
        message: 'Você não tem vínculo ativo com esta instituição.',
      };
    }

    const principal = await loadPrincipal(user.id, tenant.id, membership.status);

    if (!canExportEventData(principal, input.eventId)) {
      return {
        ok: false,
        status: 403,
        code: 'FORBIDDEN',
        message: 'Permissão negada: participant:read.',
      };
    }

    return { ok: true, tenantId: tenant.id, tenantName: tenant.name, userId: user.id, principal };
  }

  const sponsorId = input.sponsorId ?? '';

  if (!sponsorId) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: 'Informe o patrocinador.' };
  }

  const membership = await readLiveMembership(tenant.id, user.id);

  const principal = await loadPrincipal(user.id, tenant.id, membership?.status ?? 'ACTIVE');

  if (await canOnEventItem(principal, PERMISSIONS.SPONSOR_MANAGE, { sponsor: sponsorId })) {
    return { ok: true, tenantId: tenant.id, tenantName: tenant.name, userId: user.id, principal };
  }

  /** O caminho do patrocinador: só o patrocinador DELE, pelo vínculo. */
  const access = await listSponsorAccess(tenant.id, user.id);

  if (access.some((link) => link.sponsorId === sponsorId)) {
    return { ok: true, tenantId: tenant.id, tenantName: tenant.name, userId: user.id, principal };
  }

  return {
    ok: false,
    status: 403,
    code: 'FORBIDDEN',
    message: 'Você não tem acesso aos contatos deste patrocinador.',
  };
}
