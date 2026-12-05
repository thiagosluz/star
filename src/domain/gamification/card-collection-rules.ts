/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — A coleção do evento e a carta-bônus (FASE 180 · ADR-634)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  O álbum era uma lista de cartas sem objetivo: ter 4 de 6 não queria dizer nada.
 *  A coleção dá o objetivo — as cartas de UM evento formam um conjunto, e quem tem
 *  todas ganha a carta-bônus daquele evento (gatilho "Coleção do evento completa").
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  QUEM FAZ PARTE DO CONJUNTO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  As cartas ATIVAS e não excluídas com o `eventId` do evento, MENOS as próprias
 *  cartas-bônus (senão o prêmio seria pré-requisito de si mesmo). Carta sem evento é
 *  da instituição e não entra em coleção nenhuma. A variante holográfica conta como
 *  a carta: a coleção pergunta "você tem esta carta?", não "em que versão".
 *
 *  A secreta entra no conjunto — o segredo é o desenho, não a existência — e a tela
 *  diz "1 carta secreta" no que falta, como o álbum já faz.
 */
export const COLLECTION_BONUS_TRIGGER = 'COLLECTION_COMPLETE' as const;

/** Prefixo do `sourceRef` da carta-bônus: o verso diz de qual coleção ela veio. */
export const COLLECTION_SOURCE_REF_PREFIX = 'colecao:';

export interface CollectionMember {
  id: string;
  name: string;
  isSecret: boolean;
}

export interface CollectionProgress {
  owned: number;
  total: number;
  complete: boolean;
  /** Nomes do que falta, só das cartas não secretas. */
  missing: string[];
  missingSecret: number;
}

export function collectionProgress(
  members: readonly CollectionMember[],
  ownedTemplateIds: ReadonlySet<string>,
): CollectionProgress {
  const missingMembers = members.filter((member) => !ownedTemplateIds.has(member.id));
  return {
    owned: members.length - missingMembers.length,
    total: members.length,
    /** Coleção vazia não está "completa": seria bônus por nada. */
    complete: members.length > 0 && missingMembers.length === 0,
    missing: missingMembers.filter((member) => !member.isSecret).map((member) => member.name),
    missingSecret: missingMembers.filter((member) => member.isSecret).length,
  };
}

/**
 * "Faltam 2: Autor do Simpósio e 1 carta secreta" — ou `null` quando completa.
 * O nome é o que a pessoa procura; "faltam 2" sozinho não diz por onde começar.
 */
export function collectionMissingLabel(progress: CollectionProgress): string | null {
  const missingCount = progress.total - progress.owned;
  if (missingCount <= 0) return null;
  const parts = [...progress.missing];
  if (progress.missingSecret > 0) {
    parts.push(progress.missingSecret === 1 ? '1 carta secreta' : `${progress.missingSecret} cartas secretas`);
  }
  const list = parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}`;
  return `${missingCount === 1 ? 'Falta' : 'Faltam'} ${missingCount}: ${list}`;
}

export function collectionSourceRef(eventId: string): string {
  return `${COLLECTION_SOURCE_REF_PREFIX}${eventId}`;
}

/**
 * A carta-bônus precisa de um evento: sem ele não há conjunto, e a carta ficaria no
 * catálogo sem nunca cair. Recusada ao salvar, com o motivo, como a meta de XP em
 * branco da F178.
 */
export function collectionBonusError(input: { trigger: string; eventId: string | null }): string | null {
  if (input.trigger !== COLLECTION_BONUS_TRIGGER) return null;
  return input.eventId ? null : 'Escolha o evento: a carta-bônus é de quem completa a coleção daquele evento.';
}
