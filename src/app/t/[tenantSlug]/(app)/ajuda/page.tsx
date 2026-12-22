import { HELP_HOME_HEADER, HelpHome, HelpHomeIcon } from '@/components/help/help-views';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { PageHeader } from '@/components/ui';
import { isHelpProfile } from '@/domain/help/help-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { requirePageMembership } from '@/lib/auth/guard-page';
import { firstParam, loadTenantHelp } from '@/lib/help/help-access';

export const metadata = { title: 'Central de ajuda' };

/** Central de ajuda da instituição (FASE 189): perfis, trilhas e busca, pelo acesso de quem lê. */
export default async function TenantHelpPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { tenantSlug } = await params;
  const raw = await searchParams;
  await requirePageMembership({ tenantSlug, fallbackPath: '/ajuda' });
  const { items } = await loadTenantHelp();
  const perfil = firstParam(raw.perfil);

  return (
    <main className="page-tabela space-y-8">
      <PageHeader eyebrow={TENANT_NAV_GROUPS.geral} icon={<HelpHomeIcon />} {...HELP_HOME_HEADER} />
      <HelpHome
      basePath={tenantPath(tenantSlug, '/ajuda')}
      items={items}
      query={firstParam(raw.busca)}
      profile={isHelpProfile(perfil) ? perfil : null}
      showAll={firstParam(raw.todos) === '1'}
      canShowAll
      />
    </main>
  );
}
