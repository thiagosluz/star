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

/**
 * Os campos da carta, em UM lugar só (FASE 43 · FASE 95).
 *
 * O mesmo componente serve para CRIAR e para EDITAR. Duplicar os campos era a
 * alternativa óbvia, e a errada: no dia em que um campo novo entrar, o formulário de
 * edição esquecido passa a APAGAR o que não mostra (o serviço grava o que recebe), e
 * o defeito só aparece na carta de alguém.
 */
export function CardFormFields({
  triggerOptions = TRIGGER_OPTIONS,
  eventOptions,
  card,
  structured = false,
  artOptions = [],
}: {
  triggerOptions?: { value: string; label: string }[];
  eventOptions: { value: string; label: string }[];
  card?: AdminCardRow;
  structured?: boolean;
  /** Imagens do acervo sugeridas no campo da arte (FASE 178). */
  artOptions?: { value: string; label: string }[];
}) {
  const palette = card ? resolvePalette(card.palette, card.rarity) : null;
  const art = card ? resolveArt(card.art) : null;
  const condition = (card?.triggerCondition ?? {}) as Record<string, unknown>;
  const conditionNumber = (key: string) =>
    typeof condition[key] === 'number' ? (condition[key] as number) : undefined;
  const dropRules = parseCardDropRules(card?.triggerCondition);
  const { distribution, perUserMax } = distributionFromRules(dropRules);

  return (
    <div className="card-form grid gap-6 lg:grid-cols-[1fr_15rem]">
      <div className="space-y-6">
        {/* ── IDENTIFICAÇÃO & NARRATIVA ── */}
        <div className="space-y-4">
          {structured && (
            <div className="border-b border-border pb-2">
              <h3 className="text-sm font-semibold text-foreground">Identificação e narrativa</h3>
              <p className="text-xs text-muted-foreground">O nome e a história que a pessoa lê na carta.</p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Identificador"
              name="slug"
              required
              placeholder="guardiao-do-metodo"
              defaultValue={card?.slug}
              hint={card ? 'Muda o identificador da carta já concedida — combine antes com a equipe.' : undefined}
            />
            <Field label="Nome" name="name" required placeholder="Guardião do Método" defaultValue={card?.name} />
            <Field
              label="Descrição"
              name="description"
              placeholder="Concedida por concluir um parecer"
              defaultValue={card?.description ?? undefined}
            />
            <Field
              label="História (lore)"
              name="lore"
              placeholder="O trabalho invisível que sustenta a ciência"
              defaultValue={card?.lore ?? undefined}
            />
          </div>
        </div>

        {/* ── REGRAS & ECONOMIA ── */}
        <div className="space-y-4">
          {structured && (
            <div className="border-b border-border pb-2">
              <h3 className="text-sm font-semibold text-foreground">Como se ganha</h3>
              <p className="text-xs text-muted-foreground">
                O que a pessoa faz para ganhar a carta, com que chance e quantas vezes.
              </p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Raridade"
              name="rarity"
              options={RARITY_OPTIONS}
              defaultValue={card?.rarity ?? 'COMMON'}
            />
            <SelectField
              label="Gatilho"
              name="trigger"
              options={triggerOptions}
              defaultValue={card?.trigger ?? 'CHECKIN'}
            />
            <SelectField label="Evento" name="eventId" options={eventOptions} defaultValue={card?.eventId ?? ''} />
            <Field
              label="Nível mínimo"
              name="levelRequired"
              type="number"
              min={1}
              defaultValue={card?.levelRequired ?? 1}
            />
            <Field
              label="Peso no sorteio"
              name="dropWeight"
              type="number"
              min={1}
              defaultValue={card?.dropWeight ?? 100}
              hint="Maior = mais comum"
            />
            <Field
              label="Tiragem (0 = ilimitada)"
              name="maxSupply"
              type="number"
              min={0}
              defaultValue={card?.maxSupply ?? 0}
              hint="Com “Uma por pessoa”, vira “só as N primeiras pessoas”."
            />
            <div data-card-field="threshold">
              <Field
                label="Meta de XP"
                name="conditionThreshold"
                type="number"
                min={1}
                defaultValue={conditionNumber('threshold')}
                hint="A carta cai quando a pessoa passa deste total de XP."
              />
            </div>
            <div data-card-field="streak">
              <Field
                label="Dias seguidos"
                name="conditionStreak"
                type="number"
                min={2}
                defaultValue={conditionNumber('streak')}
                hint="A carta cai ao completar esta ofensiva."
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
            <Field
              label="Chance de cair (%)"
              name="dropChance"
              type="number"
              min={1}
              max={100}
              defaultValue={dropRules.chancePercent}
              hint="100 = sempre que o fato acontece."
            />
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
          </div>
        </div>

        {/* ── ARTE E APRESENTAÇÃO HOLOGRÁFICA 3D ── */}
        <div className="space-y-4">
          {structured && (
            <div className="border-b border-border pb-2">
              <h3 className="text-sm font-semibold text-foreground">Aparência</h3>
              <p className="text-xs text-muted-foreground">
                Cores, imagem e efeitos. A prévia ao lado mostra o resultado enquanto você edita.
              </p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <ColorField
              label="Cor primária"
              name="palettePrimary"
              placeholder="#7c3aed"
              defaultValue={palette?.primary}
              suggestions={cardPaletteSuggestions('primary')}
            />
            <ColorField
              label="Cor secundária"
              name="paletteSecondary"
              placeholder="#3b0764"
              defaultValue={palette?.secondary}
              suggestions={cardPaletteSuggestions('secondary')}
            />
            <ColorField
              label="Cor de brilho"
              name="paletteGlow"
              placeholder="#c084fc"
              defaultValue={palette?.glow}
              suggestions={cardPaletteSuggestions('glow')}
            />
            <ColorField
              label="Cor do texto"
              name="paletteText"
              placeholder="#faf5ff"
              defaultValue={palette?.text}
              suggestions={cardPaletteSuggestions('text')}
            />
            <Field
              label="URL da arte"
              name="artImageUrl"
              placeholder="https://..."
              defaultValue={art?.imageUrl ?? undefined}
              list={artOptions.length > 0 ? 'card-art-library' : undefined}
              hint={artOptions.length > 0 ? 'Digite ou escolha uma imagem do acervo de mídia.' : undefined}
            />
            <SelectField
              label="Animação"
              name="artAnimation"
              options={[
                { value: 'none', label: 'Nenhuma' },
                { value: 'shimmer', label: 'Brilho' },
                { value: 'float', label: 'Flutuar' },
                { value: 'pulse', label: 'Pulsar' },
              ]}
              defaultValue={art?.animation ?? 'none'}
            />
            <SelectField
              label="Partículas"
              name="artParticle"
              options={[
                { value: 'none', label: 'Nenhuma' },
                { value: 'sparkle', label: 'Faíscas' },
                { value: 'dust', label: 'Poeira' },
                { value: 'orbit', label: 'Órbita' },
              ]}
              defaultValue={art?.particle ?? 'none'}
            />
            <Field
              label="Brilho holográfico (0–100)"
              name="artSheen"
              type="number"
              min={0}
              max={100}
              defaultValue={art?.sheen}
              hint="Fora de 0–100 é descartado e vale o padrão"
            />
            <Field
              label="Inclinação 3D (0–100)"
              name="artTilt"
              type="number"
              min={0}
              max={100}
              defaultValue={art?.tilt}
              hint="0 deixa a carta parada no palco"
            />
            <Field
              label="URL da arte do verso"
              name="artBackUrl"
              placeholder="https://..."
              defaultValue={art?.backUrl ?? undefined}
              hint="Sem ela, o verso mostra a ficha da conquista"
            />
          </div>

          <div className="pt-1">
            <CheckboxField
              label="Brilho holográfico ligado"
              name="artHolo"
              hint="Realce premium que segue o ponteiro no álbum e no palco. A variante foil acende sozinha."
              defaultChecked={art?.holo ?? false}
            />
          </div>
        </div>

        {/* ── CONDIÇÕES ESPECÍFICAS & VISIBILIDADE ── */}
        <div className="space-y-4">
          {structured && (
            <div className="border-b border-border pb-2">
              <h3 className="text-sm font-semibold text-foreground">Visibilidade</h3>
              <p className="text-xs text-muted-foreground">
                Se a carta está valendo e se aparece no álbum antes de ser conquistada.
              </p>
            </div>
          )}
          <div className="flex flex-wrap gap-6 pt-2">
            <CheckboxField label="Carta ativa" name="isActive" defaultChecked={card?.isActive ?? true} />
            <CheckboxField
              label="Carta secreta"
              hint="Some do álbum até ser conquistada"
              name="isSecret"
              defaultChecked={card?.isSecret ?? false}
            />
          </div>
        </div>
      </div>

      <aside className="lg:sticky lg:top-4 lg:self-start">
        <CardLivePreview
          initial={{
            name: card?.name ?? '',
            rarity: card?.rarity ?? 'COMMON',
            palette: palette ?? {},
            imageUrl: art?.imageUrl ?? null,
            trigger: card?.trigger ?? 'CHECKIN',
            condition: card?.triggerCondition ?? {},
            maxSupply: card?.maxSupply ?? 0,
          }}
        />
      </aside>

      {artOptions.length > 0 ? (
        <datalist id="card-art-library">
          {artOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </datalist>
      ) : null}
    </div>
  );
}
