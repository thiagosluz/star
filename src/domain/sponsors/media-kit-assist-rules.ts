/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Assistente de redação para a Bio do Mídia Kit (FASE 152 · ADR-553)
 *
 *  Regra 100% pura e determinística (sem Prisma, Next ou dependência externa).
 *  Reescreve a bio institucional em português persuasivo para captação de
 *  patrocínio usando os fatos reais preenchidos no editor (marca, nicho, local,
 *  público estimado, alcance, engajamento e horas de conteúdo).
 *
 *  Quando um provedor externo de IA não está configurado no ambiente, esta
 *  função entrega imediatamente o texto refinado sem erro nem custo externo.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { formatCompactNumber } from '@/domain/sponsors/media-kit-rules';

export const MEDIA_KIT_BIO_TONES = ['EXECUTIVE', 'IMPACT', 'INVITING'] as const;
export type MediaKitBioTone = (typeof MEDIA_KIT_BIO_TONES)[number];

export const MEDIA_KIT_BIO_TONE_LABELS: Readonly<Record<MediaKitBioTone, string>> = {
  EXECUTIVE: 'Executivo e institucional',
  IMPACT: 'Foco em alcance e números',
  INVITING: 'Convidativo e próximo',
};

export function isMediaKitBioTone(value: unknown): value is MediaKitBioTone {
  return value === 'EXECUTIVE' || value === 'IMPACT' || value === 'INVITING';
}

export interface ImproveMediaKitBioInput {
  brandName: string;
  niche: string;
  location: string;
  eventPeriodLabel: string;
  currentBio: string;
  expectedAudience: number;
  averageReach: number;
  engagementRate: number;
  contentHours: number;
  pastEditions: number;
  tone?: MediaKitBioTone;
}

function cleanSentence(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function extractCorePitch(rawBio: string, brandName: string): string {
  const cleaned = cleanSentence(rawBio);
  if (cleaned.length < 20) return '';
  const lower = cleaned.toLowerCase();
  const brandLower = brandName.trim().toLowerCase();
  // Evita empilhar aberturas se o usuário clicar em "Melhorar texto" novamente ou trocar o tom.
  if (
    (brandLower && lower.startsWith(`${brandLower} reúne lideranças`)) ||
    (brandLower && lower.startsWith(`${brandLower} é referência em`)) ||
    (brandLower && lower.startsWith(`conheça o ${brandLower}:`))
  ) {
    return '';
  }
  const firstSentence = cleaned.split(/(?<=[.!?])\s+/)[0] ?? cleaned;
  const trimmed = firstSentence.slice(0, 260).replace(/[.!?]+$/, '');
  if (trimmed.toLowerCase() === brandLower) return '';
  return trimmed;
}

/**
 * Gera uma versão refinada da bio do Mídia Kit em português voltada a
 * patrocinadores, preservando a essência do texto atual e destacando os
 * indicadores reais do evento.
 */
export function improveMediaKitBioLocal(input: ImproveMediaKitBioInput): string {
  const tone: MediaKitBioTone = isMediaKitBioTone(input.tone) ? input.tone : 'EXECUTIVE';
  const brand = cleanSentence(input.brandName) || 'Nosso evento';
  const niche = cleanSentence(input.niche) || 'tecnologia, educação e inovação';
  const location = cleanSentence(input.location);
  const period = cleanSentence(input.eventPeriodLabel);
  const corePitch = extractCorePitch(input.currentBio, brand);

  const audience = Math.max(0, Math.round(input.expectedAudience || 0));
  const reach = Math.max(0, Math.round(input.averageReach || 0));
  const engagement = Math.max(0, Math.min(100, Number(input.engagementRate) || 0));
  const hours = Math.max(0, Math.round(input.contentHours || 0));
  const editions = Math.max(0, Math.round(input.pastEditions || 0));

  const placeAndTime = [location, period].filter(Boolean).join(' · ');
  const metricFragments: string[] = [];
  if (audience > 0) metricFragments.push(`${formatCompactNumber(audience)} participantes estimados`);
  if (reach > 0) metricFragments.push(`alcance médio de ${formatCompactNumber(reach)} pessoas`);
  if (hours > 0) metricFragments.push(`${hours}h de programação`);
  if (engagement > 0) metricFragments.push(`${engagement.toLocaleString('pt-BR')}% de engajamento`);

  const metricsLine =
    metricFragments.length > 0
      ? `A edição projeta ${metricFragments.join(', ')}.`
      : 'A programação conecta decisões estratégicas, conteúdo aplicado e networking qualificado.';

  if (tone === 'IMPACT') {
    const opening = `${brand} é referência em ${niche}${placeAndTime ? ` (${placeAndTime})` : ''}${editions > 1 ? `, chegando à sua ${editions}ª edição` : ''}.`;
    const middle = corePitch ? `${corePitch}.` : '';
    const closing = `${metricsLine} Patrocine e posicione sua marca diante de um público altamente engajado com ativações presenciais e digitais mensuráveis.`;
    return cleanSentence([opening, middle, closing].filter(Boolean).join(' ')).slice(0, 1150);
  }

  if (tone === 'INVITING') {
    const opening = `Conheça o ${brand}: um encontro de ${niche}${placeAndTime ? ` realizado em ${placeAndTime}` : ''}, criado para aproximar pessoas, ideias e marcas parceiras.`;
    const middle = corePitch ? `${corePitch}.` : '';
    const closing = `${metricsLine} Venha construir essa experiência conosco e criar conexões genuínas com a comunidade.`;
    return cleanSentence([opening, middle, closing].filter(Boolean).join(' ')).slice(0, 1150);
  }

  // EXECUTIVE (padrão)
  const opening = `${brand} reúne lideranças, especialistas e comunidade em torno de ${niche}${placeAndTime ? ` (${placeAndTime})` : ''}${editions > 1 ? `, consolidado em ${editions} edições` : ''}.`;
  const middle = corePitch ? `${corePitch}.` : '';
  const closing = `${metricsLine} Oferecemos cotas sob medida para marcas que buscam visibilidade qualificada, geração de leads e associação institucional de alto valor.`;
  return cleanSentence([opening, middle, closing].filter(Boolean).join(' ')).slice(0, 1150);
}
