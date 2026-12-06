import { describe, expect, it } from 'vitest';

import {
  filterInbox,
  inboxEventOptions,
  inboxSnippet,
  normalizeSearch,
  paginateInbox,
  parseInboxFilter,
  parseInboxPage,
} from '@/domain/participants/inbox-rules';

const at = (day: number) => new Date(Date.UTC(2026, 11, day, 12));

const ITEMS = [
  { id: 'a', unread: true, canReply: true, eventId: 'e1', eventTitle: 'Congresso', subject: 'Retirada do kit', texts: ['Você já retirou?'], lastActivityAt: at(1) },
  { id: 'b', unread: false, canReply: false, eventId: 'e1', eventTitle: 'Congresso', subject: 'Inscrição confirmada', texts: ['Tudo certo'], lastActivityAt: at(5) },
  { id: 'c', unread: false, canReply: true, eventId: 'e2', eventTitle: 'Workshop', subject: 'Material', texts: ['Segue o link', 'Obrigada!'], lastActivityAt: at(3) },
  { id: 'd', unread: true, canReply: false, eventId: null, eventTitle: null, subject: 'Aviso geral', texts: ['Manutenção'], lastActivityAt: at(2) },
];

describe('a caixa com muitos recados', () => {
  it('ordena pela ÚLTIMA mensagem, não pelo envio do recado', () => {
    const { items } = filterInbox(ITEMS, { filter: 'todas', eventId: null, query: '' });
    expect(items.map((item) => item.id)).toEqual(['b', 'c', 'd', 'a']);
  });

  it('filtra pelo que pede ação e conta cada filtro', () => {
    const result = filterInbox(ITEMS, { filter: 'nao-lidas', eventId: null, query: '' });
    expect(result.items.map((item) => item.id)).toEqual(['d', 'a']);
    expect(result.counts).toEqual({ todas: 4, 'nao-lidas': 2, abertas: 2, encerradas: 2 });
  });

  it('a contagem respeita o evento e a busca escolhidos', () => {
    const result = filterInbox(ITEMS, { filter: 'todas', eventId: 'e1', query: '' });
    expect(result.items.map((item) => item.id)).toEqual(['b', 'a']);
    expect(result.counts).toEqual({ todas: 2, 'nao-lidas': 1, abertas: 1, encerradas: 1 });
  });

  it('a busca ignora acento e caixa e olha as respostas', () => {
    expect(filterInbox(ITEMS, { filter: 'todas', eventId: null, query: 'INSCRICAO' }).items.map((i) => i.id)).toEqual(['b']);
    expect(filterInbox(ITEMS, { filter: 'todas', eventId: null, query: 'obrigada' }).items.map((i) => i.id)).toEqual(['c']);
    expect(normalizeSearch('  Ação ')).toBe('acao');
  });

  it('lista só os eventos que têm recado, com a contagem', () => {
    expect(inboxEventOptions(ITEMS)).toEqual([
      { id: 'e1', title: 'Congresso', count: 2 },
      { id: 'e2', title: 'Workshop', count: 1 },
    ]);
  });

  it('pagina de 10 em 10 e corrige página fora do alcance', () => {
    const many = Array.from({ length: 23 }, (_, index) => index);
    expect(paginateInbox(many, 1)).toMatchObject({ page: 1, pages: 3, from: 1, to: 10, total: 23 });
    expect(paginateInbox(many, 3)).toMatchObject({ page: 3, from: 21, to: 23 });
    expect(paginateInbox(many, 99).page).toBe(3);
    expect(paginateInbox([], 1)).toMatchObject({ page: 1, pages: 1, from: 0, to: 0, total: 0 });
  });

  it('lê a URL com tolerância', () => {
    expect(parseInboxFilter('nao-lidas')).toBe('nao-lidas');
    expect(parseInboxFilter('qualquer')).toBe('todas');
    expect(parseInboxPage('2')).toBe(2);
    expect(parseInboxPage('-1')).toBe(1);
    expect(parseInboxPage(undefined)).toBe(1);
  });

  it('o trecho da linha recolhida cabe numa linha', () => {
    expect(inboxSnippet('Olá\n\nTudo   bem?')).toBe('Olá Tudo bem?');
    expect(inboxSnippet('x'.repeat(200), 10)).toBe(`${'x'.repeat(9)}…`);
  });
});
