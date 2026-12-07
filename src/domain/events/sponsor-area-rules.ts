/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — O que a área do patrocinador diz sobre o patrocínio (FASE 185 · ADR-662)
 *
 *  A lista "Eventos" da área saía dos QR codes: patrocinador ligado ao Congresso
 *  e ainda sem QR lia "Nenhum evento com QR cadastrado ainda" — não via QUAL evento
 *  patrocina. E o atalho do painel prometia "QR do estande" a quem não tinha QR.
 *
 *  O evento do patrocínio tem três fontes, nesta ordem: o próprio patrocinador
 *  (`sponsors.eventId`), a cota (`sponsor_tiers.eventId`) e os QR codes. Sem
 *  nenhuma, o patrocínio é da INSTITUIÇÃO — e a frase diz isso, em vez de "nenhum".
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { pluralPt } from '@/domain/shared/text-rules';

export const INSTITUTION_WIDE_SPONSORSHIP = 'Patrocínio da instituição, sem evento específico';

/** Os títulos dos eventos patrocinados, sem repetição, na ordem das fontes. */
export function sponsoredEventTitles(input: {
  readonly sponsorEventTitle: string | null;
  readonly tierEventTitle: string | null;
  readonly qrEventTitles: readonly string[];
}): string[] {
  const titles = [input.sponsorEventTitle, input.tierEventTitle, ...input.qrEventTitles].filter(
    (title): title is string => typeof title === 'string' && title.trim().length > 0,
  );
  return [...new Set(titles)];
}

/** A linha "Eventos" da área. */
export function sponsoredEventsLine(titles: readonly string[]): string {
  return titles.length > 0 ? titles.join(' · ') : INSTITUTION_WIDE_SPONSORSHIP;
}

/**
 * O fato do atalho do painel: quem, onde e — só se existir — quantos QR.
 *
 * "Instituto X — Congresso de Tecnologia · 2 QR do estande". Sem QR, a frase
 * termina no evento: prometer a peça que não existe era o defeito.
 */
export function sponsorShortcutFact(
  accesses: readonly { readonly sponsorName: string; readonly eventTitles: readonly string[]; readonly qrCount: number }[],
): string {
  const names = accesses.map((access) => access.sponsorName).join(' · ');
  const titles = [...new Set(accesses.flatMap((access) => access.eventTitles))];
  const qrCount = accesses.reduce((total, access) => total + access.qrCount, 0);

  const where = titles.length > 0 ? titles.join(' · ') : 'patrocínio da instituição';
  const qr = qrCount > 0 ? ` · ${pluralPt(qrCount, 'QR code do estande', 'QR codes do estande')}` : '';

  return `${names} — ${where}${qr}`;
}
