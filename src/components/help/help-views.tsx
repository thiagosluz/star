import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  ArrowRight,
  BookOpen,
  Building2,
  CalendarCog,
  Compass,
  ExternalLink,
  FileText,
  Gavel,
  Handshake,
  LifeBuoy,
  Lock,
  Mic,
  ScanLine,
  Search,
  Sparkles,
  Ticket,
  type LucideIcon,
} from 'lucide-react';

import { HelpBlocks } from '@/components/help/help-blocks';
import { HelpFeedback } from '@/components/help/help-feedback';
import { Badge, EmptyState, GetSearchForm, buttonClasses } from '@/components/ui';
import {
  HELP_PROFILES,
  helpProfileLabel,
  helpTrail,
  searchHelpArticles,
  whoCanLabel,
  type HelpAccess,
  type HelpArticle,
  type HelpItem,
  type HelpProfileKey,
  type HelpSnippet,
} from '@/domain/help/help-rules';
import { roleLabel } from '@/domain/rbac/permissions';
import { concordarPt } from '@/domain/shared/text-rules';
import { cn } from '@/lib/utils/cn';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CENTRAL DE AJUDA — as duas telas (FASE 189 · ADR-682)
 *
 *  As MESMAS telas servem à ajuda pública (`/ajuda`, sem login) e à da instituição
 *  (`/t/<slug>/ajuda`). O que muda é o que entra: a pública só recebe artigos
 *  `publico: sim`, e a da instituição recebe todos com o acesso de cada um já
 *  calculado — a tela não decide permissão, só mostra.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
const PROFILE_ICONS: Record<HelpProfileKey, LucideIcon> = {
  'primeiros-passos': Compass,
  participante: Ticket,
  autor: FileText,
  organizador: CalendarCog,
  engajamento: Sparkles,
  equipe: ScanLine,
  comite: Gavel,
  palestrante: Mic,
  patrocinador: Handshake,
  administracao: Building2,
};

function needsRoleLabel(access: HelpAccess): string {
  const roles = access.roles.filter((role) => role !== 'OWNER').map((role) => roleLabel(role));
  return roles.length ? `Precisa do papel ${roles.slice(0, 2).join(' ou ')}` : 'Precisa de outro papel';
}

function Highlighted({ snippet }: { snippet: HelpSnippet }) {
  const parts: ReactNode[] = [];
  let cursor = 0;
  snippet.highlights.forEach((range, index) => {
    if (range.start > cursor) parts.push(snippet.text.slice(cursor, range.start));
    parts.push(
      <mark key={index} className="rounded-xs bg-primary-soft px-0.5 text-foreground">
        {snippet.text.slice(range.start, range.end)}
      </mark>,
    );
    cursor = range.end;
  });
  if (cursor < snippet.text.length) parts.push(snippet.text.slice(cursor));
  return <>{parts}</>;
}

function ArticleLink({
  item,
  basePath,
  index,
  snippet,
}: {
  item: HelpItem;
  basePath: string;
  index?: number;
  snippet?: HelpSnippet | null;
}) {
  const locked = !item.access.allowed;
  return (
    <li>
      <Link
        href={`${basePath}/${item.article.slug}`}
        className="group flex gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:border-border-strong hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        data-testid="help-article-link"
        data-slug={item.article.slug}
      >
        {index !== undefined ? (
          <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-brand">
            {index}
          </span>
        ) : (
          <BookOpen className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
        )}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground group-hover:underline group-hover:underline-offset-4">
              {item.article.titulo}
            </span>
            {locked ? (
              <Badge tone="warning" size="sm" data-testid="help-needs-role">
                <Lock className="size-3" aria-hidden />
                {needsRoleLabel(item.access)}
              </Badge>
            ) : null}
          </span>
          <span className="mt-1 block text-sm text-muted-foreground">
            {snippet ? <Highlighted snippet={snippet} /> : item.article.resumo}
          </span>
        </span>
        <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </li>
  );
}

function SearchBox({ basePath, query, extra }: { basePath: string; query: string; extra?: Record<string, string> }) {
  return (
    <GetSearchForm action={basePath} role="search" aria-label="Buscar na ajuda" className="flex flex-col gap-2 sm:flex-row" data-testid="help-search">
      {extra ? Object.entries(extra).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />) : null}
      <label htmlFor="help-busca" className="sr-only">
        O que você quer fazer?
      </label>
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          id="help-busca"
          name="busca"
          type="search"
          defaultValue={query}
          placeholder="Ex.: emitir certificado, abrir inscrições, crachá"
          className="h-11 w-full rounded-sm border border-border bg-card pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          data-testid="help-search-input"
        />
      </div>
      <button type="submit" className={buttonClasses({ variant: 'primary' })}>
        Buscar
      </button>
    </GetSearchForm>
  );
}

export function HelpHome({
  basePath,
  items,
  query,
  profile,
  showAll,
  canShowAll,
}: {
  basePath: string;
  items: readonly HelpItem[];
  query: string;
  profile: HelpProfileKey | null;
  showAll: boolean;
  /** Só na ajuda da instituição: a pública não tem papéis para comparar. */
  canShowAll: boolean;
}) {
  const visible = items.filter((item) => item.access.allowed || showAll);
  const hiddenCount = items.length - items.filter((item) => item.access.allowed).length;
  const keep = showAll ? { todos: '1' } : undefined;
  const withAll = (href: string) => (showAll ? `${href}${href.includes('?') ? '&' : '?'}todos=1` : href);

  const hits = query ? searchHelpArticles(visible.map((item) => ({ ...item.article, item })), query) : [];

  return (
    <div className="space-y-8" data-testid="help-home">
      <SearchBox basePath={basePath} query={query} extra={keep} />

      {query ? (
        <section aria-labelledby="help-results-title" className="space-y-3" data-testid="help-results">
          <h2 id="help-results-title" className="font-display text-title text-foreground">
            {hits.length
              ? concordarPt(`${hits.length} guia(s) para “${query}”`)
              : `Nenhum guia fala de “${query}”`}
          </h2>
          {hits.length ? (
            <ul className="space-y-2">
              {hits.map((hit) => (
                <ArticleLink key={hit.article.slug} item={hit.article.item} basePath={basePath} snippet={hit.snippet} />
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={Search}
              title="Tente outras palavras"
              description="Use o nome da tela ou o que você quer fazer (“inscrição”, “certificado”, “crachá”). Ou siga a trilha do seu perfil abaixo."
              action={
                <Link href={withAll(basePath)} className={buttonClasses({ variant: 'outline' })}>
                  Ver os perfis
                </Link>
              }
            />
          )}
        </section>
      ) : profile ? (
        <section aria-labelledby="help-trail-title" className="space-y-3" data-testid="help-trail" data-profile={profile}>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="label-caps">Trilha</p>
              <h2 id="help-trail-title" className="font-display text-title text-foreground">
                {helpProfileLabel(profile)}
              </h2>
              <p className="text-sm text-muted-foreground">
                {HELP_PROFILES.find((entry) => entry.key === profile)?.description} Siga na ordem, ou abra só o que precisa.
              </p>
            </div>
            <Link href={withAll(basePath)} className="text-sm font-medium text-brand underline underline-offset-4">
              Ver todos os perfis
            </Link>
          </div>
          {helpTrail(visible.map((item) => ({ ...item.article, item })), profile).length ? (
            <ol className="space-y-2">
              {helpTrail(visible.map((item) => ({ ...item.article, item })), profile).map((entry, index) => (
                <ArticleLink key={entry.slug} item={entry.item} basePath={basePath} index={index + 1} />
              ))}
            </ol>
          ) : (
            <EmptyState
              icon={Lock}
              title="Nenhum guia desta trilha está no seu acesso"
              description="Os guias deste perfil pedem um papel que você não tem nesta instituição."
              action={
                canShowAll ? (
                  <Link href={`${basePath}?perfil=${profile}&todos=1`} className={buttonClasses({ variant: 'outline' })}>
                    Ver mesmo assim
                  </Link>
                ) : null
              }
            />
          )}
        </section>
      ) : (
        <section aria-labelledby="help-profiles-title" className="space-y-3" data-testid="help-profiles">
          <h2 id="help-profiles-title" className="font-display text-title text-foreground">
            O que você faz aqui?
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {HELP_PROFILES.map((entry) => {
              const count = visible.filter((item) => item.article.perfis.includes(entry.key)).length;
              if (count === 0) return null;
              const Icon = PROFILE_ICONS[entry.key];
              return (
                <li key={entry.key}>
                  <Link
                    href={withAll(`${basePath}?perfil=${entry.key}`)}
                    className="group flex h-full flex-col gap-2 rounded-lg border border-border bg-card p-4 transition-colors hover:border-border-strong hover:bg-surface-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    data-testid="help-profile-card"
                    data-profile={entry.key}
                  >
                    <span className="flex items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary-soft text-brand">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="font-medium text-foreground group-hover:underline group-hover:underline-offset-4">{entry.label}</span>
                    </span>
                    <span className="text-sm text-muted-foreground">{entry.description}</span>
                    <span className="mt-auto text-xs font-medium text-brand">{concordarPt(`${count} guia(s)`)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {canShowAll && hiddenCount > 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="help-show-all">
          {showAll ? (
            <>
              Os guias marcados com “Precisa do papel” descrevem telas que o seu acesso ainda não abre.{' '}
              <Link href={basePath} className="font-medium text-brand underline underline-offset-4">
                Mostrar só o meu acesso
              </Link>
            </>
          ) : (
            <>
              {concordarPt(`${hiddenCount} guia(s) de outros perfis não aparece(m) porque pede(m) outro papel.`)}{' '}
              <Link href={`${basePath}?${profile ? `perfil=${profile}&` : ''}${query ? `busca=${encodeURIComponent(query)}&` : ''}todos=1`} className="font-medium text-brand underline underline-offset-4">
                Ver guias de outros perfis
              </Link>
            </>
          )}
        </p>
      ) : null}
    </div>
  );
}

function formatDay(isoDay: string): string {
  const [year, month, day] = isoDay.split('-');
  return `${day}/${month}/${year}`;
}

export function HelpArticleView({
  item,
  basePath,
  tenantSlug,
  openHref,
  related,
}: {
  item: HelpItem;
  basePath: string;
  tenantSlug: string | null;
  openHref: string | null;
  related: readonly HelpItem[];
}) {
  const { article, access } = item;
  const sections = article.blocks.filter((block) => block.kind === 'heading' && block.level === 2);

  return (
    <div className="space-y-6" data-testid="help-article" data-slug={article.slug}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="min-w-0 space-y-6">
          <section
            aria-label="Quem pode e onde fica"
            className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 text-sm">
              <p className="font-medium text-foreground">Quem pode</p>
              <p className="text-muted-foreground" data-testid="help-who-can">{whoCanLabel(article)}</p>
              {!access.allowed ? (
                <p className="mt-1 text-warning-strong" data-testid="help-no-access">
                  Seu acesso ainda não abre esta tela. Peça o papel a quem administra a instituição.
                </p>
              ) : null}
            </div>
            {openHref && access.allowed ? (
              <Link href={openHref} className={cn(buttonClasses({ variant: 'primary' }), 'shrink-0')} data-testid="help-open-screen">
                Abrir esta tela
                <ExternalLink className="size-4" aria-hidden />
              </Link>
            ) : null}
          </section>

          <article className="min-w-0" aria-label={article.titulo}>
            <HelpBlocks blocks={article.blocks} context={{ basePath, tenantSlug }} />
          </article>

          <HelpFeedback slug={article.slug} />

          <p className="text-xs text-muted-foreground">Guia atualizado em {formatDay(article.atualizado)}.</p>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-6 lg:self-start" aria-label="Neste guia e relacionados">
          {sections.length ? (
            <nav aria-label="Neste guia" className="space-y-2">
              <p className="label-caps">Neste guia</p>
              <ul className="space-y-1 text-sm">
                {sections.map((section) =>
                  section.kind === 'heading' ? (
                    <li key={section.id}>
                      <a href={`#${section.id}`} className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                        {section.text}
                      </a>
                    </li>
                  ) : null,
                )}
              </ul>
            </nav>
          ) : null}

          {related.length ? (
            <section className="space-y-2" aria-labelledby="help-related-title" data-testid="help-related">
              <h2 id="help-related-title" className="label-caps">
                Relacionados
              </h2>
              <ul className="space-y-1 text-sm">
                {related.map((entry) => (
                  <li key={entry.article.slug}>
                    <Link href={`${basePath}/${entry.article.slug}`} className="font-medium text-brand underline-offset-4 hover:underline">
                      {entry.article.titulo}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

/** O topo é da PÁGINA (catraca da F78); o que ele mostra do artigo sai daqui. */
export function helpArticleHeader(article: HelpArticle, basePath: string) {
  return {
    breadcrumbs: [{ label: 'Central de ajuda', href: basePath }, { label: article.titulo }],
    title: article.titulo,
    description: article.resumo,
    badge: (
      <span className="flex flex-wrap gap-1.5">
        {article.perfis.map((perfil) => (
          <Badge key={perfil} tone="neutral" size="sm">
            {helpProfileLabel(perfil)}
          </Badge>
        ))}
      </span>
    ),
  };
}

export const HELP_HOME_HEADER = {
  title: 'Como podemos ajudar?',
  description:
    'Guias passo a passo, com as telas do sistema. Escolha o que você faz aqui ou busque pelo que quer fazer.',
} as const;

export function HelpHomeIcon() {
  return <LifeBuoy className="size-6 text-muted-foreground" aria-hidden />;
}
