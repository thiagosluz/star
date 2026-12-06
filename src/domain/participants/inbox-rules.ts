/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — A CAIXA DE ENTRADA DO PARTICIPANTE COM MUITOS RECADOS
 *
 *  Com dez, vinte recados, a caixa virava uma parede de conversas abertas por
 *  inteiro: achar "aquele do kit" era rolar a tela. As regras aqui são as da
 *  lista — filtrar pelo que pede ação (não lidas, abertas), pelo evento e por
 *  texto, ordenar pela ÚLTIMA mensagem (a resposta de ontem num recado do mês
 *  passado é notícia de ontem) e paginar. Tudo puro: a tela só desenha.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export const INBOX_FILTERS = ['todas', 'nao-lidas', 'abertas', 'encerradas'] as const;
export type InboxFilter = (typeof INBOX_FILTERS)[number];

export const INBOX_FILTER_LABELS: Readonly<Record<InboxFilter, string>> = {
  todas: 'Todas',
  'nao-lidas': 'Não lidas',
  abertas: 'Aceitam resposta',
  encerradas: 'Encerradas',
};

/** Quantos recados por página — o bastante para uma tela, pouco para virar parede. */
export const INBOX_PAGE_SIZE = 10;

export function parseInboxFilter(raw: unknown): InboxFilter {
  return typeof raw === 'string' && (INBOX_FILTERS as readonly string[]).includes(raw) ? (raw as InboxFilter) : 'todas';
}

export function parseInboxPage(raw: unknown): number {
  const page = typeof raw === 'string' ? Number.parseInt(raw, 10) : 1;
  return Number.isFinite(page) && page >= 1 ? page : 1;
}

export interface InboxItemFacts {
  unread: boolean;
  canReply: boolean;
  eventId: string | null;
  eventTitle: string | null;
  subject: string;
  /** O recado e as respostas, para a busca por texto. */
  texts: readonly string[];
  lastActivityAt: Date;
}

/** Busca sem acento e sem caixa: "inscricao" acha "Inscrição". */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

function matchesFilter(item: InboxItemFacts, filter: InboxFilter): boolean {
  switch (filter) {
    case 'nao-lidas':
      return item.unread;
    case 'abertas':
      return item.canReply;
    case 'encerradas':
      return !item.canReply;
    case 'todas':
      return true;
  }
}

/**
 * Filtra e ordena. As contagens dos filtros são calculadas DEPOIS do evento e da
 * busca: o número ao lado de "Não lidas" diz quantas há dentro do que se está
 * olhando, não no total — senão o filtro promete o que não entrega.
 */
export function filterInbox<T extends InboxItemFacts>(
  items: readonly T[],
  input: { filter: InboxFilter; eventId: string | null; query: string },
): { items: T[]; counts: Record<InboxFilter, number> } {
  const query = normalizeSearch(input.query);
  const scoped = items.filter(
    (item) =>
      (input.eventId === null || item.eventId === input.eventId) &&
      (query === '' || [item.subject, item.eventTitle ?? '', ...item.texts].some((text) => normalizeSearch(text).includes(query))),
  );
  const counts = Object.fromEntries(
    INBOX_FILTERS.map((filter) => [filter, scoped.filter((item) => matchesFilter(item, filter)).length]),
  ) as Record<InboxFilter, number>;
  return {
    items: scoped
      .filter((item) => matchesFilter(item, input.filter))
      .sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime()),
    counts,
  };
}

/** Os eventos que aparecem na caixa, para o seletor — só os que têm recado. */
export function inboxEventOptions(items: readonly InboxItemFacts[]): { id: string; title: string; count: number }[] {
  const events = new Map<string, { id: string; title: string; count: number }>();
  for (const item of items) {
    if (!item.eventId) continue;
    const current = events.get(item.eventId) ?? { id: item.eventId, title: item.eventTitle ?? 'Evento', count: 0 };
    current.count += 1;
    events.set(item.eventId, current);
  }
  return [...events.values()].sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
}

export function paginateInbox<T>(
  items: readonly T[],
  page: number,
  size: number = INBOX_PAGE_SIZE,
): { items: T[]; page: number; pages: number; from: number; to: number; total: number } {
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * size;
  const slice = items.slice(start, start + size);
  return { items: slice, page: current, pages, from: total === 0 ? 0 : start + 1, to: start + slice.length, total };
}

/** O trecho da última mensagem, para a linha recolhida — uma linha só. */
export function inboxSnippet(text: string, max = 120): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}
