import Link from 'next/link';
import { Layers, Sparkles } from 'lucide-react';

import { requirePagePermission } from '@/lib/auth/guard-page';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { RARITY_LABELS, RARITY_ORDER } from '@/domain/gamification/card-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { pluralPt, pluralWordPt } from '@/domain/shared/text-rules';
import { getAlbum } from '@/lib/gamification/card-service';
import { cardBackContent, resolveCardStage } from '@/domain/gamification/card-presentation';
import { withTenant } from '@/lib/db/tenant-client';
import { CardVisual } from '@/components/gamification/card-visual';
import { canTradeDuplicates, cardLevelLabel } from '@/domain/gamification/card-trade-rules';
import { AlbumCollections } from '@/components/gamification/album-collections';
import { HoloCard } from '@/components/gamification/holo-card';
import { AlbumCardReveal } from '@/components/gamification/album-card-reveal';
import type { RevealCard } from '@/components/gamification/card-reveal';
import { PinCardButton } from '@/components/gamification/pin-card-button';
import { PageHeader } from '@/components/ui';
import { TENANT_NAV_GROUPS } from '@/components/shell/tenant-nav';
import { pinCardAction } from '@/app/actions/gamification-actions';

export const metadata = { title: 'Meu álbum' };
export const dynamic = 'force-dynamic';

/**
 * Álbum de cartas.
 *
 * O álbum mostra os DOIS lados da coleção: as cartas obtidas (com paleta, foil,
 * duplicatas e destaque) e as que faltam — porque o buraco visível é o que
 * transforma "tenho umas cartas" em "quero completar a coleção".
 */
export default async function AlbumPage({
  params,
}: {
  params: Promise<{ tenantSlug: string }>;
}) {
  const { tenantSlug } = await params;

  const { tenantId, userId } = await requirePagePermission({
    tenantSlug,
    permission: PERMISSIONS.CARD_READ_OWN,
  });

  const albumResult = await getAlbum(tenantId, userId);

  if (!albumResult.ok) {
    return (
      <main className="max-w-4xl">
        <p className="rounded-lg border border-destructive/40 bg-card p-5 text-sm text-destructive">
          {albumResult.message}
        </p>
      </main>
    );
  }

  const { cards, summary, hiddenSecrets, collections } = albumResult;
  const owned = cards.filter((card) => card.owned);

  /** Cartas ganhas que a pessoa ainda não viu chegar (Cartas · Fase 3). */
  const toReveal: RevealCard[] = owned.flatMap((card) =>
    card.reveal
      ? [
          {
            templateId: card.templateId,
            name: card.name,
            rarity: card.rarity,
            palette: card.palette,
            imageUrl: card.art.imageUrl,
            animation: card.animation,
            level: card.level,
            collectorNumber: card.collectorNumber,
            collectionTotal: card.collectionTotal,
            quantity: card.quantity,
            copies: card.reveal.copies,
            isFoil: card.reveal.foil,
            isNew: card.reveal.isNew,
          },
        ]
      : [],
  );

  /**
   * O fuso da instituição data a conquista no verso de cada carta (F48). Lido uma
   * vez para a página inteira — e pelo runtime, não pela conexão de plataforma.
   */
  const timezone = await withTenant(tenantId, async (tx) => {
    const tenant = await tx.tenant.findUnique({ where: { id: tenantId }, select: { timezone: true } });
    return tenant?.timezone ?? 'UTC';
  });

  const byRarity = RARITY_ORDER.map((rarity) => ({
    rarity,
    cards: cards.filter((card) => card.rarity === rarity),
    stat: summary.byRarity[rarity],
  })).filter((group) => group.cards.length > 0);

  return (
    <main className="max-w-5xl space-y-8">
      {toReveal.length > 0 ? <AlbumCardReveal tenantSlug={tenantSlug} cards={toReveal} /> : null}
      <PageHeader
        title="Meu álbum de cartas"
        eyebrow={TENANT_NAV_GROUPS.participacao}
        icon={<Layers className="size-6 text-tier-epic" aria-hidden />}
        description="Cartas são liberadas por presença, submissões, pareceres e missões. Variantes holográficas (foil) contam como itens separados na coleção."
      />

      <section
        className="grid gap-4 rounded-xl border border-border bg-card p-6 sm:grid-cols-4"
        data-testid="album-summary"
      >
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Progresso</p>
          <p className="text-2xl font-semibold" data-testid="album-completion">
            {Math.round(summary.completionRatio * 100)}%
          </p>
          <p className="text-xs text-muted-foreground">
            {summary.owned} de {summary.total} {pluralWordPt(summary.total, 'carta', 'cartas')}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Foils</p>
          <p className="text-2xl font-semibold">{summary.foils}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Duplicatas</p>
          <p className="text-2xl font-semibold">{summary.duplicates}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Destacadas</p>
          <p className="text-2xl font-semibold">{summary.pinned}/3</p>
        </div>
      </section>

      <AlbumCollections collections={collections} />

      {hiddenSecrets > 0 ? (
        <p className="flex items-center gap-2 rounded-lg border border-tier-epic bg-primary-soft p-3 text-sm text-tier-epic">
          <Sparkles className="size-4" aria-hidden />
          {hiddenSecrets === 1
            ? 'Existe 1 carta secreta que você ainda não descobriu. Ela não aparece aqui até ser conquistada.'
            : `Existem ${pluralPt(hiddenSecrets, 'carta secreta', 'cartas secretas')} que você ainda não descobriu. Elas não aparecem aqui até serem conquistadas.`}
        </p>
      ) : null}

      {owned.length === 0 ? (
        <div
          className="space-y-4 rounded-xl border border-border bg-card p-6 shadow-sm"
          data-testid="album-empty"
        >
          <p className="text-sm text-muted-foreground">
            Você ainda não conquistou cartas. O credenciamento no evento já libera a primeira.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={tenantPath(tenantSlug, '/eventos')}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90"
            >
              Ver eventos disponíveis
            </Link>
            <Link
              href={tenantPath(tenantSlug, '/conquistas')}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
            >
              Ver missões
            </Link>
          </div>
        </div>
      ) : (
        <section className="space-y-3" aria-labelledby="minhas">
          <h2 id="minhas" className="text-lg font-semibold tracking-tight">
            Minhas cartas
          </h2>
          <ul className="flex flex-wrap gap-6" data-testid="owned-cards">
            {owned.map((card) => (
              <li key={card.templateId} className="space-y-2">
                {/*
                  No álbum o efeito é DISCRETO: a carta inclina sob o ponteiro e o
                  brilho acompanha. O palco completo (arrastar, virar, luz) fica na
                  página da carta — numa grade de trinta cartas, trinta palcos
                  interativos seriam trinta animações disputando a GPU.
                */}
                <Link
                  href={tenantPath(tenantSlug, `/cartas/${card.slug}`)}
                  className="block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                  data-testid={`album-card-link-${card.slug}`}
                >
                  <HoloCard
                    name={card.name}
                    rarity={card.rarity}
                    palette={card.palette}
                    imageUrl={card.art.imageUrl}
                    isFoil={card.isFoil}
                    backArtUrl={card.art.backUrl}
                    stage={resolveCardStage({ art: card.art, isFoil: card.isFoil, rarity: card.rarity })}
                    back={cardBackContent({
                      rarity: card.rarity,
                      trigger: card.trigger,
                      earnedFrom: card.earnedFrom,
                      description: card.description,
                      lore: card.lore,
                      quantity: card.quantity,
                      isFoil: card.isFoil,
                      level: card.level,
                      grantedAt: card.grantedAt,
                      timezone,
                    })}
                    quantity={card.quantity}
                    level={card.level}
                    collectorNumber={card.collectorNumber}
                    collectionTotal={card.collectionTotal}
                    variant="hover"
                    size="md"
                  />
                </Link>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {card.level > 1 ? (
                    <span
                      className="rounded-full bg-primary-soft px-2 py-0.5 font-semibold text-brand"
                      data-testid={`album-card-level-${card.slug}`}
                    >
                      {cardLevelLabel(card.level)}
                    </span>
                  ) : null}
                  {canTradeDuplicates(card.plainQuantity) ? (
                    <span className="text-muted-foreground" data-testid={`album-card-tradable-${card.slug}`}>
                      Repetidas para trocar
                    </span>
                  ) : null}
                </div>
                {card.userCardId ? (
                  <PinCardButton
                    tenantSlug={tenantSlug}
                    userCardId={card.userCardId}
                    isPinned={card.isPinned}
                    action={pinCardAction}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-6" aria-labelledby="faltam">
        <h2 id="faltam" className="text-lg font-semibold tracking-tight">
          Coleção por raridade
        </h2>

        {byRarity.map((group) => (
          <div key={group.rarity} className="space-y-2">
            <h3 className="text-sm font-medium">
              {RARITY_LABELS[group.rarity]}{' '}
              <span className="text-muted-foreground">
                ({group.stat.owned}/{group.stat.total})
              </span>
            </h3>

            <ul className="flex flex-wrap gap-3" data-testid={`rarity-${group.rarity}`}>
              {group.cards.map((card) =>
                card.owned ? (
                  <li key={card.templateId}>
                    <CardVisual
                      name={card.name}
                      rarity={card.rarity}
                      palette={card.palette}
                      imageUrl={card.art.imageUrl}
                      isFoil={card.isFoil}
                      level={card.level}
                      collectorNumber={card.collectorNumber}
                      collectionTotal={card.collectionTotal}
                      size="sm"
                    />
                  </li>
                ) : (
                  <li key={card.templateId} className="space-y-1">
                    <CardVisual
                      name={card.name}
                      rarity={card.rarity}
                      palette={card.palette}
                      imageUrl={card.art.imageUrl}
                      collectorNumber={card.collectorNumber}
                      collectionTotal={card.collectionTotal}
                      size="sm"
                      silhouette
                    />
                    <p className="w-32 text-xs leading-tight text-muted-foreground" data-testid={`album-how-to-${card.slug}`}>
                      {card.isActive ? (
                        <>
                          <span className="font-medium text-foreground">Como ganhar:</span> {card.howToEarn}
                          {card.levelRequired > 1 ? ` · a partir do nível ${card.levelRequired}` : null}
                        </>
                      ) : (
                        'Indisponível nesta edição'
                      )}
                    </p>
                  </li>
                ),
              )}
            </ul>
          </div>
        ))}
      </section>

      <nav className="text-sm">
        <Link
          href={tenantPath(tenantSlug, '/conquistas')}
          className="font-medium underline underline-offset-4"
        >
          ← Voltar para minhas conquistas
        </Link>
      </nav>
    </main>
  );
}
