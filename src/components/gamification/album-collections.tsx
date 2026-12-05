import { Trophy } from 'lucide-react';

import type { AlbumCollection } from '@/lib/gamification/card-service';
import { pluralPt } from '@/domain/shared/text-rules';

/**
 * As coleções do evento no topo do álbum (FASE 180 · ADR-634). É o OBJETIVO do álbum:
 * "4 de 6" só quer dizer algo quando diz para quê — o nome da carta-bônus — e o que
 * falta, pelo nome, que é o que a pessoa procura.
 *
 * Server Component puro: a barra é `<progress>` nativo, que o leitor de tela anuncia
 * sozinho, e funciona sem JavaScript.
 */
export function AlbumCollections({ collections }: { collections: readonly AlbumCollection[] }) {
  if (collections.length === 0) return null;
  return (
    <section className="space-y-3" aria-labelledby="colecoes" data-testid="album-collections">
      <h2 id="colecoes" className="text-lg font-semibold">
        Coleções
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {collections.map((collection) => {
          const { owned, total, complete } = collection.progress;
          const bonus = collection.bonusNames.length > 0 ? collection.bonusNames.join(' e ') : 'uma carta secreta';
          return (
            <li
              key={collection.eventId}
              className="space-y-2 rounded-xl border border-border bg-card p-4 shadow-sm"
              data-testid={`album-collection-${collection.eventId}`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium">{collection.eventTitle}</p>
                <p className="text-sm tabular-nums text-muted-foreground" data-testid="collection-count">
                  {owned} de {total}
                </p>
              </div>
              <progress
                className="h-2 w-full overflow-hidden rounded-full accent-primary"
                value={owned}
                max={total}
                aria-label={`Coleção ${collection.eventTitle}: ${owned} de ${pluralPt(total, 'carta', 'cartas')}`}
              />
              {collection.bonusOwned ? (
                <p className="flex items-center gap-2 text-sm text-success-strong" data-testid="collection-done">
                  <Trophy className="size-4" aria-hidden />
                  Coleção completa — você ganhou {bonus}.
                </p>
              ) : complete ? (
                <p className="text-sm text-muted-foreground" data-testid="collection-done">
                  Coleção completa. A carta-bônus chega com a próxima carta deste evento que você receber.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground" data-testid="collection-missing">
                  Complete para ganhar <strong className="text-foreground">{bonus}</strong>. {collection.missingLabel}.
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
