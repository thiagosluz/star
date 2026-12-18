import { resolveArt, type CardAnimation, type CardArt, type CardParticle } from '@/domain/gamification/card-rules';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O EFEITO ESPECIAL DA CARTA — um campo só, igual na web e no app
 *
 *  O formulário tinha Animação (4), Partículas (4), Brilho 0–100, Inclinação 0–100 e
 *  "holográfico ligado": combinações que o app não desenhava e que a prévia não
 *  mostrava. Agora é UMA escolha, e cada opção existe nas duas telas:
 *
 *    • Holográfica — o brilho que segue a inclinação, com intensidade;
 *    • Flutuar     — a carta sobe e desce devagar;
 *    • Faíscas     — pontos de luz piscando sobre a carta.
 *
 *  O JSON gravado (`CardTemplate.art`) continua o mesmo: este módulo só TRADUZ entre
 *  a escolha e os campos que a renderização já lê. Carta antiga com valor que saiu do
 *  formulário aparece no efeito mais próximo — e só muda quando alguém salva.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export const CARD_EFFECTS = ['none', 'holo', 'float', 'sparkle'] as const;
export type CardEffect = (typeof CARD_EFFECTS)[number];

export const CARD_EFFECT_LABELS: Readonly<Record<CardEffect, string>> = {
  none: 'Nenhum',
  holo: 'Holográfica',
  float: 'Flutuar',
  sparkle: 'Faíscas',
};

export const CARD_EFFECT_HINTS: Readonly<Record<CardEffect, string>> = {
  none: 'Só o brilho da raridade, que toda carta já tem.',
  holo: 'Reflexo arco-íris que acompanha o movimento — no celular, a inclinação.',
  float: 'A carta sobe e desce devagar, como se flutuasse.',
  sparkle: 'Pontos de luz piscando sobre a arte.',
};

export const CARD_INTENSITIES = ['soft', 'medium', 'strong'] as const;
export type CardIntensity = (typeof CARD_INTENSITIES)[number];

export const CARD_INTENSITY_LABELS: Readonly<Record<CardIntensity, string>> = {
  soft: 'Suave',
  medium: 'Média',
  strong: 'Forte',
};

/** O brilho (`sheen`, 0–100) de cada intensidade. Média é o padrão histórico (60). */
export const CARD_INTENSITY_SHEEN: Readonly<Record<CardIntensity, number>> = {
  soft: 35,
  medium: 60,
  strong: 90,
};

export function isCardEffect(value: unknown): value is CardEffect {
  return typeof value === 'string' && (CARD_EFFECTS as readonly string[]).includes(value);
}

export function isCardIntensity(value: unknown): value is CardIntensity {
  return typeof value === 'string' && (CARD_INTENSITIES as readonly string[]).includes(value);
}

/** A intensidade mais próxima de um `sheen` gravado. */
export function intensityFromSheen(sheen: number): CardIntensity {
  if (sheen < 48) return 'soft';
  if (sheen < 75) return 'medium';
  return 'strong';
}

/**
 * A escolha do formulário a partir do que está gravado. Partícula ganha de tudo
 * (é o efeito mais visível); `shimmer` era um brilho e vira Holográfica; `pulse`
 * não existe mais e cai em Nenhum.
 */
export function effectFromArt(art: Pick<CardArt, 'animation' | 'particle' | 'holo'>): CardEffect {
  if (art.particle !== 'none') return 'sparkle';
  if (art.animation === 'float') return 'float';
  if (art.holo || art.animation === 'shimmer') return 'holo';
  return 'none';
}

/** Os campos de `art` que a escolha grava. */
export function artFromEffect(input: { effect: CardEffect; intensity: CardIntensity }): {
  holo: boolean;
  animation: CardAnimation;
  particle: CardParticle;
  sheen: number;
} {
  return {
    holo: input.effect === 'holo',
    animation: input.effect === 'float' ? 'float' : 'none',
    particle: input.effect === 'sparkle' ? 'sparkle' : 'none',
    sheen: CARD_INTENSITY_SHEEN[input.intensity],
  };
}

/**
 * O efeito de MOVIMENTO que o app desenha (Flutuar ou Faíscas). A Holográfica vai
 * pelo `isHolo`, que o app já conhece; `pulse` e o resto ficam de fora.
 */
export function appMotionEffect(art: Pick<CardArt, 'animation' | 'particle'>): 'none' | 'float' | 'sparkle' {
  if (art.particle !== 'none') return 'sparkle';
  if (art.animation === 'float') return 'float';
  return 'none';
}

/**
 * Os campos de efeito lidos do FORMULÁRIO — a mesma leitura na ação de salvar e na
 * prévia, para que a prévia nunca mostre algo diferente do que será gravado.
 *
 * A edição manda junto o que a carta tinha (`artInitial`). Se a pessoa não mexeu no
 * efeito, o gravado fica INTACTO: corrigir o nome de uma carta antiga (holográfica
 * com poeira, por exemplo) não pode trocar o efeito dela sem ninguém pedir.
 */
export function effectFieldsFromForm(read: (key: string) => string | null): ReturnType<typeof artFromEffect> {
  const effectRaw = read('artEffect');
  const intensityRaw = read('artIntensity');
  const effect = isCardEffect(effectRaw) ? effectRaw : 'none';
  const intensity = isCardIntensity(intensityRaw) ? intensityRaw : 'medium';

  const initial = parseInitialArt(read('artInitial'));
  if (initial && effectFromArt(initial) === effect && intensityFromSheen(initial.sheen) === intensity) {
    return { holo: initial.holo, animation: initial.animation, particle: initial.particle, sheen: initial.sheen };
  }
  return artFromEffect({ effect, intensity });
}

/** O `artInitial` do formulário: JSON do navegador, então passa pela mesma validação do banco. */
function parseInitialArt(raw: string | null): CardArt | null {
  if (!raw) return null;
  try {
    return resolveArt(JSON.parse(raw));
  } catch {
    return null;
  }
}

/**
 * A cor de brilho (a sombra da carta) não tem mais campo: acompanha a cor primária.
 * Na edição, o brilho gravado fica enquanto a primária não mudar.
 */
export function glowFromForm(read: (key: string) => string | null): string | null {
  const primary = read('palettePrimary');
  const glow = read('paletteGlow');
  return glow && primary === read('palettePrimaryInitial') ? glow : primary;
}
