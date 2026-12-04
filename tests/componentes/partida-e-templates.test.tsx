/**
 * FASE 176 — o guia "Coloque seu evento no ar em 4 passos" e a escolha de template
 * no cadastro do evento, usados pela tela.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/app/actions/event-lifecycle-actions', () => ({
  openEventRegistrationAction: vi.fn(async () => ({ ok: true, message: 'Inscrições abertas.' })),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/t/ufba/administracao/eventos/e1',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

import { EventLaunchGuide } from '@/components/admin/event-launch-guide';
import { EventModulesCreateFields } from '@/components/admin/event-modules-fields';
import { eventLaunchPath, type EventLaunchStepId } from '@/domain/events/event-launch-path';

const HREFS: Record<EventLaunchStepId, string> = {
  'dados-e-prazos': '/t/ufba/administracao/eventos/e1/dados',
  programacao: '/t/ufba/administracao/eventos/e1/programacao',
  'pagina-no-ar': '/t/ufba/administracao/eventos/e1/pagina',
  'abrir-inscricoes': '/t/ufba/administracao/eventos/e1/dados',
};

describe('F176 · guia de partida', () => {
  it('a barra diz quantos passos foram dados, e o próximo passo é o destacado', () => {
    const path = eventLaunchPath({ registrationHasDeadline: true, activityCount: 0, pagePublished: false, status: 'DRAFT' });
    render(<EventLaunchGuide path={path} hrefs={HREFS} quickOpen={null} />);

    expect(screen.getByRole('heading', { name: 'Coloque seu evento no ar em 4 passos' })).toBeInTheDocument();
    const barra = screen.getByRole('progressbar', { name: 'Passos de partida' });
    expect(barra).toHaveAttribute('aria-valuenow', '1');
    expect(barra).toHaveAttribute('aria-valuetext', '1 de 4 passos');

    const passos = within(screen.getByRole('list')).getAllByRole('link');
    expect(passos.map((link) => link.getAttribute('href'))).toEqual(Object.values(HREFS));
    expect(screen.getByTestId('event-launch-path-step-programacao')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByTestId('event-launch-path-step-programacao')).toHaveTextContent('Continuar');
    expect(screen.getByTestId('event-launch-path-step-dados-e-prazos')).not.toHaveAttribute('aria-current');
    expect(screen.queryByRole('button', { name: 'Abrir inscrições agora' })).not.toBeInTheDocument();
  });

  it('com os três primeiros passos dados, o último vira botão', () => {
    const path = eventLaunchPath({ registrationHasDeadline: true, activityCount: 2, pagePublished: true, status: 'DRAFT' });
    render(<EventLaunchGuide path={path} hrefs={HREFS} quickOpen={{ tenantSlug: 'ufba', eventId: 'e1' }} />);

    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '3');
    expect(screen.getByTestId('event-launch-path-step-abrir-inscricoes')).toHaveAttribute('aria-current', 'step');
    const botao = screen.getByRole('button', { name: 'Abrir inscrições agora' });
    const formulario = botao.closest('form')!;
    expect(within(formulario).getByDisplayValue('e1')).toHaveAttribute('name', 'eventId');
  });
});

describe('F176 · template no cadastro do evento', () => {
  const modulo = (chave: string) => screen.getByTestId(`event-create-module-${chave}`) as HTMLInputElement;
  const oculto = (chave: string, container: HTMLElement) =>
    container.querySelector<HTMLInputElement>(`input[type="hidden"][name="module_${chave}"]`)!.value;

  it('começa em branco; escolher um template pré-marca os módulos dele', () => {
    const { container } = render(<EventModulesCreateFields />);

    expect(screen.getByRole('radio', { name: /Em branco/ })).toBeChecked();
    expect(modulo('scientific')).toBeChecked();

    fireEvent.click(screen.getByRole('radio', { name: /Workshop Rápido/ }));

    expect(screen.getByRole('radio', { name: /Workshop Rápido/ })).toBeChecked();
    expect(modulo('scientific')).not.toBeChecked();
    expect(modulo('sponsors')).not.toBeChecked();
    expect(modulo('survey')).toBeChecked();
    /** O que vai para o servidor é o estado marcado — o rádio leva o template. */
    expect(oculto('scientific', container)).toBe('false');
    expect((screen.getByRole('radio', { name: /Workshop Rápido/ }) as HTMLInputElement).value).toBe('WORKSHOP_RAPIDO');
  });

  it('a pessoa ainda pode mudar um módulo depois de escolher o template', () => {
    const { container } = render(<EventModulesCreateFields />);

    fireEvent.click(screen.getByRole('radio', { name: /Semana Acadêmica/ }));
    expect(modulo('raffles')).toBeChecked();

    fireEvent.click(modulo('raffles'));

    expect(modulo('raffles')).not.toBeChecked();
    expect(oculto('raffles', container)).toBe('false');
    expect(screen.getByRole('radio', { name: /Semana Acadêmica/ })).toBeChecked();
  });
});
