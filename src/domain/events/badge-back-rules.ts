/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Verso Personalizável do Crachá Virtual (FASE 163 · ADR-572)
 *
 *  Persistido em `Event.settings.badgeBack` (sem migração de schema, fail-open).
 *  Preserva a frente do crachá 100% focada no QR Code para a portaria e oferece
 *  um verso giratório com identidade visual, arte opcional, efeito foil, Wi-Fi,
 *  informações úteis e espaço para patrocinador master.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { asRecordOrNull } from '@/domain/shared/json-record';
import { sanitizeMediaImageSrc } from '@/domain/ui/media-image-rules';

export const BADGE_BACK_STYLES = ['THEME_GRADIENT', 'CUSTOM_ART', 'MINIMAL'] as const;
export type BadgeBackStyle = (typeof BADGE_BACK_STYLES)[number];

export interface BadgeBackConfig {
  enabled: boolean;
  style: BadgeBackStyle;
  foilEffect: boolean;
  backgroundImageUrl: string | null;
  headline: string | null;
  wifiNetwork: string | null;
  wifiPassword: string | null;
  infoNote: string | null;
  sponsorLabel: string | null;
  sponsorLogoUrl: string | null;
}

export const BADGE_BACK_STYLE_OPTIONS: ReadonlyArray<{
  value: BadgeBackStyle;
  label: string;
  description: string;
}> = [
  {
    value: 'THEME_GRADIENT',
    label: 'Gradiente do evento',
    description: 'Usa a identidade visual do evento com fundo destacado e alto contraste.',
  },
  {
    value: 'CUSTOM_ART',
    label: 'Arte personalizada',
    description: 'Imagem de fundo própria (como o verso das cartas colecionáveis).',
  },
  {
    value: 'MINIMAL',
    label: 'Institucional limpo',
    description: 'Cartão claro e discreto com foco em Wi-Fi, avisos e patrocinador.',
  },
];

export const DEFAULT_BADGE_BACK_CONFIG: BadgeBackConfig = {
  enabled: false,
  style: 'THEME_GRADIENT',
  foilEffect: false,
  backgroundImageUrl: null,
  headline: null,
  wifiNetwork: null,
  wifiPassword: null,
  infoNote: null,
  sponsorLabel: null,
  sponsorLogoUrl: null,
};

function clampText(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function parseStyle(value: unknown): BadgeBackStyle {
  if (typeof value === 'string' && (BADGE_BACK_STYLES as readonly string[]).includes(value)) {
    return value as BadgeBackStyle;
  }
  return 'THEME_GRADIENT';
}

export function sanitizeBadgeBackInput(raw: Partial<Record<keyof BadgeBackConfig, unknown>>): BadgeBackConfig {
  const backgroundImageUrl = sanitizeMediaImageSrc(
    typeof raw.backgroundImageUrl === 'string' ? raw.backgroundImageUrl : null,
  );
  const sponsorLogoUrl = sanitizeMediaImageSrc(
    typeof raw.sponsorLogoUrl === 'string' ? raw.sponsorLogoUrl : null,
  );

  const requestedStyle = parseStyle(raw.style);
  const style: BadgeBackStyle =
    requestedStyle === 'CUSTOM_ART' && !backgroundImageUrl ? 'THEME_GRADIENT' : requestedStyle;

  return {
    enabled: Boolean(raw.enabled),
    style,
    foilEffect: Boolean(raw.foilEffect),
    backgroundImageUrl,
    headline: clampText(raw.headline, 80),
    wifiNetwork: clampText(raw.wifiNetwork, 64),
    wifiPassword: clampText(raw.wifiPassword, 64),
    infoNote: clampText(raw.infoNote, 240),
    sponsorLabel: clampText(raw.sponsorLabel, 80),
    sponsorLogoUrl,
  };
}

/**
 * Lê `Event.settings.badgeBack` em modo fail-open (eventos antigos sem a chave
 * retornam `DEFAULT_BADGE_BACK_CONFIG` com `enabled: false`).
 */
export function readEventBadgeBack(settings: unknown): BadgeBackConfig {
  const root = asRecordOrNull(settings);
  const raw = root ? asRecordOrNull(root.badgeBack) : null;
  if (!raw) return { ...DEFAULT_BADGE_BACK_CONFIG };

  return sanitizeBadgeBackInput({
    enabled: raw.enabled,
    style: raw.style,
    foilEffect: raw.foilEffect,
    backgroundImageUrl: raw.backgroundImageUrl,
    headline: raw.headline,
    wifiNetwork: raw.wifiNetwork,
    wifiPassword: raw.wifiPassword,
    infoNote: raw.infoNote,
    sponsorLabel: raw.sponsorLabel,
    sponsorLogoUrl: raw.sponsorLogoUrl,
  });
}

export function hasBadgeBackContent(config: BadgeBackConfig): boolean {
  return Boolean(
    config.headline ||
      config.wifiNetwork ||
      config.infoNote ||
      config.sponsorLabel ||
      config.sponsorLogoUrl ||
      config.backgroundImageUrl,
  );
}
