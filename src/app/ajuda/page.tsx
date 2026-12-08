import { HELP_HOME_HEADER, HelpHome, HelpHomeIcon } from '@/components/help/help-views';
import { PLATFORM_NAV_GROUP } from '@/components/shell/tenant-nav';
import { PageHeader } from '@/components/ui';
import { isHelpProfile } from '@/domain/help/help-rules';
import { firstParam, loadPublicHelp } from '@/lib/help/help-access';

export const metadata = { title: 'Central de ajuda' };

export default async function PublicHelpPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const { items } = await loadPublicHelp();
  const perfil = firstParam(raw.perfil);
  return (
    <main className="space-y-8">
      <PageHeader eyebrow={PLATFORM_NAV_GROUP} icon={<HelpHomeIcon />} {...HELP_HOME_HEADER} />
      <HelpHome
      basePath="/ajuda"
      items={items}
      query={firstParam(raw.busca)}
      profile={isHelpProfile(perfil) ? perfil : null}
      showAll={false}
      canShowAll={false}
      />
    </main>
  );
}
