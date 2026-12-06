/**
 * FASE 183 — o cadastro do evento como quem organiza o vê (ADR-646/648).
 *
 *  • o template vem PRIMEIRO, os campos do evento no meio e "Ajustar módulos"
 *    recolhido no fim: os dois seletores (perfil × template) viraram um só;
 *  • a criação não pergunta a situação — o evento nasce rascunho;
 *  • o fuso é uma LISTA com o nome da cidade, e o identificador fica em "Avançado".
 */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { EventCreateFields } from '@/components/admin/event-create-fields';
import { EventModulesCreateFields } from '@/components/admin/event-modules-fields';

function Cadastro() {
  return (
    <form data-testid="create-event">
      <EventModulesCreateFields>
        <EventCreateFields
          defaultStartLocal="2027-05-10T09:00"
          defaultEndLocal="2027-05-12T18:00"
          defaultTimeZone="America/Bahia"
        />
      </EventModulesCreateFields>
    </form>
  );
}

describe('F183 · cadastro do evento', () => {
  it('template primeiro, campos do evento depois e módulos recolhidos no fim', () => {
    render(<Cadastro />);
    const templates = screen.getByTestId('event-create-templates');
    const titulo = screen.getByLabelText('Título');
    const ajustar = screen.getByTestId('event-create-modules-adjust');

    const DEPOIS = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(templates.compareDocumentPosition(titulo) & DEPOIS).toBeTruthy();
    expect(titulo.compareDocumentPosition(ajustar) & DEPOIS).toBeTruthy();
    expect(ajustar.tagName).toBe('DETAILS');
    expect(ajustar).not.toHaveAttribute('open');
    expect(within(templates).getByText('1. Comece por um template')).toBeInTheDocument();
    /** O seletor de "perfis prontos" da F158 saiu: um só jeito de escolher o porte. */
    expect(screen.queryByText(/Perfis prontos/)).not.toBeInTheDocument();
  });

  it('a criação não pergunta a situação', () => {
    render(<Cadastro />);
    expect(screen.queryByLabelText('Situação')).not.toBeInTheDocument();
    expect(document.querySelector('[name="status"]')).toBeNull();
  });

  it('o fuso é uma lista com o nome da cidade, já no fuso da instituição', () => {
    render(<Cadastro />);
    const fuso = screen.getByLabelText('Fuso horário') as HTMLSelectElement;
    expect(fuso.tagName).toBe('SELECT');
    expect(fuso.value).toBe('America/Bahia');
    expect(within(fuso).getByRole('option', { name: 'Salvador, Bahia (UTC−3)' })).toBeInTheDocument();
  });

  it('o identificador da URL fica em "Avançado", junto com o fuso', () => {
    render(<Cadastro />);
    const identificador = screen.getByLabelText('Identificador (URL)');
    const avancado = identificador.closest('details');
    expect(avancado).not.toBeNull();
    expect(within(avancado!).getByLabelText('Fuso horário')).toBeInTheDocument();
  });
});
