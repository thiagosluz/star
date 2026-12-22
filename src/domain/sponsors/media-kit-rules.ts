/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Mídia Kit de Patrocínio do Evento (FASE 151 · ADR-550)
 *
 *  Módulo 100% puro (sem Prisma nem Next): define os 3 layouts visuais, o
 *  contrato estruturado dos 6 blocos de informação, sanitização tolerante de
 *  JSON/cores/URLs, normalização de gráficos demográficos e link seguro de
 *  WhatsApp.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { asRecordOrNull } from '@/domain/shared/json-record';

export const MEDIA_KIT_LAYOUTS = ['CORPORATE', 'MINIMAL', 'CREATIVE'] as const;
export type MediaKitLayout = (typeof MEDIA_KIT_LAYOUTS)[number];

export const MEDIA_KIT_LAYOUT_META: Readonly<
  Record<MediaKitLayout, { label: string; description: string }>
> = {
  CORPORATE: {
    label: 'Corporativo',
    description: 'Cabeçalho executivo, grade estruturada e foco em credibilidade institucional.',
  },
  MINIMAL: {
    label: 'Minimalista',
    description: 'Tipografia limpa, muito respiro e destaque direto para números e cotas.',
  },
  CREATIVE: {
    label: 'Criativo',
    description: 'Faixas de alto impacto visual com destaque para cores da marca e cases.',
  },
};

export const MEDIA_KIT_INQUIRY_STATUSES = [
  'NEW',
  'IN_CONVERSATION',
  'CONVERTED',
  'DECLINED',
] as const;
export type MediaKitInquiryStatus = (typeof MEDIA_KIT_INQUIRY_STATUSES)[number];

export const MEDIA_KIT_SOCIAL_PLATFORMS = [
  'instagram',
  'linkedin',
  'youtube',
  'tiktok',
  'x',
  'website',
] as const;
export type MediaKitSocialPlatform = (typeof MEDIA_KIT_SOCIAL_PLATFORMS)[number];

export const MEDIA_KIT_SOCIAL_LABELS: Readonly<Record<MediaKitSocialPlatform, string>> = {
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  x: 'X (Twitter)',
  website: 'Site oficial',
};

export const MEDIA_KIT_DEFAULT_COLORS = {
  primary: '#3525cd',
  secondary: '#00668a',
} as const;

export const MEDIA_KIT_COLOR_PRESETS = {
  primary: [
    { id: 'indigo', label: 'Índigo Koveno', value: '#3525cd' },
    { id: 'navy', label: 'Azul marinho', value: '#1e3a8a' },
    { id: 'emerald', label: 'Esmeralda', value: '#047857' },
    { id: 'crimson', label: 'Bordô', value: '#9f1239' },
    { id: 'amber', label: 'Âmbar', value: '#b45309' },
    { id: 'slate', label: 'Grafite', value: '#1e293b' },
  ],
  secondary: [
    { id: 'teal', label: 'Petróleo', value: '#00668a' },
    { id: 'sky', label: 'Azul céu', value: '#0284c7' },
    { id: 'violet', label: 'Violeta', value: '#6d28d9' },
    { id: 'rose', label: 'Coral', value: '#e11d48' },
    { id: 'emerald', label: 'Verde', value: '#059669' },
    { id: 'gold', label: 'Ouro', value: '#ca8a04' },
  ],
} as const;

const SAFE_COLOR_RE = /^(#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})|oklch\([0-9.%\s/+-]+\))$/;

export interface MediaKitProfile {
  brandName: string;
  niche: string;
  location: string;
  eventPeriodLabel: string;
  bio: string;
}

export interface MediaKitMetrics {
  expectedAudience: number;
  pastEditions: number;
  averageReach: number;
  engagementRate: number;
  contentHours: number;
  customHighlight: string;
}

export interface MediaKitSocialItem {
  platform: MediaKitSocialPlatform;
  handle: string;
  url: string;
  followers: number;
}

export interface MediaKitDemographicItem {
  label: string;
  percent: number;
}

export interface MediaKitDemographics {
  ageGroups: MediaKitDemographicItem[];
  audienceSegments: MediaKitDemographicItem[];
  topLocations: MediaKitDemographicItem[];
}

export interface MediaKitCaseItem {
  title: string;
  subtitle: string;
  imageUrl: string;
}

export interface MediaKitPartnerLogo {
  name: string;
  logoUrl: string;
}

export interface MediaKitPortfolio {
  cases: MediaKitCaseItem[];
  partnerLogos: MediaKitPartnerLogo[];
}

export interface MediaKitCommercialPackage {
  name: string;
  badgeColor: string;
  priceLabel: string;
  slotsLabel: string;
  deliverables: string[];
  highlighted: boolean;
}

export interface MediaKitCommercial {
  showPrices: boolean;
  currencyNote: string;
  packages: MediaKitCommercialPackage[];
}

export interface MediaKitContact {
  contactName: string;
  email: string;
  whatsapp: string;
  enableInquiryForm: boolean;
}

export interface MediaKitContent {
  profile: MediaKitProfile;
  metrics: MediaKitMetrics;
  socials: MediaKitSocialItem[];
  demographics: MediaKitDemographics;
  portfolio: MediaKitPortfolio;
  commercial: MediaKitCommercial;
  contact: MediaKitContact;
}

export function isMediaKitLayout(value: unknown): value is MediaKitLayout {
  return typeof value === 'string' && (MEDIA_KIT_LAYOUTS as readonly string[]).includes(value);
}

export function sanitizeMediaKitColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return SAFE_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

/**
 * Permite apenas `https://`, `http://` ou caminhos relativos seguros (`/api/...`,
 * `/t/...`), bloqueando `javascript:` e `data:`.
 */
export function sanitizeMediaKitUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed.slice(0, 500);
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
    return '';
  } catch {
    return '';
  }
}

function clampString(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.trim().slice(0, maxLen);
}

function clampNonNegativeInt(raw: unknown, max = 100_000_000, fallback = 0): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(0, Math.round(n)));
}

function clampPercent(raw: unknown, fallback = 0): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(100, Math.max(0, Math.round(n * 10) / 10));
}

export function defaultMediaKitContent(seed?: {
  brandName?: string;
  niche?: string;
  location?: string;
  eventPeriodLabel?: string;
  bio?: string;
}): MediaKitContent {
  return {
    profile: {
      brandName: seed?.brandName?.trim() || 'Evento em destaque',
      niche: seed?.niche?.trim() || 'Educação, Tecnologia e Inovação',
      location: seed?.location?.trim() || 'Brasil',
      eventPeriodLabel: seed?.eventPeriodLabel?.trim() || '',
      bio:
        seed?.bio?.trim() ||
        'Reunimos pesquisadores, estudantes, lideranças e marcas parceiras em uma programação de alto impacto e relacionamento qualificado.',
    },
    metrics: {
      expectedAudience: 500,
      pastEditions: 1,
      averageReach: 15_000,
      engagementRate: 6.5,
      contentHours: 24,
      customHighlight: '',
    },
    socials: [
      { platform: 'instagram', handle: '@evento', url: '', followers: 0 },
      { platform: 'linkedin', handle: '', url: '', followers: 0 },
    ],
    demographics: {
      ageGroups: [
        { label: '18–24 anos', percent: 38 },
        { label: '25–34 anos', percent: 34 },
        { label: '35–44 anos', percent: 18 },
        { label: '45+ anos', percent: 10 },
      ],
      audienceSegments: [
        { label: 'Estudantes e pesquisadores', percent: 45 },
        { label: 'Profissionais de mercado', percent: 35 },
        { label: 'Docentes e gestores', percent: 20 },
      ],
      topLocations: [
        { label: 'Capital e região metropolitana', percent: 62 },
        { label: 'Interior do estado', percent: 23 },
        { label: 'Outros estados', percent: 15 },
      ],
    },
    portfolio: {
      cases: [],
      partnerLogos: [],
    },
    commercial: {
      showPrices: true,
      currencyNote: 'Valores em reais (BRL). Cotas personalizáveis conforme objetivos da marca.',
      packages: [
        {
          name: 'Cota Ouro',
          badgeColor: '#ca8a04',
          priceLabel: 'R$ 15.000',
          slotsLabel: '2 vagas',
          deliverables: [
            'Logotipo em destaque na página do evento, telão e crachás',
            'Estande exclusivo com QR Code de captação de leads',
            'Palestra ou painel institucional de 30 minutos',
          ],
          highlighted: true,
        },
        {
          name: 'Cota Prata',
          badgeColor: '#64748b',
          priceLabel: 'R$ 7.500',
          slotsLabel: '4 vagas',
          deliverables: [
            'Logotipo na página oficial e materiais digitais',
            'Menção nas redes sociais e e-mails do evento',
            '4 inscrições cortesia para a equipe da marca',
          ],
          highlighted: false,
        },
      ],
    },
    contact: {
      contactName: 'Comissão de Patrocínio',
      email: '',
      whatsapp: '',
      enableInquiryForm: true,
    },
  };
}

function readDemographicList(
  raw: unknown,
  fallback: MediaKitDemographicItem[],
): MediaKitDemographicItem[] {
  if (!Array.isArray(raw)) return fallback;
  const cleaned = raw
    .map((item) => asRecordOrNull(item))
    .filter((item): item is Record<string, unknown> => item !== null)
    .map((item) => ({
      label: clampString(item.label, 80),
      percent: clampPercent(item.percent, 0),
    }))
    .filter((item) => item.label.length > 0)
    .slice(0, 8);

  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * O período escrito no kit é uma CÓPIA do dia em que ele foi montado (FASE 198). Quando o
 * evento muda de data, o editor avisa — e não troca sozinho, porque o texto é livre
 * ("outubro de 2026"). Kit sem período escolheu não mostrar: nada a avisar.
 */
export function mediaKitPeriodIsStale(stored: string, current: string): boolean {
  const written = stored.trim();
  return written.length > 0 && written !== current.trim().slice(0, 120);
}

/**
 * Lê e sanitiza `EventMediaKit.content` com tolerância (nunca lança).
 */
export function readMediaKitContent(
  raw: unknown,
  seed?: Parameters<typeof defaultMediaKitContent>[0],
): MediaKitContent {
  const defaults = defaultMediaKitContent(seed);
  const root = asRecordOrNull(raw);
  if (!root) return defaults;

  const p = asRecordOrNull(root.profile);
  const m = asRecordOrNull(root.metrics);
  const d = asRecordOrNull(root.demographics);
  const pf = asRecordOrNull(root.portfolio);
  const c = asRecordOrNull(root.commercial);
  const ct = asRecordOrNull(root.contact);

  const socialsRaw = Array.isArray(root.socials) ? root.socials : null;
  const socials: MediaKitSocialItem[] = socialsRaw
    ? socialsRaw
        .map((item) => asRecordOrNull(item))
        .filter((item): item is Record<string, unknown> => item !== null)
        .filter(
          (item) =>
            typeof item.platform === 'string' &&
            (MEDIA_KIT_SOCIAL_PLATFORMS as readonly string[]).includes(item.platform),
        )
        .map((item) => ({
          platform: item.platform as MediaKitSocialPlatform,
          handle: clampString(item.handle, 80),
          url: sanitizeMediaKitUrl(item.url),
          followers: clampNonNegativeInt(item.followers, 1_000_000_000, 0),
        }))
        .slice(0, 8)
    : defaults.socials;

  const casesRaw = Array.isArray(pf?.cases) ? pf.cases : [];
  const cases: MediaKitCaseItem[] = casesRaw
    .map((item) => asRecordOrNull(item))
    .filter((item): item is Record<string, unknown> => item !== null)
    .map((item) => ({
      title: clampString(item.title, 120),
      subtitle: clampString(item.subtitle, 200),
      imageUrl: sanitizeMediaKitUrl(item.imageUrl),
    }))
    .filter((item) => item.title.length > 0 || item.imageUrl.length > 0)
    .slice(0, 8);

  const partnerLogosRaw = Array.isArray(pf?.partnerLogos) ? pf.partnerLogos : [];
  const partnerLogos: MediaKitPartnerLogo[] = partnerLogosRaw
    .map((item) => asRecordOrNull(item))
    .filter((item): item is Record<string, unknown> => item !== null)
    .map((item) => ({
      name: clampString(item.name, 100),
      logoUrl: sanitizeMediaKitUrl(item.logoUrl),
    }))
    .filter((item) => item.name.length > 0)
    .slice(0, 20);

  const packagesRaw = Array.isArray(c?.packages) ? c.packages : null;
  const packages: MediaKitCommercialPackage[] = packagesRaw
    ? packagesRaw
        .map((item) => asRecordOrNull(item))
        .filter((item): item is Record<string, unknown> => item !== null)
        .map((item) => ({
          name: clampString(item.name, 80),
          badgeColor: sanitizeMediaKitColor(item.badgeColor, MEDIA_KIT_DEFAULT_COLORS.primary),
          priceLabel: clampString(item.priceLabel, 60),
          slotsLabel: clampString(item.slotsLabel, 60),
          deliverables: Array.isArray(item.deliverables)
            ? item.deliverables
                .map((line) => clampString(line, 220))
                .filter((line) => line.length > 0)
                .slice(0, 12)
            : [],
          highlighted: Boolean(item.highlighted),
        }))
        .filter((item) => item.name.length > 0)
        .slice(0, 10)
    : defaults.commercial.packages;

  return {
    profile: {
      brandName: clampString(p?.brandName, 160, defaults.profile.brandName),
      niche: clampString(p?.niche, 120, defaults.profile.niche),
      location: clampString(p?.location, 120, defaults.profile.location),
      eventPeriodLabel: clampString(p?.eventPeriodLabel, 120, defaults.profile.eventPeriodLabel),
      bio: clampString(p?.bio, 1200, defaults.profile.bio),
    },
    metrics: {
      expectedAudience: clampNonNegativeInt(
        m?.expectedAudience,
        10_000_000,
        defaults.metrics.expectedAudience,
      ),
      pastEditions: clampNonNegativeInt(m?.pastEditions, 500, defaults.metrics.pastEditions),
      averageReach: clampNonNegativeInt(m?.averageReach, 100_000_000, defaults.metrics.averageReach),
      engagementRate: clampPercent(m?.engagementRate, defaults.metrics.engagementRate),
      contentHours: clampNonNegativeInt(m?.contentHours, 2000, defaults.metrics.contentHours),
      customHighlight: clampString(m?.customHighlight, 160, defaults.metrics.customHighlight),
    },
    socials,
    demographics: {
      ageGroups: readDemographicList(d?.ageGroups, defaults.demographics.ageGroups),
      audienceSegments: readDemographicList(
        d?.audienceSegments,
        defaults.demographics.audienceSegments,
      ),
      topLocations: readDemographicList(d?.topLocations, defaults.demographics.topLocations),
    },
    portfolio: {
      cases,
      partnerLogos,
    },
    commercial: {
      showPrices: typeof c?.showPrices === 'boolean' ? c.showPrices : defaults.commercial.showPrices,
      currencyNote: clampString(c?.currencyNote, 240, defaults.commercial.currencyNote),
      packages,
    },
    contact: {
      contactName: clampString(ct?.contactName, 120, defaults.contact.contactName),
      email: clampString(ct?.email, 255, defaults.contact.email),
      whatsapp: clampString(ct?.whatsapp, 40, defaults.contact.whatsapp),
      enableInquiryForm:
        typeof ct?.enableInquiryForm === 'boolean'
          ? ct.enableInquiryForm
          : defaults.contact.enableInquiryForm,
    },
  };
}

/** Constrói URL segura `https://wa.me/<digitos>?text=...` ou `null` se sem telefone válido. */
export function buildWhatsAppUrl(phone: string, brandName: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return null;
  const normalized = digits.length <= 11 ? `55${digits}` : digits;
  const text = encodeURIComponent(
    `Olá! Vi o Mídia Kit de ${brandName || 'seu evento'} e gostaria de conversar sobre patrocínio.`,
  );
  return `https://wa.me/${normalized}?text=${text}`;
}

/** Normaliza barras demográficas (largura 0..100 proporcional ao maior valor da série). */
export function normalizeDemographicBars(
  items: readonly MediaKitDemographicItem[],
): { label: string; percent: number; widthPct: number }[] {
  const peak = Math.max(...items.map((item) => item.percent), 1);
  return items.map((item) => ({
    label: item.label,
    percent: clampPercent(item.percent),
    widthPct: item.percent > 0 ? Math.max(6, Math.round((item.percent / peak) * 100)) : 0,
  }));
}

const COMPACT_PT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export function formatCompactNumber(value: number): string {
  const safe = Math.max(0, Math.round(value));
  if (safe >= 1_000_000) return `${COMPACT_PT.format(safe / 1_000_000)} mi`;
  if (safe >= 10_000) return `${COMPACT_PT.format(safe / 1_000)} mil`;
  return safe.toLocaleString('pt-BR');
}

// ───────────────────────────────────────────────────────────────────────────────
//  FASE 152 — Formatos de PDF, cor RGB e ciclo de propostas recebidas
// ───────────────────────────────────────────────────────────────────────────────

export const MEDIA_KIT_PDF_FORMATS = ['a4', 'presentation'] as const;
export type MediaKitPdfFormat = (typeof MEDIA_KIT_PDF_FORMATS)[number];

export function isMediaKitPdfFormat(value: unknown): value is MediaKitPdfFormat {
  return value === 'a4' || value === 'presentation';
}

export function mediaKitPdfDimensions(format: MediaKitPdfFormat): {
  widthPt: number;
  heightPt: number;
  label: string;
} {
  if (format === 'presentation') {
    return { widthPt: 960, heightPt: 540, label: 'Apresentação 16:9' };
  }
  return { widthPt: 595.28, heightPt: 841.89, label: 'A4 retrato' };
}

/** Converte `#RRGGBB` em tripla `[r, g, b]` normalizada (`0..1`) para operadores PDF. */
export function hexToPdfRgb(
  hex: string,
  fallback: string = MEDIA_KIT_DEFAULT_COLORS.primary,
): [number, number, number] {
  const safe = sanitizeMediaKitColor(hex, fallback);
  const r = Number.parseInt(safe.slice(1, 3), 16) / 255;
  const g = Number.parseInt(safe.slice(3, 5), 16) / 255;
  const b = Number.parseInt(safe.slice(5, 7), 16) / 255;
  return [
    Math.round(r * 1000) / 1000,
    Math.round(g * 1000) / 1000,
    Math.round(b * 1000) / 1000,
  ];
}

export function isMediaKitInquiryStatus(value: unknown): value is MediaKitInquiryStatus {
  return (
    typeof value === 'string' &&
    (MEDIA_KIT_INQUIRY_STATUSES as readonly string[]).includes(value)
  );
}

export const MEDIA_KIT_INQUIRY_STATUS_META: Readonly<
  Record<MediaKitInquiryStatus, { label: string; tone: 'info' | 'warning' | 'success' | 'neutral' }>
> = {
  NEW: { label: 'Nova', tone: 'info' },
  IN_CONVERSATION: { label: 'Em negociação', tone: 'warning' },
  CONVERTED: { label: 'Convertida em patrocinador', tone: 'success' },
  DECLINED: { label: 'Recusada', tone: 'neutral' },
};

/** Deriva um slug seguro de patrocinador a partir do nome da empresa. */
export function buildSponsorSlugFromCompany(companyName: string, uniqueSuffix: string): string {
  const base = companyName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 88);

  const cleanSuffix = uniqueSuffix
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 8);

  const prefix = base.length >= 2 ? base : 'patrocinador';
  return cleanSuffix ? `${prefix}-${cleanSuffix}` : prefix;
}
