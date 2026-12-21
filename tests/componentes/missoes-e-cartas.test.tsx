/**
 * FASE 178 — missões e cartas como a pessoa as usa:
 *  • a missão em andamento diz o que fazer, até quando, o que dá, e tem um botão que
 *    leva até onde a ação acontece; completa, o botão vira "Resgatar";
 *  • a prévia da carta acompanha o formulário enquanto o organizador digita, com a
 *    frase "como ganhar" e a regra de distribuição que o álbum e o catálogo mostram.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  usePathname: () => '/t/ufba/conquistas',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('@/components/gamification/celebration', () => ({ celebrate: vi.fn() }));

import { MissionList, type MissionItem } from '@/components/gamification/mission-list';
import { CardFormFields } from '@/components/gamification/card-form-fields';

const PALETA = { primary: '#7c3aed', secondary: '#3b0764', glow: '#c084fc', text: '#faf5ff' };

function missao(parcial: Partial<MissionItem>): MissionItem {
  return {
    taskDefinitionId: 'm1',
    name: 'Três presenças',
    description: null,
    kindLabel: 'Única',
    triggerLabel: 'Participe de 3 atividades',
    xpReward: 50,
    rewardCardSlug: 'veterano',
    rewardCard: { name: 'Veterano do Evento', rarity: 'RARE', palette: PALETA },
    destination: { label: 'Ver minha agenda', href: '/t/ufba/minha-agenda' },
    deadlineLabel: 'Até 12/12/2026, 23:59',
    progress: 1,
    target: 3,
    ratio: 1 / 3,
    status: 'IN_PROGRESS',
    claimable: false,
    statusLabel: 'Em andamento',
    ...parcial,
  };
}

const naoResgata = vi.fn(async () => ({ ok: true as const, message: 'ok' }));

describe('F178 · missão com caminho, prazo e prêmio', () => {
  it('em andamento: instrução, prazo, carta pelo nome e o botão para ir fazer', () => {
    render(<MissionList missions={[missao({})]} tenantSlug="ufba" action={naoResgata} />);

    expect(screen.getByTestId('mission-instruction-m1')).toHaveTextContent('Participe de 3 atividades');
    expect(screen.getByTestId('mission-deadline-m1')).toHaveTextContent('Até 12/12/2026, 23:59');
    expect(screen.getByTestId('mission-reward-card-m1')).toHaveTextContent('+ carta Veterano do Evento');
    expect(screen.getByTestId('mission-count-m1')).toHaveTextContent('1 de 3');

    const ir = screen.getByRole('link', { name: /Ver minha agenda/ });
    expect(ir).toHaveAttribute('href', '/t/ufba/minha-agenda');
  });

  it('completa: some o "ir fazer" e aparece o resgate', () => {
    render(
      <MissionList
        missions={[missao({ status: 'COMPLETED', claimable: true, progress: 3, ratio: 1, statusLabel: 'Concluída' })]}
        tenantSlug="ufba"
        action={naoResgata}
      />,
    );

    expect(screen.queryByRole('link', { name: /Ver minha agenda/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Resgatar' })).toBeInTheDocument();
  });

  it('sem tela para a ação, não há botão — e sem prazo, não há prazo', () => {
    render(
      <MissionList missions={[missao({ destination: null, deadlineLabel: null })]} tenantSlug="ufba" action={naoResgata} />,
    );
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByTestId('mission-deadline-m1')).toBeNull();
  });
});

describe('F194 · as missões respondem "o que eu faço agora?"', () => {
  it('agrupa pela situação, na ordem da ação, com as concluídas recolhidas', () => {
    render(
      <MissionList
        tenantSlug="ufba"
        action={naoResgata}
        missions={[
          missao({ taskDefinitionId: 'feita', status: 'CLAIMED', progress: 3, ratio: 1, statusLabel: 'Resgatada' }),
          missao({ taskDefinitionId: 'nova', status: 'NOT_STARTED', progress: 0, ratio: 0 }),
          missao({ taskDefinitionId: 'pronta', status: 'COMPLETED', progress: 3, ratio: 1, claimable: true }),
          missao({ taskDefinitionId: 'andando' }),
        ]}
      />,
    );

    const secoes = screen.getAllByTestId(/^mission-section-/).map((el) => el.getAttribute('data-testid'));
    expect(secoes).toEqual([
      'mission-section-READY',
      'mission-section-IN_PROGRESS',
      'mission-section-AVAILABLE',
      'mission-section-DONE',
    ]);
    expect(within(screen.getByTestId('mission-section-READY')).getByRole('button', { name: 'Resgatar' })).toBeInTheDocument();

    const concluidas = screen.getByTestId('mission-section-DONE') as HTMLDetailsElement;
    expect(concluidas.tagName).toBe('DETAILS');
    expect(concluidas.open).toBe(false);
    expect(within(concluidas).getByTestId('mission-status-feita')).toHaveTextContent('Resgatada');
  });

  it('missão que não começou: sem "0 de 1", sem barra vazia e sem "Não iniciada"', () => {
    render(
      <MissionList
        tenantSlug="ufba"
        action={naoResgata}
        missions={[missao({ status: 'NOT_STARTED', progress: 0, target: 1, ratio: 0, statusLabel: 'Não iniciada' })]}
      />,
    );
    expect(screen.queryByTestId('mission-count-m1')).toBeNull();
    expect(screen.queryByText('Não iniciada')).toBeNull();
    expect(screen.getByTestId('mission-m1').querySelector('.h-1\\.5')).toBeNull();
  });

  it('a descrição que já contém a instrução não é repetida; o tipo vira selo', () => {
    render(
      <MissionList
        tenantSlug="ufba"
        action={naoResgata}
        missions={[
          missao({
            description: 'Faça o credenciamento no evento.',
            triggerLabel: 'Faça o credenciamento no evento',
            kindLabel: 'Única',
          }),
        ]}
      />,
    );
    expect(screen.getAllByText(/Faça o credenciamento no evento/)).toHaveLength(1);
    expect(screen.queryByTestId('mission-instruction-m1')).toBeNull();
    expect(screen.getByTestId('mission-kind-m1')).toHaveTextContent('Única');
  });
});

describe('F178 · prévia da carta enquanto se edita', () => {
  function abrirFormulario() {
    render(
      <form>
        <CardFormFields eventOptions={[{ value: '', label: 'Qualquer evento' }]} />
      </form>,
    );
    return screen.getByTestId('card-live-preview');
  }

  it('o nome digitado aparece na carta da prévia', () => {
    const previa = abrirFormulario();
    fireEvent.input(screen.getByLabelText('Nome'), { target: { value: 'Guardião do Método' } });
    expect(previa).toHaveTextContent('Guardião do Método');
  });

  it('a meta de XP vira a frase do álbum, e "uma por pessoa" com tiragem vira "as N primeiras"', () => {
    const previa = abrirFormulario();

    fireEvent.change(screen.getByLabelText('Gatilho'), { target: { value: 'XP_THRESHOLD' } });
    fireEvent.input(screen.getByLabelText('Meta de XP'), { target: { value: '1000' } });
    expect(screen.getByTestId('card-preview-how-to')).toHaveTextContent('1000');

    fireEvent.change(screen.getByLabelText('Quem pode ganhar'), { target: { value: 'ONCE' } });
    fireEvent.input(screen.getByLabelText('Tiragem (0 = ilimitada)'), { target: { value: '10' } });
    fireEvent.input(screen.getByLabelText('Chance de cair (%)'), { target: { value: '40' } });
    expect(screen.getByTestId('card-preview-rules')).toHaveTextContent(
      'cai em 40% das vezes · só as 10 primeiras pessoas',
    );
    expect(previa).toBeInTheDocument();
  });

  it('o identificador acompanha o nome até alguém escrever nele', () => {
    abrirFormulario();
    const nome = screen.getByLabelText('Nome');
    const slug = screen.getByLabelText('Identificador') as HTMLInputElement;

    fireEvent.change(nome, { target: { value: 'Guardião do Método' } });
    expect(slug.value).toBe('guardiao-do-metodo');

    fireEvent.change(slug, { target: { value: 'guardiao' } });
    fireEvent.change(nome, { target: { value: 'Outro nome' } });
    expect(slug.value).toBe('guardiao');
  });

  it('a prévia mostra o efeito, a imagem, o verso e a variante foil', () => {
    const previa = abrirFormulario();
    const palco = () => within(previa).getByTestId('holo-card-Sua carta');

    fireEvent.click(screen.getByRole('radio', { name: 'Holográfica' }));
    expect(palco()).toHaveAttribute('data-holo', 'on');

    fireEvent.click(screen.getByRole('radio', { name: 'Faíscas' }));
    expect(palco()).toHaveAttribute('data-holo', 'off');
    expect(palco().querySelector('.ef-holo-particles-sparkle')).not.toBeNull();

    fireEvent.change(screen.getByLabelText('Endereço: Arte da carta'), { target: { value: 'https://a.test/arte.png' } });
    expect(palco().querySelector('.koveno-card-art-image')?.getAttribute('style')).toContain('https://a.test/arte.png');

    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Motivo da carta' } });
    expect(within(previa).getByTestId('card-back-Sua carta')).toHaveTextContent('Motivo da carta');

    fireEvent.click(screen.getByTestId('card-preview-foil'));
    expect(palco()).toHaveAttribute('data-foil', 'on');
  });

  it('limpar o formulário limpa também a imagem e o identificador', () => {
    abrirFormulario();
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Carta A' } });
    fireEvent.change(screen.getByLabelText('Endereço: Arte da carta'), { target: { value: 'https://a.test/a.png' } });

    fireEvent.reset(document.querySelector('form')!);
    expect(screen.getByLabelText('Identificador')).toHaveValue('');
    expect(screen.getByTestId('card-image-CARD_ART-value')).toHaveValue('');
  });

  it('o gatilho aparece pelo nome do catálogo, sem nome interno', () => {
    abrirFormulario();
    const opcoes = Array.from((screen.getByLabelText('Gatilho') as HTMLSelectElement).options).map((o) => o.text);
    expect(opcoes[0]).toBe('Inscrição confirmada');
    expect(opcoes).toContain('Meta de XP');
    for (const texto of opcoes) expect(texto).not.toMatch(/[A-Z]{2,}_[A-Z]/);
  });
});
