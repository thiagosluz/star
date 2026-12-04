/**
 * Contraste de cores pela régua do WCAG 2.x (FASE 173).
 *
 * Saiu de `tenant-page-theme-rules.ts`, onde nasceu na FASE 64, porque o tema do EVENTO passou
 * a precisar da mesma conta, e o módulo da instituição já importa o do evento: deixar a régua
 * lá criaria um ciclo.
 */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export const BRANCO: Rgb = { r: 255, g: 255, b: 255 };


/** Canal sRGB (0–255) → linear (0–1). É a régua do WCAG 2.x. */
function linear(canal: number): number {
  const s = canal / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** Luminância relativa de uma cor. */
export function luminancia(cor: Rgb): number {
  return 0.2126 * linear(cor.r) + 0.7152 * linear(cor.g) + 0.0722 * linear(cor.b);
}

/** Razão de contraste entre dois RGB — sempre ≥ 1 (a ordem não importa). */
export function razaoEntre(uma: Rgb, outra: Rgb): number {
  const a = luminancia(uma);
  const b = luminancia(outra);
  const [alta, baixa] = a >= b ? [a, b] : [b, a];

  return (alta + 0.05) / (baixa + 0.05);
}

export function paraHex(cor: Rgb): string {
  const canal = (valor: number) =>
    Math.max(0, Math.min(255, Math.round(valor)))
      .toString(16)
      .padStart(2, '0');

  return `#${canal(cor.r)}${canal(cor.g)}${canal(cor.b)}`;
}

/** Mistura em sRGB — a mesma conta do `color-mix(in srgb)`, e o suficiente para legibilidade. */
export function misturar(cor: Rgb, alvo: Rgb, peso: number): Rgb {
  return {
    r: cor.r + (alvo.r - cor.r) * peso,
    g: cor.g + (alvo.g - cor.g) * peso,
    b: cor.b + (alvo.b - cor.b) * peso,
  };
}

/**
 * Cor do tema → RGB.
 *
 * Aceita exatamente os formatos que `colorSchema` permite (`#rgb`, `#rrggbb`,
 * `#rrggbbaa` e `oklch(L C H)`) e devolve `null` para o resto — inclusive para um
 * `var()` que tenha escapado de outro caminho. O `oklch` é convertido porque a paleta
 * escura da instituição o usa (`TENANT_THEME_PALETTE.dark`), e uma cor não convertida
 * voltaria a ser um papel sem ajuste.
 */
export function paraRgb(cor: string): Rgb | null {
  const valor = cor.trim().toLowerCase();

  if (valor.startsWith('#')) {
    const hex = valor.slice(1);
    if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(hex)) return null;

    const completo =
      hex.length === 3
        ? hex
            .split('')
            .map((caractere) => caractere + caractere)
            .join('')
        : hex;

    return {
      r: Number.parseInt(completo.slice(0, 2), 16),
      g: Number.parseInt(completo.slice(2, 4), 16),
      b: Number.parseInt(completo.slice(4, 6), 16),
    };
  }

  if (valor.startsWith('oklch(') && valor.endsWith(')')) {
    return oklchParaRgb(valor.slice('oklch('.length, -1));
  }

  return null;
}

/** `oklch(L C H)` → sRGB, pelo caminho oklab → LMS → sRGB linear → gama. */
function oklchParaRgb(interno: string): Rgb | null {
  const partes = interno.split(/[\s/]+/).filter((parte) => parte.length > 0);

  const lightness = partes[0]?.endsWith('%')
    ? Number.parseFloat(partes[0]) / 100
    : Number.parseFloat(partes[0] ?? '');
  const chroma = Number.parseFloat(partes[1] ?? '');
  const hue = Number.parseFloat(partes[2] ?? '');

  if (!Number.isFinite(lightness) || !Number.isFinite(chroma) || !Number.isFinite(hue)) {
    return null;
  }

  const radianos = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(radianos);
  const b = chroma * Math.sin(radianos);

  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;

  return {
    r: para255(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: para255(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: para255(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  };
}

function para255(valorLinear: number): number {
  const s =
    valorLinear <= 0.0031308 ? 12.92 * valorLinear : 1.055 * valorLinear ** (1 / 2.4) - 0.055;

  return s * 255;
}

/**
 * Razão de contraste WCAG entre duas cores do tema. `null` quando alguma não é legível
 * pelo domínio (formato fora do schema) — quem chama decide o que fazer, e nunca finge
 * que mediu.
 */
export function razaoDeContraste(uma: string, outra: string): number | null {
  const a = paraRgb(uma);
  const b = paraRgb(outra);

  if (!a || !b) return null;

  return razaoEntre(a, b);
}
