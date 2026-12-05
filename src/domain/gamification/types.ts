/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Tipos do domínio de gamificação
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE O DOMÍNIO REDECLARA OS ENUMS DO BANCO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O domínio não importa o cliente Prisma (regra das fases anteriores: regra de
 *  negócio não depende de ORM). Os tipos abaixo espelham os enums do schema e são
 *  estruturalmente idênticos a eles, então a camada de aplicação passa um valor
 *  do domínio para o banco sem conversão.
 *
 *  O preço é manter os dois lados em sincronia. O teste de contrato
 *  (`tests/unit/gamification-contract.test.ts`) compara esta lista com o schema e
 *  falha se alguém adicionar um valor só de um lado.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { cardEarnedPhrase } from '@/domain/gamification/gamification-facts';

/** O que gerou o crédito de XP. Espelha `enum XpSourceKind`. */
export type XpSourceKind =
  | 'CHECKIN'
  | 'ACTIVITY_ATTENDANCE'
  | 'MINI_COURSE_COMPLETION'
  | 'SUBMISSION_SUBMITTED'
  | 'SUBMISSION_ACCEPTED'
  | 'REVIEW_COMPLETED'
  | 'TASK_COMPLETED'
  | 'BONUS'
  | 'ADMIN_ADJUSTMENT'
  | 'REFERRAL'
  /** Visita ao estande por QR do patrocinador (FASE 42). */
  | 'SPONSOR_QR'
  /** Inscrição confirmada — no evento ou numa atividade (FASE 43). */
  | 'REGISTRATION_CONFIRMED'
  /** Certificado emitido para a própria pessoa (FASE 43). */
  | 'CERTIFICATE_ISSUED'
  /** Posição premiada numa rodada de sorteio (FASE 43). */
  | 'RAFFLE_WON'
  /**
   * ESTORNO da inscrição confirmada (FASE 50 · dívida E59).
   *
   * É a origem do lançamento NEGATIVO que devolve o XP de uma vaga cancelada. Existe
   * separada de `ADMIN_ADJUSTMENT` porque a trilha precisa dizer POR QUE o saldo caiu —
   * "ajuste administrativo" esconderia a causa. E não é gatilho de carta nem de missão:
   * ninguém ganha nada por cancelar.
   */
  | 'REGISTRATION_REVERTED'
  /**
   * Troca de três cópias repetidas de uma carta por XP (FASE 180 · ADR-635). Origem
   * própria para o extrato dizer de onde o XP veio; o valor é explícito (depende da
   * raridade da carta trocada).
   */
  | 'CARD_TRADE';

export const XP_SOURCE_KINDS: readonly XpSourceKind[] = [
  'CHECKIN',
  'ACTIVITY_ATTENDANCE',
  'MINI_COURSE_COMPLETION',
  'SUBMISSION_SUBMITTED',
  'SUBMISSION_ACCEPTED',
  'REVIEW_COMPLETED',
  'TASK_COMPLETED',
  'BONUS',
  'ADMIN_ADJUSTMENT',
  'REFERRAL',
  'SPONSOR_QR',
  'REGISTRATION_CONFIRMED',
  'CERTIFICATE_ISSUED',
  'RAFFLE_WON',
  'REGISTRATION_REVERTED',
  'CARD_TRADE',
];

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  AS ORIGENS QUE O FORMULÁRIO DE MISSÃO PODE OFERECER (FASE 43 → 178)
 * ─────────────────────────────────────────────────────────────────────────────
 *  Só entra a origem que ALGUM caminho do sistema emite de verdade e que faz
 *  sentido como conquista. Desde a FASE 178 a lista sai do catálogo de fatos
 *  (`gamification-facts.ts`), na ordem da jornada: `BONUS` voltou (é a pesquisa de
 *  satisfação, F153) e `ADMIN_ADJUSTMENT` saiu (correção de saldo não é conquista).
 *
 *  O teste `gamification-facts.test.ts` fecha a união: toda origem está em UMA das
 *  três listas — oferecida, aposentada ou emitida-sem-missão.
 */
export { MISSION_TRIGGER_KINDS } from '@/domain/gamification/gamification-facts';
/** Origens que existem no enum mas NÃO têm emissor: não viram missão. */
export const RETIRED_XP_SOURCE_KINDS: readonly XpSourceKind[] = ['REFERRAL'];

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  A TERCEIRA CATEGORIA: TEM EMISSOR, E MESMO ASSIM NÃO VIRA MISSÃO (FASE 50)
 * ─────────────────────────────────────────────────────────────────────────────
 *  `RETIRED` quer dizer "ninguém emite". O estorno da inscrição cancelada é o
 *  contrário: alguém emite (o cancelamento), e ele **não pode** ser oferecido como
 *  gatilho de missão — ninguém "conquista" devolver XP, e uma missão que progredisse
 *  com cancelamento seria um incentivo perverso.
 *
 *  A lista existe para que a ausência seja uma DECISÃO registrada, e não um
 *  esquecimento: sem ela, o estorno ficaria no limbo entre "aposentada" (mentira: tem
 *  emissor) e "sumida em silêncio" (era o defeito que o teste desta lista prendia).
 */
export const NON_MISSION_XP_SOURCE_KINDS: readonly XpSourceKind[] = [
  'REGISTRATION_REVERTED',
  /** FASE 178 · ADR-626: a correção de saldo feita pela equipe não faz missão andar. */
  'ADMIN_ADJUSTMENT',
  /**
   * FASE 180 · ADR-635: trocar repetidas é gastar o que já se ganhou. Missão que
   * andasse com a troca pagaria duas vezes pela mesma carta.
   */
  'CARD_TRADE',
];

/** Raridade da carta. Espelha `enum CardRarity`. */
export type CardRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC';

export const CARD_RARITIES: readonly CardRarity[] = [
  'COMMON',
  'RARE',
  'EPIC',
  'LEGENDARY',
  'MYTHIC',
];

/** Gatilho de distribuição da carta. Espelha `enum CardTrigger`. */
export type CardTrigger =
  | 'CHECKIN'
  | 'ACTIVITY_COMPLETION'
  | 'MINI_COURSE_COMPLETION'
  | 'SUBMISSION_ACCEPTED'
  | 'SUBMISSION_SUBMITTED'
  | 'REVIEW_COMPLETED'
  | 'REVIEWER_TOP'
  | 'XP_THRESHOLD'
  | 'LEVEL_UP'
  | 'MANUAL_GRANT'
  | 'STREAK'
  | 'EVENT_ATTENDANCE_FULL'
  /** Carta concedida ao ler o QR de um patrocinador (FASE 42). */
  | 'SPONSOR_QR'
  /** Inscrição confirmada no evento ou numa atividade (FASE 43). */
  | 'REGISTRATION_CONFIRMED'
  /** Certificado emitido (FASE 43). */
  | 'CERTIFICATE_ISSUED'
  /** Posição premiada numa rodada de sorteio (FASE 43). */
  | 'RAFFLE_WON'
  /** Carta-bônus de quem tem todas as cartas do evento (FASE 180 · ADR-634). */
  | 'COLLECTION_COMPLETE';

export const CARD_TRIGGERS: readonly CardTrigger[] = [
  'CHECKIN',
  'ACTIVITY_COMPLETION',
  'MINI_COURSE_COMPLETION',
  'SUBMISSION_ACCEPTED',
  'SUBMISSION_SUBMITTED',
  'REVIEW_COMPLETED',
  'REVIEWER_TOP',
  'XP_THRESHOLD',
  'LEVEL_UP',
  'MANUAL_GRANT',
  'STREAK',
  'EVENT_ATTENDANCE_FULL',
  'SPONSOR_QR',
  'REGISTRATION_CONFIRMED',
  'CERTIFICATE_ISSUED',
  'RAFFLE_WON',
  'COLLECTION_COMPLETE',
];

/**
 * Rótulo do gatilho em português — o "porquê" que a pessoa lê ao ganhar a carta.
 *
 * Mora no domínio, e não na tela, porque o e-mail de conquista (FASE 15) precisa da
 * MESMA frase que a celebração na tela. Duas listas divergiriam na primeira vez que
 * alguém ajustasse uma delas.
 */
export const CARD_TRIGGER_LABELS: Readonly<Record<CardTrigger, string>> = Object.fromEntries(
  CARD_TRIGGERS.map((trigger) => [trigger, cardEarnedPhrase(trigger)]),
) as Record<CardTrigger, string>;

export function cardTriggerLabel(trigger: string): string {
  return cardEarnedPhrase(trigger);
}

/** Tipo de missão. Espelha `enum TaskKind`. */
export type TaskKind = 'DAILY' | 'WEEKLY' | 'EVENT_LONG' | 'ONE_OFF' | 'ACHIEVEMENT';

export const TASK_KINDS: readonly TaskKind[] = [
  'DAILY',
  'WEEKLY',
  'EVENT_LONG',
  'ONE_OFF',
  'ACHIEVEMENT',
];

/** Estado do progresso de uma missão. Espelha `enum TaskProgressStatus`. */
export type TaskProgressStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CLAIMED'
  | 'EXPIRED';

export const TASK_PROGRESS_STATUSES: readonly TaskProgressStatus[] = [
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETED',
  'CLAIMED',
  'EXPIRED',
];

/** Tipo de atividade usado nos filtros de meta das missões. */
export type ActivityType =
  | 'LECTURE'
  | 'MINI_COURSE'
  | 'WORKSHOP'
  | 'ROUND_TABLE'
  | 'HACKATHON'
  | 'POSTER_SESSION'
  | 'ORAL_PRESENTATION'
  | 'CULTURAL'
  | 'OTHER';

export const ACTIVITY_TYPES: readonly ActivityType[] = [
  'LECTURE',
  'MINI_COURSE',
  'WORKSHOP',
  'ROUND_TABLE',
  'HACKATHON',
  'POSTER_SESSION',
  'ORAL_PRESENTATION',
  'CULTURAL',
  'OTHER',
];
