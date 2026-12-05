/**
 * O formulário da cota de patrocínio, usado como a pessoa usa: os benefícios são
 * texto de VÁRIAS linhas (o `<input>` antigo juntava tudo numa só ao editar), a
 * categoria sugere nome/ordem/cor sem passar por cima do que foi digitado, e a cor
 * tem o seletor visual.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SponsorTierFormFields, type SponsorTierFormValues } from '@/components/admin/sponsor-tier-form-fields';
import {
  formatTierPrice,
  parseBenefits,
  parseReaisToCents,
  sponsorCurrencyOptions,
  sponsorTierCategoryDefaults,
} from '@/domain/events/sponsor-rules';

const VAZIA: SponsorTierFormValues = {
  key: 'CUSTOM',
  name: '',
  rank: 0,
  maxSponsors: 0,
  priceCents: 0,
  currency: 'BRL',
  description: null,
  color: null,
  logoScale: 'MEDIUM',
  benefits: [],
};

function montar(initial: SponsorTierFormValues, mode: 'create' | 'edit') {
  const { container } = render(
    <form>
      <SponsorTierFormFields initial={initial} mode={mode} testPrefix="t" />
    </form>,
  );
  return () => new FormData(container.querySelector('form')!);
}

describe('formulário da cota', () => {
  it('editar e salvar mantém um benefício por linha', () => {
    const dados = montar({ ...VAZIA, benefits: ['Logo no site', 'Estande de 9 m²', 'Palestra'] }, 'edit');
    const campo = screen.getByLabelText('Benefícios (um por linha)');
    expect(campo.tagName).toBe('TEXTAREA');
    expect(parseBenefits(String(dados().get('benefits')))).toEqual(['Logo no site', 'Estande de 9 m²', 'Palestra']);
  });

  it('na criação, a categoria sugere nome, ordem e cor', () => {
    const dados = montar(VAZIA, 'create');
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: 'GOLD' } });
    expect(dados().get('name')).toBe('Ouro');
    expect(dados().get('rank')).toBe('10');
    expect(dados().get('color')).toBe(sponsorTierCategoryDefaults('GOLD').color);
    /** Trocar de novo acompanha, porque nada foi digitado. */
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: 'SILVER' } });
    expect(dados().get('name')).toBe('Prata');
    expect(dados().get('rank')).toBe('20');
  });

  it('a categoria não apaga o nome que a pessoa digitou', () => {
    const dados = montar(VAZIA, 'create');
    fireEvent.change(screen.getByLabelText('Nome da cota'), { target: { value: 'Ouro Plus' } });
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: 'GOLD' } });
    expect(dados().get('name')).toBe('Ouro Plus');
    expect(dados().get('rank')).toBe('10');
  });

  it('na edição, a categoria não sugere nada', () => {
    const dados = montar({ ...VAZIA, key: 'GOLD', name: 'Ouro', rank: 3, color: '#123456' }, 'edit');
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: 'SILVER' } });
    expect(dados().get('name')).toBe('Ouro');
    expect(dados().get('rank')).toBe('3');
    expect(dados().get('color')).toBe('#123456');
  });

  it('a cor da cota tem o seletor visual, e ele preenche o campo enviado', () => {
    const dados = montar(VAZIA, 'create');
    fireEvent.change(screen.getByTestId('t-picker'), { target: { value: '#abcdef' } });
    expect(dados().get('color')).toBe('#abcdef');
    fireEvent.click(screen.getByTestId('t-color-clear'));
    expect(dados().get('color')).toBe('');
  });

  it('o valor gravado volta no formato brasileiro', () => {
    montar({ ...VAZIA, priceCents: 1_500_000 }, 'edit');
    expect(screen.getByLabelText('Valor comercial')).toHaveValue('15.000,00');
  });
});

describe('moeda e prévia da oferta', () => {
  it('a moeda é uma lista, e uma moeda gravada fora dela continua na lista', () => {
    montar({ ...VAZIA, currency: 'GBP' }, 'edit');
    const moeda = screen.getByLabelText('Moeda');
    expect(moeda.tagName).toBe('SELECT');
    expect(moeda).toHaveValue('GBP');
    expect(sponsorCurrencyOptions('brl').map((o) => o.value)).toEqual(['BRL', 'USD', 'EUR']);
  });

  it('a prévia mostra nome, valor na moeda escolhida e um benefício por linha', () => {
    montar({ ...VAZIA, name: 'Ouro', priceCents: 1_500_000 }, 'edit');
    const previa = screen.getByTestId('t-offer-preview');
    expect(previa).toHaveTextContent('Ouro');
    expect(screen.getByTestId('t-offer-preview-price').textContent).toBe(formatTierPrice(1_500_000, 'BRL'));

    fireEvent.change(screen.getByLabelText('Moeda'), { target: { value: 'USD' } });
    expect(screen.getByTestId('t-offer-preview-price').textContent).toBe(formatTierPrice(1_500_000, 'USD'));

    fireEvent.change(screen.getByLabelText('Benefícios (um por linha)'), {
      target: { value: 'Logo no site\n\n- Estande de 9 m²' },
    });
    const itens = screen.getByTestId('t-offer-preview-benefits').querySelectorAll('li');
    expect([...itens].map((li) => li.textContent)).toEqual(['Logo no site', 'Estande de 9 m²']);

    fireEvent.change(screen.getByLabelText('Valor comercial'), { target: { value: 'quinze mil' } });
    expect(screen.getByTestId('t-offer-preview-price')).toHaveTextContent('valor inválido');
  });

  it('o valor sai na moeda da cota, não sempre em reais', () => {
    expect(formatTierPrice(500_000, 'USD')).toMatch(/US\$/);
    expect(formatTierPrice(500_000, 'BRL')).toMatch(/R\$/);
    expect(formatTierPrice(0, 'EUR')).toBe('Sob consulta');
    expect(formatTierPrice(500_000, 'XYZ1')).toContain('XYZ1');
  });
});

describe('valor em reais', () => {
  it.each([
    ['', 0],
    ['15000,00', 1_500_000],
    ['15.000,00', 1_500_000],
    ['15.000', 1_500_000],
    ['1.000.000', 100_000_000],
    ['R$ 99,9', 9_990],
    ['15000.5', 1_500_050],
    ['15000', 1_500_000],
  ])('%s → %i centavos', (texto, centavos) => {
    expect(parseReaisToCents(texto)).toEqual({ ok: true, cents: centavos });
  });

  it('acima do teto é recusado, não truncado', () => {
    expect(parseReaisToCents('1.250.000').ok).toBe(false);
  });

  it.each(['quinze mil', '15,000.00', '1.5.0', '-10', '15,123'])('"%s" é recusado com o motivo', (texto) => {
    const lido = parseReaisToCents(texto, 'Valor do contrato');
    expect(lido.ok).toBe(false);
    if (!lido.ok) expect(lido.message).toMatch(/^Valor do contrato/);
  });
});
