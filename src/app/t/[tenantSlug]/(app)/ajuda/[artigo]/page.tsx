import { notFound } from 'next/navigation';

import { HelpArticleView, helpArticleHeader } from '@/components/help/help-views';
import { tenantScreen, tenantTrail } from '@/components/shell/screens';
import { PageHeader } from '@/components/ui';
import { helpOpenHref } from '@/domain/help/help-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { requirePageMembership } from '@/lib/auth/guard-page';
import { loadTenantHelp } from '@/lib/help/help-access';
import { loadHelpLibrary } from '@/lib/help/help-content';

export async function generateMetadata({ params }: { params: Promise<{ artigo: string }> }) {
  const { artigo } = await params;
  const article = (await loadHelpLibrary()).bySlug.get(artigo);
  return { title: article ? `${article.titulo} · Ajuda` : 'Central de ajuda' };
}

/**
 * O guia na instituição (FASE 189). Quem não tem o papel ainda LÊ o guia — saber o que
 * existe ajuda a pedir o acesso certo —, mas não ganha o botão "Abrir esta tela".
 */
export default async function TenantHelpArticlePage({
  params,
}: {
  params: Promise<{ tenantSlug: string; artigo: string }>;
}) {
  const { tenantSlug, artigo } = await params;
  await requirePageMembership({ tenantSlug, fallbackPath: `/ajuda/${artigo}` });
  const { items } = await loadTenantHelp();
  const item = items.find((entry) => entry.article.slug === artigo);
  if (!item) notFound();

  const related = item.article.relacionados
    .map((slug) => items.find((entry) => entry.article.slug === slug))
    .filter((entry): entry is (typeof items)[number] => Boolean(entry));

  const basePath = tenantPath(tenantSlug, '/ajuda');
  return (
    <main className="page-tabela space-y-6">
      <PageHeader
        {...tenantScreen('ajuda')}
        titleTestId="help-article-title"
        {...helpArticleHeader(item.article)}
        breadcrumbs={tenantTrail(tenantSlug, ['ajuda'], { label: item.article.titulo })}
      />
      <HelpArticleView
      item={item}
      basePath={basePath}
      tenantSlug={tenantSlug}
      openHref={helpOpenHref(item.article, tenantSlug)}
      related={related}
      />
    </main>
  );
}
