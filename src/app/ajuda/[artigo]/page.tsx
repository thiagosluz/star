import { LifeBuoy } from 'lucide-react';
import { notFound } from 'next/navigation';

import { HelpArticleView, helpArticleHeader } from '@/components/help/help-views';
import { PLATFORM_NAV_GROUP } from '@/components/shell/tenant-nav';
import { PageHeader } from '@/components/ui';
import { loadPublicHelp } from '@/lib/help/help-access';

export async function generateMetadata({ params }: { params: Promise<{ artigo: string }> }) {
  const { artigo } = await params;
  const { items } = await loadPublicHelp();
  const item = items.find((entry) => entry.article.slug === artigo);
  return { title: item ? `${item.article.titulo} · Ajuda` : 'Central de ajuda' };
}

/** Guia público: só artigo `publico: sim`; o resto responde 404, como se não existisse aqui. */
export default async function PublicHelpArticlePage({ params }: { params: Promise<{ artigo: string }> }) {
  const { artigo } = await params;
  const { items } = await loadPublicHelp();
  const item = items.find((entry) => entry.article.slug === artigo);
  if (!item) notFound();

  const related = item.article.relacionados
    .map((slug) => items.find((entry) => entry.article.slug === slug))
    .filter((entry): entry is (typeof items)[number] => Boolean(entry));

  return (
    <main className="space-y-6">
      <PageHeader
        eyebrow={PLATFORM_NAV_GROUP}
        titleTestId="help-article-title"
        icon={LifeBuoy}
        {...helpArticleHeader(item.article)}
        breadcrumbs={[{ label: 'Central de ajuda', href: '/ajuda' }, { label: item.article.titulo }]}
      />
      <HelpArticleView item={item} basePath="/ajuda" tenantSlug={null} openHref={null} related={related} />
    </main>
  );
}
