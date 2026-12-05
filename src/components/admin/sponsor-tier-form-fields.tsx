'use client';

import { useState } from 'react';

import {
  MAX_SPONSORS_PER_TIER,
  MAX_TIER_BENEFITS,
  SPONSOR_TIER_KEYS,
  SPONSOR_TIER_LABELS,
  formatCentsForInput,
  formatTierPrice,
  parseBenefits,
  parseReaisToCents,
  sponsorCurrencyOptions,
  sponsorTierCategoryDefaults,
  sponsorTierTint,
  type SponsorLogoScale,
  type SponsorTierKey,
} from '@/domain/events/sponsor-rules';
import { Field, SelectField, TextareaField } from '@/components/admin/admin-form';
import { SponsorTierStyleFields } from '@/components/admin/sponsor-tier-style';

const TIER_OPTIONS = SPONSOR_TIER_KEYS.map((key) => ({ value: key, label: SPONSOR_TIER_LABELS[key] }));

export interface SponsorTierFormValues {
  key: SponsorTierKey;
  name: string;
  rank: number;
  maxSponsors: number;
  priceCents: number;
  currency: string;
  description: string | null;
  color: string | null;
  logoScale: SponsorLogoScale;
  benefits: readonly string[];
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  OS CAMPOS DA COTA — UM LUGAR SÓ PARA CRIAR E EDITAR
 *
 *  As duas telas tinham cada uma a sua cópia, e já divergiam: a ordem de exibição
 *  tinha dica só na criação, a descrição ocupava a linha toda numa e meia coluna na
 *  outra. Pior: os benefícios ("um por linha") eram um `<input>`, que DESCARTA a
 *  quebra de linha — editar uma cota com três benefícios e salvar gravava um só.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A CATEGORIA SUGERE, MAS NÃO PASSA POR CIMA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Escolher "Ouro" preenche nome, ordem e cor — só nos campos que a pessoa ainda
 *  não mexeu (vazios ou com a sugestão da categoria anterior). Quem digitou
 *  "Ouro Plus" não perde o nome ao trocar a categoria. Na EDIÇÃO a categoria não
 *  sugere nada: a cota já existe e cada valor ali é uma decisão.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export function SponsorTierFormFields({
  initial,
  mode,
  testPrefix,
}: {
  initial: SponsorTierFormValues;
  mode: 'create' | 'edit';
  testPrefix: string;
}) {
  const [key, setKey] = useState<SponsorTierKey>(initial.key);
  const [name, setName] = useState(initial.name);
  const [rank, setRank] = useState(String(initial.rank));
  const [color, setColor] = useState(initial.color ?? '');
  const [price, setPrice] = useState(formatCentsForInput(initial.priceCents));
  const [currency, setCurrency] = useState(initial.currency || 'BRL');
  const [benefits, setBenefits] = useState(initial.benefits.join('\n'));

  function chooseCategory(next: SponsorTierKey) {
    const before = sponsorTierCategoryDefaults(key);
    const after = sponsorTierCategoryDefaults(next);
    setKey(next);
    if (mode !== 'create') return;
    if (name.trim() === '' || name === before.name) setName(after.name);
    if (rank === '' || rank === String(before.rank) || rank === '0') setRank(String(after.rank));
    if (color === '' || color === before.color) setColor(after.color);
  }

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label="Categoria"
          name="key"
          options={TIER_OPTIONS}
          value={key}
          onChange={(event) => chooseCategory(event.target.value as SponsorTierKey)}
          hint={mode === 'create' ? 'Escolher uma categoria sugere nome, ordem e cor.' : undefined}
        />
        <Field
          label="Nome da cota"
          name="name"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Diamante"
        />
        <Field
          label="Ordem de exibição"
          name="rank"
          type="number"
          min={0}
          max={1000}
          value={rank}
          onChange={(event) => setRank(event.target.value)}
          hint="Menor aparece primeiro na página do evento"
        />
        <Field
          label="Limite de patrocinadores"
          name="maxSponsors"
          type="number"
          min={0}
          max={MAX_SPONSORS_PER_TIER}
          defaultValue={initial.maxSponsors}
          hint="0 = ilimitado"
        />
        <Field
          label="Valor comercial"
          name="priceReais"
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          placeholder="15.000,00"
          hint="Na moeda ao lado. Vazio = sob consulta."
        />
        <SelectField
          label="Moeda"
          name="currency"
          options={sponsorCurrencyOptions(initial.currency)}
          value={currency}
          onChange={(event) => setCurrency(event.target.value)}
        />
      </div>

      <TextareaField
        label="Descrição"
        name="description"
        defaultValue={initial.description}
        placeholder="Cota principal com destaque na abertura e no site"
        rows={2}
        maxLength={400}
        hint="Até 400 caracteres."
      />

      <SponsorTierStyleFields
        color={color}
        onColorChange={setColor}
        logoScale={initial.logoScale}
        testPrefix={testPrefix}
      />

      <TextareaField
        label="Benefícios (um por linha)"
        name="benefits"
        defaultValue={initial.benefits.join('\n')}
        onChange={(event) => setBenefits(event.target.value)}
        placeholder={'Logo no site\nEstande de 9 m²\nPalestra de 10 minutos'}
        rows={5}
        hint={`Cada linha é um benefício — até ${MAX_TIER_BENEFITS}, com até 160 caracteres cada. Aparecem na lista de cotas e no mídia kit do patrocinador, não na página do evento.`}
      />

      <TierOfferPreview
        name={name}
        color={color}
        price={price}
        currency={currency}
        benefits={benefits}
        testId={`${testPrefix}-offer-preview`}
      />
    </>
  );
}

/**
 * A cota como quem negocia a vê: nome, valor e benefícios — o que a lista de cotas e
 * o mídia kit mostram. Fica SEPARADA da prévia do cartão de cima porque a página do
 * evento mostra só a logo: pôr os benefícios naquele cartão prometeria ao organizador
 * algo que o visitante nunca vê.
 */
function TierOfferPreview({
  name,
  color,
  price,
  currency,
  benefits,
  testId,
}: {
  name: string;
  color: string;
  price: string;
  currency: string;
  benefits: string;
  testId: string;
}) {
  const tint = sponsorTierTint(color);
  const parsedPrice = parseReaisToCents(price);
  const items = parseBenefits(benefits);

  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium text-foreground">Prévia da oferta (lista de cotas e mídia kit)</span>
      <div
        className="space-y-2 rounded-lg border border-border p-4"
        style={tint ? { backgroundColor: tint.surface, borderColor: tint.border } : undefined}
        data-testid={testId}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold text-foreground">{name.trim() || 'Nome da cota'}</p>
          <p className="text-sm text-foreground" data-testid={`${testId}-price`}>
            {parsedPrice.ok ? formatTierPrice(parsedPrice.cents, currency) : 'valor inválido'}
          </p>
        </div>
        {items.length > 0 ? (
          <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground" data-testid={`${testId}-benefits`}>
            {items.map((item, index) => (
              <li key={`${index}-${item}`}>{item}</li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">Nenhum benefício ainda: escreva um por linha acima.</p>
        )}
      </div>
    </div>
  );
}
