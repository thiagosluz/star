/**
 * FASE 189 — a central de ajuda, usada como a pessoa usa.
 *
 * O "?" de cada tela: sem JavaScript é um link para a central; com JavaScript abre o
 * painel com os passos do guia DESTA tela, Esc fecha e devolve o foco, e trocar de
 * tela fecha o painel (o guia era da anterior). A página inicial: guia fora do acesso
 * não aparece, a não ser que a pessoa peça "ver guias de outros perfis" — e aí vem
 * marcado com o papel que falta. O passo a passo sai numerado, com a captura.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rota = vi.hoisted(() => ({ atual: '/t/ufba/minhas-inscricoes' }));
const votar = vi.hoisted(() => vi.fn());
const explicar = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  usePathname: () => rota.atual,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/actions/help-actions', () => ({
  sendHelpFeedbackAction: (prev: unknown, formData: FormData) => votar(prev, formData),
  sendHelpReasonAction: (prev: unknown, formData: FormData) => explicar(prev, formData),
}));

import { HelpBlocks } from '@/components/help/help-blocks';
import { HelpContextButton } from '@/components/help/help-context-button';
import { HelpFeedback } from '@/components/help/help-feedback';
import { HelpHome } from '@/components/help/help-views';
import { parseHelpSource } from '@/domain/help/help-markdown-rules';
import { helpAccess, parseHelpArticle, toHelpIndexEntry, type HelpArticle, type HelpItem } from '@/domain/help/help-rules';

function artigo(slug: string, campos: { perfis: string; permissoes: string; telas: string; trilha?: number; titulo?: string }): HelpArticle {
  const fonte = [
    '---',
    `slug: ${slug}`,
    `titulo: ${campos.titulo ?? `Guia ${slug}`}`,
    `resumo: Resumo de ${slug}.`,
    `perfis: [${campos.perfis}]`,
    `trilha: ${campos.trilha ?? 1}`,
    `permissoes: [${campos.permissoes}]`,
    'abrir: /t/{tenant}/painel',
    `telas: [${campos.telas}]`,
    'palavras: [teste]',
    'relacionados: []',
    'publico: nao',
    'atualizado: 2026-12-07',
    '---',
    '',
    '## O que você vai conseguir',
    '',
    'Algo útil.',
    '',
    '## Passo a passo',
    '',
    '1. Abra a tela.',
    '2. Clique em **Salvar**.',
    '',
    '## O que acontece depois',
    '',
    'Fica salvo.',
    '',
    '## Problemas comuns',
    '',
    '- Nada.',
  ].join('\n');
  const parsed = parseHelpArticle(slug, fonte);
  if (!parsed.ok) throw new Error(parsed.errors.join('; '));
  return parsed.article;
}

const INSCRICOES = artigo('minhas-inscricoes', {
  perfis: 'participante',
  permissoes: '',
  telas: '/t/*/minhas-inscricoes',
  titulo: 'Acompanhar suas inscrições',
});
const EVENTO = artigo('criar-evento', {
  perfis: 'organizador',
  permissoes: 'event:create',
  telas: '/t/*/administracao/eventos/novo',
  titulo: 'Criar um evento',
});

describe('F189 · o "?" de cada tela', () => {
  const entries = [toHelpIndexEntry(INSCRICOES), toHelpIndexEntry(EVENTO)];
  const fetchOriginal = globalThis.fetch;

  beforeEach(() => {
    rota.atual = '/t/ufba/minhas-inscricoes';
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          slug: 'minhas-inscricoes',
          titulo: 'Acompanhar suas inscrições',
          resumo: 'Resumo.',
          passos: parseHelpSource('1. Abra **Minhas inscrições**.\n2. Confira a situação.').blocks,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    ) as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = fetchOriginal;
  });

  it('sem JavaScript o botão é um link para a central, e anuncia o guia desta tela', () => {
    render(<HelpContextButton homeHref="/t/ufba/ajuda" tenantSlug="ufba" entries={entries} placement="sidebar" />);
    const gatilho = screen.getByTestId('help-context-trigger');
    expect(gatilho.tagName).toBe('A');
    expect(gatilho).toHaveAttribute('href', '/t/ufba/ajuda');
    expect(gatilho).toHaveAttribute('data-no-progress');
    expect(gatilho).toHaveAttribute('data-has-guide', 'true');
    expect(gatilho).toHaveAccessibleName('Ajuda desta tela: Acompanhar suas inscrições');
  });

  it('abre o painel com os passos do guia, Esc fecha e devolve o foco ao botão', async () => {
    render(<HelpContextButton homeHref="/t/ufba/ajuda" tenantSlug="ufba" entries={entries} placement="sidebar" />);
    const gatilho = screen.getByTestId('help-context-trigger');
    fireEvent.click(gatilho);

    const painel = screen.getByTestId('help-panel');
    expect(painel).toHaveAttribute('aria-modal', 'false');
    expect(within(painel).getByRole('heading', { name: 'Acompanhar suas inscrições' })).toBeVisible();
    expect(screen.getByTestId('help-panel-close')).toHaveFocus();

    const passos = await screen.findByTestId('help-panel-steps');
    expect(passos).toHaveTextContent('Abra Minhas inscrições.');
    expect(globalThis.fetch).toHaveBeenCalledWith('/api/ajuda/minhas-inscricoes');
    expect(screen.getByTestId('help-panel-full')).toHaveAttribute('href', '/t/ufba/ajuda/minhas-inscricoes');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('help-panel')).toBeNull();
    expect(gatilho).toHaveFocus();
  });

  it('se os passos não carregam, o painel diz e mantém o link para o guia completo', async () => {
    globalThis.fetch = vi.fn(async () => new Response('', { status: 500 })) as typeof fetch;
    render(<HelpContextButton homeHref="/t/ufba/ajuda" tenantSlug="ufba" entries={entries} placement="sidebar" />);
    fireEvent.click(screen.getByTestId('help-context-trigger'));
    expect(await screen.findByText(/Não conseguimos carregar os passos agora/)).toBeVisible();
    expect(screen.getByTestId('help-panel-full')).toBeVisible();
  });

  it('trocar de tela fecha o painel — o guia era da anterior', () => {
    const { rerender } = render(
      <HelpContextButton homeHref="/t/ufba/ajuda" tenantSlug="ufba" entries={entries} placement="sidebar" />,
    );
    fireEvent.click(screen.getByTestId('help-context-trigger'));
    expect(screen.getByTestId('help-panel')).toBeVisible();

    rota.atual = '/t/ufba/administracao/eventos/novo';
    act(() => {
      rerender(<HelpContextButton homeHref="/t/ufba/ajuda" tenantSlug="ufba" entries={entries} placement="sidebar" />);
    });
    expect(screen.queryByTestId('help-panel')).toBeNull();
    expect(screen.getByTestId('help-context-trigger')).toHaveAccessibleName('Ajuda desta tela: Criar um evento');
  });

  it('tela sem guia: o painel oferece a busca e a central, sem inventar passos', () => {
    rota.atual = '/t/ufba/financeiro';
    render(<HelpContextButton homeHref="/t/ufba/ajuda" tenantSlug="ufba" entries={entries} placement="mobile" />);
    const gatilho = screen.getByTestId('help-context-trigger-mobile');
    expect(gatilho).toHaveAttribute('data-has-guide', 'false');
    fireEvent.click(gatilho);
    expect(screen.getByRole('heading', { name: 'Ainda sem guia para esta tela' })).toBeVisible();
    expect(screen.getByRole('search', { name: 'Buscar na ajuda' })).toHaveAttribute('action', '/t/ufba/ajuda');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  // ─── Complemento da F189: busca no painel, nova tentativa e minimizar ─────────
  function respostaPorGuia(falhas: Set<string> = new Set()) {
    return vi.fn(async (url: string) => {
      const slug = decodeURIComponent(String(url).split('/').pop() ?? '');
      if (falhas.has(slug)) return new Response('', { status: 503 });
      return new Response(
        JSON.stringify({ slug, titulo: slug, resumo: '', passos: parseHelpSource(`1. Passo de ${slug}.`).blocks }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as unknown as typeof fetch;
  }

  it('"Tentar novamente" busca os passos de novo, sem sair do painel', async () => {
    const falhas = new Set(['minhas-inscricoes']);
    globalThis.fetch = respostaPorGuia(falhas);
    render(<HelpContextButton homeHref="/t/ufba/ajuda" tenantSlug="ufba" entries={entries} placement="sidebar" />);
    fireEvent.click(screen.getByTestId('help-context-trigger'));

    const tentar = await screen.findByTestId('help-panel-retry');
    falhas.clear();
    fireEvent.click(tentar);
    expect(await screen.findByTestId('help-panel-steps')).toHaveTextContent('Passo de minhas-inscricoes.');
    expect(screen.queryByTestId('help-panel-retry')).toBeNull();
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it('reabrir depois de uma falha mostra "Carregando", não o erro da vez anterior', async () => {
    globalThis.fetch = respostaPorGuia(new Set(['minhas-inscricoes']));
    render(<HelpContextButton homeHref="/t/ufba/ajuda" tenantSlug="ufba" entries={entries} placement="sidebar" />);
    const gatilho = screen.getByTestId('help-context-trigger');
    fireEvent.click(gatilho);
    await screen.findByTestId('help-panel-retry');
    fireEvent.click(screen.getByTestId('help-panel-close'));

    globalThis.fetch = vi.fn(() => new Promise<Response>(() => {})) as typeof fetch;
    fireEvent.click(gatilho);
    expect(screen.getByText('Carregando os passos…')).toBeVisible();
    expect(screen.queryByText(/Não conseguimos carregar/)).toBeNull();
  });

  it('a busca mostra os guias no próprio painel, e o escolhido abre ali mesmo', async () => {
    globalThis.fetch = respostaPorGuia();
    render(<HelpContextButton homeHref="/t/ufba/ajuda" tenantSlug="ufba" entries={entries} placement="sidebar" />);
    fireEvent.click(screen.getByTestId('help-context-trigger'));
    await screen.findByTestId('help-panel-steps');

    fireEvent.change(screen.getByTestId('help-panel-search'), { target: { value: 'evento' } });
    const resultados = screen.getByTestId('help-panel-results');
    expect(within(resultados).getByRole('button', { name: /Criar um evento/ })).toBeVisible();
    expect(within(resultados).queryByRole('button', { name: /Acompanhar suas inscrições/ })).toBeNull();
    expect(screen.getByTestId('help-panel-all-results')).toHaveAttribute('href', '/t/ufba/ajuda?busca=evento');

    fireEvent.click(within(resultados).getByRole('button', { name: /Criar um evento/ }));
    const painel = screen.getByTestId('help-panel');
    expect(within(painel).getByRole('heading', { name: 'Criar um evento' })).toBeVisible();
    expect(await screen.findByTestId('help-panel-steps')).toHaveTextContent('Passo de criar-evento.');
    expect(screen.getByTestId('help-panel-full')).toHaveAttribute('href', '/t/ufba/ajuda/criar-evento');

    fireEvent.click(screen.getByTestId('help-panel-back'));
    expect(within(painel).getByRole('heading', { name: 'Acompanhar suas inscrições' })).toBeVisible();
    expect(screen.getByTestId('help-panel-steps')).toHaveTextContent('Passo de minhas-inscricoes.');
  });

  it('Enter na busca abre o primeiro resultado no painel, em vez de navegar', async () => {
    globalThis.fetch = respostaPorGuia();
    render(<HelpContextButton homeHref="/t/ufba/ajuda" tenantSlug="ufba" entries={entries} placement="sidebar" />);
    fireEvent.click(screen.getByTestId('help-context-trigger'));
    fireEvent.change(screen.getByTestId('help-panel-search'), { target: { value: 'criar' } });
    const enviado = fireEvent.submit(screen.getByRole('search', { name: 'Buscar na ajuda' }));
    expect(enviado).toBe(false);
    expect(within(screen.getByTestId('help-panel')).getByRole('heading', { name: 'Criar um evento' })).toBeVisible();
  });

  it('minimizar vira uma aba no canto, e reabrir volta ao mesmo guia sem buscar de novo', async () => {
    globalThis.fetch = respostaPorGuia();
    render(<HelpContextButton homeHref="/t/ufba/ajuda" tenantSlug="ufba" entries={entries} placement="sidebar" />);
    fireEvent.click(screen.getByTestId('help-context-trigger'));
    await screen.findByTestId('help-panel-steps');

    fireEvent.click(screen.getByTestId('help-panel-minimize'));
    expect(screen.getByTestId('help-panel')).not.toBeVisible();
    const aba = screen.getByTestId('help-panel-restore');
    expect(aba).toHaveTextContent('Passo a passo: Acompanhar suas inscrições');
    await waitFor(() => expect(aba).toHaveFocus());

    fireEvent.click(aba);
    expect(screen.getByTestId('help-panel')).toBeVisible();
    expect(screen.queryByTestId('help-panel-restore')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('help-panel-close')).toHaveFocus());
    expect(screen.getByTestId('help-panel-steps')).toHaveTextContent('Passo de minhas-inscricoes.');
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });
});

describe('F189 · a página inicial da central', () => {
  const participante = new Set<string>();
  const itens: HelpItem[] = [INSCRICOES, EVENTO].map((article) => ({ article, access: helpAccess(article, participante) }));

  it('mostra só os perfis do acesso da pessoa e conta o que ficou de fora', () => {
    render(<HelpHome basePath="/t/ufba/ajuda" items={itens} query="" profile={null} showAll={false} canShowAll />);
    const perfis = screen.getAllByTestId('help-profile-card').map((card) => card.getAttribute('data-profile'));
    expect(perfis).toEqual(['participante']);
    const aviso = screen.getByTestId('help-show-all');
    expect(aviso).toHaveTextContent('1 guia de outros perfis não aparece porque pede outro papel.');
    expect(within(aviso).getByRole('link', { name: 'Ver guias de outros perfis' })).toHaveAttribute('href', '/t/ufba/ajuda?todos=1');
  });

  it('com "ver todos", o guia fora do acesso aparece marcado com o papel que falta', () => {
    render(<HelpHome basePath="/t/ufba/ajuda" items={itens} query="" profile="organizador" showAll canShowAll />);
    const trilha = screen.getByTestId('help-trail');
    expect(within(trilha).getByText('Criar um evento')).toBeVisible();
    expect(within(trilha).getByTestId('help-needs-role')).toHaveTextContent(/Precisa do papel/);
  });

  it('a busca acha pelo texto sem acento e destaca o termo', () => {
    render(<HelpHome basePath="/t/ufba/ajuda" items={itens} query="inscricoes" profile={null} showAll={false} canShowAll />);
    const resultados = screen.getByTestId('help-results');
    expect(within(resultados).getByRole('heading', { level: 2 })).toHaveTextContent('1 guia para “inscricoes”');
    expect(resultados.querySelector('mark')).not.toBeNull();
  });

  it('na ajuda pública não há "ver outros perfis": não existe papel para comparar', () => {
    render(<HelpHome basePath="/ajuda" items={itens} query="" profile={null} showAll={false} canShowAll={false} />);
    expect(screen.queryByTestId('help-show-all')).toBeNull();
  });
});

describe('F189 · o corpo do guia', () => {
  it('o passo a passo sai numerado, com o número lido por leitor de tela e a captura com texto alternativo', () => {
    const { blocks } = parseHelpSource(
      ['1. Abra o [painel](/t/{tenant}/dashboard).', '   ![O menu lateral](captura:painel-menu)', '2. Clique em **Salvar**.'].join('\n'),
    );
    render(<HelpBlocks blocks={blocks} context={{ basePath: '/t/ufba/ajuda', tenantSlug: 'ufba' }} />);
    expect(screen.getByText('Passo 1:')).toHaveClass('sr-only');
    expect(screen.getByRole('link', { name: 'painel' })).toHaveAttribute('href', '/t/ufba/dashboard');
    expect(screen.getByRole('img', { name: 'O menu lateral' })).toHaveAttribute('src', '/ajuda/capturas/painel-menu.jpg');
  });
});

describe('F189 · "Isto ajudou?"', () => {
  it('manda só o guia e o voto, e agradece', async () => {
    votar.mockResolvedValue({ status: 'recorded', vote: 'sim' });
    render(<HelpFeedback slug="minhas-inscricoes" />);
    expect(screen.getByText(/não registramos quem respondeu/)).toBeVisible();
    fireEvent.click(screen.getByTestId('help-feedback-yes'));
    await waitFor(() => expect(screen.getByTestId('help-feedback-thanks')).toBeVisible());
    const enviado = votar.mock.calls[0]?.[1] as FormData;
    expect([...enviado.keys()].sort()).toEqual(['artigo', 'voto']);
    expect(enviado.get('voto')).toBe('sim');
  });

  it('"Sim" não pergunta motivo', async () => {
    votar.mockResolvedValue({ status: 'recorded', vote: 'sim' });
    render(<HelpFeedback slug="minhas-inscricoes" />);
    fireEvent.click(screen.getByTestId('help-feedback-yes'));
    await waitFor(() => expect(screen.getByTestId('help-feedback-thanks')).toBeVisible());
    expect(screen.queryByTestId('help-reason')).toBeNull();
  });

  it('"Não" oferece três motivos FECHADOS, sem campo de texto, e manda só guia e motivo', async () => {
    votar.mockResolvedValue({ status: 'recorded', vote: 'nao' });
    explicar.mockResolvedValue({ status: 'recorded' });
    render(<HelpFeedback slug="minhas-inscricoes" />);
    fireEvent.click(screen.getByTestId('help-feedback-no'));

    const motivo = await screen.findByTestId('help-reason');
    expect(within(motivo).getByRole('group', { name: 'O que faltou? (opcional)' })).toBeVisible();
    expect(within(motivo).getAllByRole('button').map((botao) => botao.textContent)).toEqual([
      'Não achei o botão ou a tela',
      'Faltou o meu caso',
      'Não funcionou como descrito',
    ]);
    expect(motivo.querySelector('textarea, input:not([type=hidden])')).toBeNull();

    fireEvent.click(screen.getByTestId('help-reason-diferente'));
    await waitFor(() => expect(screen.getByTestId('help-reason-thanks')).toBeVisible());
    const enviado = explicar.mock.calls[0]?.[1] as FormData;
    expect([...enviado.keys()].sort()).toEqual(['artigo', 'motivo']);
    expect(enviado.get('motivo')).toBe('diferente');
  });
});
