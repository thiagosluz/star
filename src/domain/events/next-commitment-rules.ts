/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  "O QUE EU FAÇO AGORA?" — O PRÓXIMO COMPROMISSO (FASE 184 · ADR-653)
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O painel do participante mostrava atalhos e o nível, e não respondia a pergunta
 *  de quem abre o celular no dia do evento: qual é a minha próxima atividade, onde
 *  e a que horas.
 *
 *  A regra escolhe UM compromisso entre as inscrições com vaga garantida:
 *
 *    • só conta o que ainda não terminou — o que está acontecendo AGORA vem antes
 *      do que começa depois;
 *    • a atividade vence a inscrição do evento: "Minicurso de Rust, Lab 3, 14:00"
 *      diz mais do que "Congresso, de 17 a 19/12". A inscrição do evento só aparece
 *      quando não há atividade pela frente;
 *    • vaga retida (`PENDING`) e lista de espera não são compromisso: a pessoa ainda
 *      não tem lugar, e quem fala disso é o bloco de prazos.
 *
 *  O rótulo do horário sai no fuso do EVENTO (ADR-638), com o dia escrito quando
 *  não é hoje.
 */
import { dateTimeFormat } from '@/domain/shared/intl-format';

export interface CommitmentCandidate {
  status: string;
  isEventRegistration: boolean;
  activityTitle: string;
  activityStartsAt: Date;
  activityEndsAt: Date | null;
  activityRoomName: string | null;
  eventId: string;
  eventTitle: string;
  eventSlug: string;
  eventStartsAt: Date;
  eventEndsAt: Date;
  eventTimezone: string;
  eventVenueName: string | null;
}

export interface NextCommitment {
  title: string;
  eventId: string;
  eventTitle: string;
  eventSlug: string;
  /** "Agora, até 11:00" · "Hoje, 14:00" · "qui., 17/12, 09:00". */
  whenLabel: string;
  /** Sala da atividade ou local do evento; `null` quando ninguém informou. */
  place: string | null;
  isLive: boolean;
  isEvent: boolean;
}

const COM_VAGA = new Set(['CONFIRMED', 'ATTENDED']);

function dayKey(date: Date, timeZone: string): string {
  return dateTimeFormat('pt-BR', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function hora(date: Date, timeZone: string): string {
  return dateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit' }).format(date);
}

function diaCurto(date: Date, timeZone: string): string {
  return dateTimeFormat('pt-BR', { timeZone, weekday: 'short', day: '2-digit', month: '2-digit' }).format(date);
}

export function commitmentWhenLabel(startsAt: Date, endsAt: Date, timeZone: string, now: Date): string {
  if (now >= startsAt && now < endsAt) {
    const fimHoje = dayKey(endsAt, timeZone) === dayKey(now, timeZone);
    return fimHoje ? `Agora, até ${hora(endsAt, timeZone)}` : `Agora, até ${diaCurto(endsAt, timeZone)}`;
  }
  if (dayKey(startsAt, timeZone) === dayKey(now, timeZone)) return `Hoje, ${hora(startsAt, timeZone)}`;
  return `${diaCurto(startsAt, timeZone)}, ${hora(startsAt, timeZone)}`;
}

export function nextCommitment(
  registrations: readonly CommitmentCandidate[],
  now: Date,
): NextCommitment | null {
  const comVaga = registrations.filter((registration) => COM_VAGA.has(registration.status));

  const atividades = comVaga
    .filter((registration) => !registration.isEventRegistration)
    .map((registration) => ({
      registration,
      startsAt: registration.activityStartsAt,
      endsAt: registration.activityEndsAt ?? registration.activityStartsAt,
    }))
    .filter((item) => item.endsAt > now)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());

  const primeira = atividades[0];
  if (primeira) {
    const { registration } = primeira;
    return {
      title: registration.activityTitle,
      eventId: registration.eventId,
      eventTitle: registration.eventTitle,
      eventSlug: registration.eventSlug,
      whenLabel: commitmentWhenLabel(primeira.startsAt, primeira.endsAt, registration.eventTimezone, now),
      place: registration.activityRoomName ?? registration.eventVenueName,
      isLive: now >= primeira.startsAt,
      isEvent: false,
    };
  }

  const evento = comVaga
    .filter((registration) => registration.isEventRegistration && registration.eventEndsAt > now)
    .sort((a, b) => a.eventStartsAt.getTime() - b.eventStartsAt.getTime())[0];
  if (!evento) return null;
  return {
    title: evento.eventTitle,
    eventId: evento.eventId,
    eventTitle: evento.eventTitle,
    eventSlug: evento.eventSlug,
    whenLabel: commitmentWhenLabel(evento.eventStartsAt, evento.eventEndsAt, evento.eventTimezone, now),
    place: evento.eventVenueName,
    isLive: now >= evento.eventStartsAt,
    isEvent: true,
  };
}

/**
 * ─── "SEU CERTIFICADO ESTÁ PRONTO" ───────────────────────────────────────────
 *  O certificado emitido nos últimos 30 dias é novidade e merece o topo do painel;
 *  depois disso ele mora em "Certificados" e o painel não repete o aviso para
 *  sempre.
 */
export const READY_CERTIFICATE_WINDOW_DAYS = 30;

export function recentCertificate<T extends { issuedAt: Date }>(certificates: readonly T[], now: Date): T | null {
  const limite = now.getTime() - READY_CERTIFICATE_WINDOW_DAYS * 86_400_000;
  return (
    [...certificates]
      .filter((certificate) => certificate.issuedAt.getTime() >= limite && certificate.issuedAt <= now)
      .sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime())[0] ?? null
  );
}
