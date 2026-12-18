import { RARITY_LABELS, cardPaletteSuggestions, resolveArt, resolvePalette } from '@/domain/gamification/card-rules';
import { CARD_RARITIES } from '@/domain/gamification/types';
import { CARD_TRIGGER_ORDER, factForCardTrigger } from '@/domain/gamification/gamification-facts';
import {
  CARD_DISTRIBUTION_LABELS,
  distributionFromRules,
  parseCardDropRules,
  type CardDistribution,
} from '@/domain/gamification/card-distribution-rules';
import type { AdminCardRow } from '@/lib/admin/gamification-admin-service';
import { CheckboxField, Field, SelectField } from '@/components/admin/admin-form';
import { CardLivePreview } from '@/components/gamification/card-live-preview';
import {
  AdvancedFields,
  CardIdentityFields,
  CardImageField,
  CountedTextarea,
  type CardUploadActions,
} from '@/components/gamification/card-form-controls';
import {
  CARD_EFFECTS,
  CARD_EFFECT_HINTS,
  CARD_EFFECT_LABELS,
  CARD_INTENSITIES,
  CARD_INTENSITY_LABELS,
  effectFromArt,
  intensityFromSheen,
} from '@/domain/gamification/card-effect';
import { ColorField } from '@/components/ui';

export const RARITY_OPTIONS = CARD_RARITIES.map((rarity) => ({
  value: rarity,
  label: RARITY_LABELS[rarity],
}));

/**
 * Os gatilhos da carta, com o nome e na ordem do catálogo de fatos (FASE 178 ·
 * ADR-624). Havia aqui um mapa próprio — "Limiar de XP", "Concessão manual" — que
 * divergia do formulário de missão e do álbum; o nome agora vem de um lugar só, e um
 * gatilho novo sem fato no catálogo não aparece (o teste do catálogo o acusa).
 */
export function cardTriggerLabel(trigger: string): string {
  return factForCardTrigger(trigger)?.label ?? trigger;
}

export const TRIGGER_OPTIONS = CARD_TRIGGER_ORDER.map((trigger) => ({
  value: trigger,
  label: cardTriggerLabel(trigger),
}));

const DISTRIBUTION_OPTIONS = (Object.keys(CARD_DISTRIBUTION_LABELS) as CardDistribution[]).map((value) => ({
  value,
  label: CARD_DISTRIBUTION_LABELS[value],
}));

const INTENSITY_OPTIONS = CARD_INTENSITIES.map((value) => ({ value, label: CARD_INTENSITY_LABELS[value] }));

/** Limites de LEITURA: no verso da carta, mais que isto não cabe sem cortar. */
const DESCRIPTION_LENGTH = 140;
const LORE_LENGTH = 200;

function SectionTitle({ title, description }: { title: string; description: string }) {
  return (
    <div className="border-b border-border pb-2">
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      <p className="text-xs text-muted-foreground">{description}</p>
    </div>
  );
}

/**
 * Os campos da carta, em UM lugar só (FASE 43 · FASE 95) — criação e edição usam o
 * mesmo. Duplicar faria a edição esquecida APAGAR o campo novo: o serviço grava o que
 * recebe.
 *
 * A ordem é a das decisões: o que a carta É, como se GANHA, como ela APARECE. O que
 * quase ninguém muda fica em "Regras avançadas", que já abre quando a carta tem algo
 * diferente do padrão. Cada opção de aparência existe na web E no app.
 */
export function CardFormFields({
  triggerOptions = TRIGGER_OPTIONS,
  eventOptions,
  card,
  artOptions = [],
  tenantSlug = '',
  upload,
}: {
  triggerOptions?: { value: string; label: string }[];
  eventOptions: { value: string; label: string }[];
  card?: AdminCardRow;
  artOptions?: { value: string; label: string }[];
  tenantSlug?: string;
  /** Sem as ações (vitrine, teste), a imagem só vem do acervo ou de um endereço. */
  upload?: CardUploadActions;
}) {
  const palette = card ? resolvePalette(card.palette, card.rarity) : null;
  const art = resolveArt(card?.art);
  const effect = effectFromArt(art);
  const condition = (card?.triggerCondition ?? {}) as Record<string, unknown>;
  const conditionNumber = (key: string) =>
    typeof condition[key] === 'number' ? (condition[key] as number) : undefined;
  const dropRules = parseCardDropRules(card?.triggerCondition);
  const { distribution, perUserMax } = distributionFromRules(dropRules);
  const hasAdvanced = card
    ? card.levelRequired > 1 ||
      card.dropWeight !== 100 ||
      card.maxSupply > 0 ||
      dropRules.chancePercent !== 100 ||
      distribution !== distributionFromRules(parseCardDropRules(null)).distribution
    : false;

  return (
    <div className="card-form grid gap-6 lg:grid-cols-[1fr_15rem]">
      <div className="min-w-0 space-y-8">
        <section className="space-y-4">
          <SectionTitle title="Nome e textos" description="O que a pessoa lê na carta." />
          <CardIdentityFields name={card?.name} slug={card?.slug} />
          <div className="grid gap-4 sm:grid-cols-2">
            <CountedTextarea
              label="Descrição"
              name="description"
              placeholder="Concedida por concluir um parecer"
              defaultValue={card?.description}
              hint="O motivo da carta. Aparece no verso, em “Sobre a carta”."
              maxLength={DESCRIPTION_LENGTH}
            />
            <CountedTextarea
              label="História (lore)"
              name="lore"
              placeholder="O trabalho invisível que sustenta a ciência"
              defaultValue={card?.lore}
              hint="Opcional. Uma frase de efeito, em itálico no verso."
              maxLength={LORE_LENGTH}
            />
          </div>
        </section>

        <section className="space-y-4">
          <SectionTitle title="Como se ganha" description="O que a pessoa faz para receber a carta." />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Gatilho"
              name="trigger"
              options={triggerOptions}
              defaultValue={card?.trigger ?? 'CHECKIN'}
              hint="O fato que dá a carta."
            />
            <SelectField
              label="Raridade"
              name="rarity"
              options={RARITY_OPTIONS}
              defaultValue={card?.rarity ?? 'COMMON'}
              hint="Define a moldura e o brilho da carta."
            />
            <SelectField label="Evento" name="eventId" options={eventOptions} defaultValue={card?.eventId ?? ''} />
            <div data-card-field="threshold">
              <Field
                label="Meta de XP"
                name="conditionThreshold"
                type="number"
                min={1}
                defaultValue={conditionNumber('threshold')}
                hint="A carta vem quando a pessoa passa deste total de XP."
              />
            </div>
            <div data-card-field="streak">
              <Field
                label="Dias seguidos"
                name="conditionStreak"
                type="number"
                min={2}
                defaultValue={conditionNumber('streak')}
                hint="A carta vem ao completar esta ofensiva."
              />
            </div>
            <div data-card-field="level">
              <Field
                label="Ao chegar no nível"
                name="conditionLevel"
                type="number"
                min={2}
                defaultValue={conditionNumber('level')}
                hint="Em branco: em qualquer subida de nível."
              />
            </div>
          </div>

          <AdvancedFields
            title="Regras avançadas"
            description="Chance, limite por pessoa, tiragem e nível. O padrão é sem limite."
            defaultOpen={hasAdvanced}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Quem pode ganhar"
                name="distribution"
                options={DISTRIBUTION_OPTIONS}
                defaultValue={distribution}
              />
              <div data-card-field="per-user-max">
                <Field
                  label="Máximo de cópias por pessoa"
                  name="perUserMax"
                  type="number"
                  min={2}
                  defaultValue={perUserMax ?? undefined}
                />
              </div>
              <Field
                label="Chance de cair (%)"
                name="dropChance"
                type="number"
                min={1}
                max={100}
                defaultValue={dropRules.chancePercent}
                hint="100 = sempre que a pessoa cumpre."
              />
              <Field
                label="Tiragem (0 = ilimitada)"
                name="maxSupply"
                type="number"
                min={0}
                defaultValue={card?.maxSupply ?? 0}
                hint="Com “Uma por pessoa”, vira “só as N primeiras pessoas”."
              />
              <Field
                label="Nível mínimo"
                name="levelRequired"
                type="number"
                min={1}
                defaultValue={card?.levelRequired ?? 1}
                hint="Nível de XP que a pessoa precisa ter. 1 = qualquer pessoa."
              />
              <Field
                label="Peso no sorteio"
                name="dropWeight"
                type="number"
                min={1}
                defaultValue={card?.dropWeight ?? 100}
                hint="Só entre cartas do mesmo gatilho e raridade: 200 sai o dobro de 100."
              />
            </div>
          </AdvancedFields>
        </section>

        <section className="space-y-4">
          <SectionTitle title="Aparência" description="Igual na web e no app. A prévia mostra o resultado enquanto você edita." />

          <div className="grid gap-4 xl:grid-cols-2">
            <CardImageField
              label="Arte da carta"
              name="artImageUrl"
              target="CARD_ART"
              initialUrl={art.imageUrl}
              hint="A imagem da frente. Sem ela, a carta usa as cores de fundo."
              tenantSlug={tenantSlug}
              upload={upload}
              library={artOptions}
            />
            <CardImageField
              label="Arte do verso"
              name="artBackUrl"
              target="CARD_BACK"
              initialUrl={art.backUrl}
              hint="Opcional. Fica atrás dos textos do verso."
              tenantSlug={tenantSlug}
              upload={upload}
              library={artOptions}
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">Efeito especial</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {CARD_EFFECTS.map((value) => (
                <label
                  key={value}
                  className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-muted"
                >
                  <input
                    type="radio"
                    name="artEffect"
                    value={value}
                    defaultChecked={value === effect}
                    aria-label={CARD_EFFECT_LABELS[value]}
                    className="mt-1 accent-primary"
                  />
                  <span>
                    <span className="font-medium text-foreground">{CARD_EFFECT_LABELS[value]}</span>
                    <span className="block text-xs text-muted-foreground">{CARD_EFFECT_HINTS[value]}</span>
                  </span>
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              A cópia foil (a variante rara da carta) é sempre holográfica, com qualquer efeito.
            </p>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <div data-card-field="intensity">
              <SelectField
                label="Intensidade do brilho"
                name="artIntensity"
                options={INTENSITY_OPTIONS}
                defaultValue={intensityFromSheen(art.sheen)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <ColorField
              label="Cor de fundo"
              name="palettePrimary"
              placeholder="#7c3aed"
              defaultValue={palette?.primary}
              suggestions={cardPaletteSuggestions('primary')}
              hint="Atrás da arte, no verso e na sombra da carta."
            />
            <ColorField
              label="Segunda cor do fundo"
              name="paletteSecondary"
              placeholder="#3b0764"
              defaultValue={palette?.secondary}
              suggestions={cardPaletteSuggestions('secondary')}
              hint="O fundo vai de uma cor à outra. Em branco, vale a da raridade."
            />
          </div>

          {/* O que a carta já tinha e não tem mais campo: salvar sem mexer não muda nada. */}
          {card ? (
            <>
              <input type="hidden" name="artInitial" value={JSON.stringify(art)} />
              <input type="hidden" name="artTilt" value={art.tilt} />
              <input type="hidden" name="palettePrimaryInitial" value={palette?.primary} />
              <input type="hidden" name="paletteGlow" value={palette?.glow} />
              <input type="hidden" name="paletteText" value={palette?.text} />
            </>
          ) : null}
        </section>

        <section className="space-y-4">
          <SectionTitle title="Publicação" description="Se a carta está valendo e se aparece no álbum antes de ser conquistada." />
          <div className="flex flex-wrap gap-6">
            <CheckboxField
              label="Carta ativa"
              hint="Desligada, ninguém mais ganha. Quem já tem continua com ela."
              name="isActive"
              defaultChecked={card?.isActive ?? true}
            />
            <CheckboxField
              label="Carta secreta"
              hint="Some do álbum até ser conquistada"
              name="isSecret"
              defaultChecked={card?.isSecret ?? false}
            />
          </div>
        </section>
      </div>

      <aside className="lg:sticky lg:top-4 lg:self-start">
        <CardLivePreview
          initial={{
            name: card?.name ?? '',
            rarity: card?.rarity ?? 'COMMON',
            palette: palette ?? {},
            art,
            description: card?.description ?? null,
            lore: card?.lore ?? null,
            trigger: card?.trigger ?? 'CHECKIN',
            condition: card?.triggerCondition ?? {},
            maxSupply: card?.maxSupply ?? 0,
          }}
        />
      </aside>
    </div>
  );
}
