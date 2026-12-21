/**
 * A FACE DA CARTA — o que a carta mostra de quem a tem, igual em todo lugar.
 *
 * A pessoa pode ter duas linhas da mesma carta: a comum e a holográfica (foil). O álbum
 * sempre mostrou as duas juntas (foil se tem a holográfica, as cópias somadas, o nível da
 * comum), mas o perfil público lia só a linha destacada e o link compartilhado só a linha
 * compartilhada — a mesma carta aparecia comum num lugar e foil no outro. Esta é a regra
 * única: álbum, página da carta, perfil e link usam ela.
 */

export interface OwnedCardCopy {
  isFoil: boolean;
  quantity: number;
  level: number;
}

export interface CardFace {
  isFoil: boolean;
  /** Todas as cópias, comuns e holográficas. */
  quantity: number;
  /** O nível vive na cópia comum, que é a que troca; só a holográfica = nível 1. */
  level: number;
  /** Cópias da versão comum: é delas que sai a troca. */
  plainQuantity: number;
}

export function cardFace(copies: readonly OwnedCardCopy[]): CardFace {
  const plain = copies.find((copy) => !copy.isFoil) ?? null;
  const foil = copies.find((copy) => copy.isFoil) ?? null;
  return {
    isFoil: Boolean(foil),
    quantity: (plain?.quantity ?? 0) + (foil?.quantity ?? 0),
    level: plain?.level ?? 1,
    plainQuantity: plain?.quantity ?? 0,
  };
}

export interface CollectorNumber {
  number: number;
  total: number;
}

/**
 * O número da carta na coleção (`#005/008`): a posição na ordem do álbum (raridade,
 * depois nome — a ordem em que `templates` chega). Secreta que a pessoa não tem fica fora,
 * como no álbum, então o número é o do álbum DESTA pessoa.
 */
export function collectorNumbers(
  templates: readonly { id: string; isSecret: boolean }[],
  ownedTemplateIds: ReadonlySet<string>,
): Map<string, CollectorNumber> {
  const listed = templates.filter((template) => !template.isSecret || ownedTemplateIds.has(template.id));
  return new Map(listed.map((template, index) => [template.id, { number: index + 1, total: listed.length }]));
}
