/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Os fatos que movem a gamificação, num catálogo só (FASE 178 · ADR-624)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  Até a F177 o mesmo fato tinha um nome por tela: "Credenciamento" no formulário
 *  de carta, "Credenciamento no evento" no de missão e no extrato, "Faça o
 *  credenciamento no evento" na missão do participante, "Você fez o credenciamento"
 *  no verso da carta — quatro mapas, cada um numa ordem, e o álbum ainda mostrava o
 *  enum cru ("activity completion") porque nenhum dos quatro servia para ele.
 *
 *  Aqui cada fato declara, uma vez:
 *    • o NOME curto (seletor do organizador, catálogo, extrato de XP);
 *    • a INSTRUÇÃO ao participante, no singular e no plural ("Participe de 3
 *      atividades" — a missão de meta 3 dizia "uma atividade");
 *    • a FRASE da carta ganha (verso e e-mail), quando o fato concede carta;
 *    • ONDE a pessoa faz isso (o botão da missão), quando existe uma tela;
 *    • se vale como gatilho de missão, de carta, ou dos dois.
 *
 *  A ordem da lista É a ordem da jornada (inscrição → credenciamento → presença →
 *  trabalho → parecer → certificado → pesquisa), e os dois seletores a seguem.
 *
 *  Este arquivo só importa TIPOS de `types.ts`: `types.ts` deriva valores daqui, e
 *  um import de valor no sentido contrário criaria um ciclo em tempo de execução.
 */
import type { CardTrigger, XpSourceKind } from '@/domain/gamification/types';

/** Condição numérica que alguns gatilhos de carta exigem (FASE 178 · A5). */
export type CardConditionField = 'threshold' | 'streak' | 'level';

export interface FactDestination {
  /** Texto do botão da missão. */
  label: string;
  /** Caminho dentro da instituição (vai depois de `/t/<slug>`). */
  path: string;
  /** Quando a missão é de UM evento e o fato acontece numa tela do evento. */
  eventPath?: (eventSlug: string) => string;
}

export interface GamificationFact {
  id: string;
  label: string;
  /** `many` leva `{n}` no lugar da quantidade. */
  instruction: { one: string; many: string };
  /** Frase da carta ganha por este fato — `null` quando o fato não concede carta. */
  earned: string | null;
  xpSource: XpSourceKind | null;
  /** Origem de XP que pode virar gatilho de missão. */
  missionEligible: boolean;
  cardTrigger: CardTrigger | null;
  condition: CardConditionField | null;
  destination: FactDestination | null;
  /**
   * Quem pode cumprir a missão deste fato (FASE 194 · ADR-694). Sem o campo, todo mundo.
   * `REVIEWER`: só quem avalia trabalhos — o participante comum via "Conclua dois
   * pareceres" e um atalho para uma tela que o menu esconde dele.
   */
  audience?: 'REVIEWER';
}

const AGENDA: FactDestination = { label: 'Ver minha agenda', path: '/minha-agenda' };

export const GAMIFICATION_FACTS: readonly GamificationFact[] = [
  {
    id: 'registration-confirmed',
    label: 'Inscrição confirmada',
    instruction: { one: 'Confirme sua inscrição', many: 'Confirme {n} inscrições' },
    earned: 'Sua inscrição foi confirmada',
    xpSource: 'REGISTRATION_CONFIRMED',
    missionEligible: true,
    cardTrigger: 'REGISTRATION_CONFIRMED',
    condition: null,
    destination: { label: 'Ver minhas inscrições', path: '/minhas-inscricoes' },
  },
  {
    id: 'checkin',
    label: 'Credenciamento no evento',
    instruction: { one: 'Faça o credenciamento no evento', many: 'Faça {n} credenciamentos' },
    earned: 'Você fez o credenciamento no evento',
    xpSource: 'CHECKIN',
    missionEligible: true,
    cardTrigger: 'CHECKIN',
    condition: null,
    destination: { label: 'Ver meu crachá', path: '/meu-cracha' },
  },
  {
    id: 'activity-attendance',
    label: 'Presença em atividade',
    instruction: { one: 'Participe de uma atividade', many: 'Participe de {n} atividades' },
    earned: 'Você participou de uma atividade',
    xpSource: 'ACTIVITY_ATTENDANCE',
    missionEligible: true,
    cardTrigger: 'ACTIVITY_COMPLETION',
    condition: null,
    destination: AGENDA,
  },
  {
    id: 'mini-course-completion',
    label: 'Conclusão de minicurso',
    instruction: { one: 'Conclua um minicurso', many: 'Conclua {n} minicursos' },
    earned: 'Você concluiu um minicurso',
    xpSource: 'MINI_COURSE_COMPLETION',
    missionEligible: true,
    cardTrigger: 'MINI_COURSE_COMPLETION',
    condition: null,
    destination: AGENDA,
  },
  {
    id: 'event-attendance-full',
    label: 'Presença em todo o evento',
    instruction: {
      one: 'Esteja em todas as atividades do evento',
      many: 'Esteja em todas as atividades de {n} eventos',
    },
    earned: 'Você esteve em todas as atividades do evento',
    xpSource: null,
    missionEligible: false,
    cardTrigger: 'EVENT_ATTENDANCE_FULL',
    condition: null,
    destination: AGENDA,
  },
  {
    id: 'sponsor-qr',
    label: 'Visita a patrocinador',
    instruction: {
      one: 'Visite o estande de um patrocinador',
      many: 'Visite {n} estandes de patrocinadores',
    },
    earned: 'Você visitou um patrocinador do evento',
    xpSource: 'SPONSOR_QR',
    missionEligible: true,
    cardTrigger: 'SPONSOR_QR',
    condition: null,
    /** A leitura é no estande, com a câmera: não há tela para onde mandar a pessoa. */
    destination: null,
  },
  {
    id: 'submission-submitted',
    label: 'Trabalho submetido',
    instruction: { one: 'Submeta um trabalho', many: 'Submeta {n} trabalhos' },
    earned: 'Você submeteu um trabalho',
    xpSource: 'SUBMISSION_SUBMITTED',
    missionEligible: true,
    cardTrigger: 'SUBMISSION_SUBMITTED',
    condition: null,
    destination: { label: 'Submeter trabalho', path: '/submissoes/nova' },
  },
  {
    id: 'submission-accepted',
    label: 'Trabalho aceito',
    instruction: { one: 'Tenha um trabalho aceito', many: 'Tenha {n} trabalhos aceitos' },
    earned: 'Seu trabalho foi aceito',
    xpSource: 'SUBMISSION_ACCEPTED',
    missionEligible: true,
    cardTrigger: 'SUBMISSION_ACCEPTED',
    condition: null,
    destination: { label: 'Ver minhas submissões', path: '/submissoes' },
  },
  {
    id: 'review-completed',
    label: 'Parecer concluído',
    instruction: { one: 'Conclua um parecer', many: 'Conclua {n} pareceres' },
    earned: 'Você concluiu um parecer',
    xpSource: 'REVIEW_COMPLETED',
    missionEligible: true,
    cardTrigger: 'REVIEW_COMPLETED',
    condition: null,
    destination: { label: 'Ver meus pareceres', path: '/revisoes' },
    audience: 'REVIEWER',
  },
  {
    id: 'reviewer-top',
    label: 'Destaque entre os revisores',
    instruction: {
      one: 'Seja escolhido destaque entre os revisores',
      many: 'Seja escolhido destaque entre os revisores {n} vezes',
    },
    earned: 'Você foi destaque entre os revisores do evento',
    xpSource: null,
    missionEligible: false,
    cardTrigger: 'REVIEWER_TOP',
    condition: null,
    destination: { label: 'Ver meus pareceres', path: '/revisoes' },
    audience: 'REVIEWER',
  },
  {
    id: 'certificate-issued',
    label: 'Certificado emitido',
    instruction: { one: 'Emita um certificado', many: 'Emita {n} certificados' },
    earned: 'Você emitiu um certificado',
    xpSource: 'CERTIFICATE_ISSUED',
    missionEligible: true,
    cardTrigger: 'CERTIFICATE_ISSUED',
    condition: null,
    destination: { label: 'Ver meus certificados', path: '/certificados' },
  },
  {
    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  `BONUS` É A PESQUISA DE SATISFAÇÃO (FASE 178 · ADR-626)
     * ─────────────────────────────────────────────────────────────────────────────
     *  A F43 aposentou `BONUS` como gatilho porque ninguém o emitia; a F153 passou a
     *  creditar o XP da pesquisa respondida com ele, e o formulário continuou dizendo
     *  que não havia emissor. Hoje a pesquisa é o ÚNICO emissor — a catraca em
     *  `catracas-de-codigo` prende isso: um segundo emissor faria a missão "responda
     *  à pesquisa" avançar com outro fato.
     */
    id: 'survey-answered',
    label: 'Pesquisa de satisfação respondida',
    instruction: {
      one: 'Responda à pesquisa de satisfação',
      many: 'Responda a {n} pesquisas de satisfação',
    },
    earned: null,
    xpSource: 'BONUS',
    missionEligible: true,
    cardTrigger: null,
    condition: null,
    destination: {
      label: 'Responder à pesquisa',
      path: '/minhas-inscricoes',
      eventPath: (eventSlug) => `/eventos/${eventSlug}/pesquisa`,
    },
  },
  {
    id: 'raffle-won',
    label: 'Sorteio ganho',
    instruction: { one: 'Seja sorteado numa rodada', many: 'Seja sorteado em {n} rodadas' },
    earned: 'Você foi sorteado numa rodada do evento',
    xpSource: 'RAFFLE_WON',
    missionEligible: true,
    cardTrigger: 'RAFFLE_WON',
    condition: null,
    destination: null,
  },
  {
    id: 'mission-claimed',
    label: 'Missão resgatada',
    instruction: { one: 'Resgate outra missão', many: 'Resgate {n} missões' },
    earned: null,
    xpSource: 'TASK_COMPLETED',
    missionEligible: true,
    cardTrigger: null,
    condition: null,
    destination: null,
  },
  {
    id: 'level-up',
    label: 'Subida de nível',
    instruction: { one: 'Suba de nível', many: 'Chegue ao nível {n}' },
    earned: 'Você subiu de nível',
    xpSource: null,
    missionEligible: false,
    cardTrigger: 'LEVEL_UP',
    condition: 'level',
    destination: null,
  },
  {
    id: 'streak',
    label: 'Ofensiva (dias seguidos)',
    instruction: { one: 'Participe dias seguidos', many: 'Participe {n} dias seguidos' },
    earned: 'Você manteve a sequência de participação',
    xpSource: null,
    missionEligible: false,
    cardTrigger: 'STREAK',
    condition: 'streak',
    destination: null,
  },
  {
    id: 'xp-threshold',
    label: 'Meta de XP',
    instruction: { one: 'Alcance a meta de XP', many: 'Alcance {n} XP' },
    earned: 'Você alcançou a meta de XP',
    xpSource: null,
    missionEligible: false,
    cardTrigger: 'XP_THRESHOLD',
    condition: 'threshold',
    destination: null,
  },
  /**
   * A coleção do evento (FASE 180 · ADR-634): a carta-bônus cai sozinha quando a
   * pessoa passa a ter todas as cartas do evento da carta. Não é missão — a meta é o
   * álbum, e o álbum já mostra quanto falta.
   */
  {
    id: 'collection-complete',
    label: 'Coleção do evento completa',
    instruction: { one: 'Complete a coleção de cartas do evento', many: 'Complete {n} coleções de cartas' },
    earned: 'Você completou a coleção de cartas do evento',
    xpSource: null,
    missionEligible: false,
    cardTrigger: 'COLLECTION_COMPLETE',
    condition: null,
    destination: { label: 'Ver meu álbum', path: '/cartas' },
  },
  /** Repetidas viram XP (FASE 180 · ADR-635): aparece no extrato; não é gatilho de nada. */
  {
    id: 'card-trade',
    label: 'Troca de cartas repetidas',
    instruction: { one: 'Troque cartas repetidas', many: 'Troque cartas repetidas {n} vezes' },
    earned: null,
    xpSource: 'CARD_TRADE',
    missionEligible: false,
    cardTrigger: null,
    condition: null,
    destination: { label: 'Ver meu álbum', path: '/cartas' },
  },
  {
    id: 'manual-grant',
    label: 'Concessão pela organização',
    instruction: { one: 'Concedida pela organização', many: 'Concedida pela organização' },
    earned: 'A organização concedeu esta carta a você',
    xpSource: null,
    missionEligible: false,
    cardTrigger: 'MANUAL_GRANT',
    condition: null,
    destination: null,
  },
  /**
   * As três abaixo existem no livro-razão e precisam de NOME no extrato, mas não são
   * fatos que alguém "conquista": nem missão, nem carta.
   *   • o AJUSTE é a correção da equipe (até a F177 era gatilho de missão — uma
   *     correção de saldo fazia missão andar, ADR-626);
   *   • a INDICAÇÃO nunca teve emissor (F43);
   *   • o ESTORNO devolve o XP de uma inscrição cancelada (F50).
   */
  {
    id: 'admin-adjustment',
    label: 'Ajuste administrativo',
    instruction: { one: 'Ajuste da organização', many: 'Ajuste da organização' },
    earned: null,
    xpSource: 'ADMIN_ADJUSTMENT',
    missionEligible: false,
    cardTrigger: null,
    condition: null,
    destination: null,
  },
  {
    id: 'referral',
    label: 'Indicação',
    instruction: { one: 'Indique alguém', many: 'Indique {n} pessoas' },
    earned: null,
    xpSource: 'REFERRAL',
    missionEligible: false,
    cardTrigger: null,
    condition: null,
    destination: null,
  },
  {
    id: 'registration-reverted',
    label: 'Estorno de inscrição cancelada',
    instruction: { one: 'Estorno de inscrição cancelada', many: 'Estorno de inscrição cancelada' },
    earned: null,
    xpSource: 'REGISTRATION_REVERTED',
    missionEligible: false,
    cardTrigger: null,
    condition: null,
    destination: null,
  },
];

/** Gatilhos que o formulário de missão oferece, na ordem da jornada. */
export const MISSION_TRIGGER_KINDS: readonly XpSourceKind[] = GAMIFICATION_FACTS.flatMap((fact) =>
  fact.missionEligible && fact.xpSource ? [fact.xpSource] : [],
);

/** Gatilhos de carta, na ordem da jornada (o enum do banco segue na ordem de criação). */
export const CARD_TRIGGER_ORDER: readonly CardTrigger[] = GAMIFICATION_FACTS.flatMap((fact) =>
  fact.cardTrigger ? [fact.cardTrigger] : [],
);

export function factForXpSource(source: string): GamificationFact | null {
  return GAMIFICATION_FACTS.find((fact) => fact.xpSource === source) ?? null;
}

/** O público da missão pelo gatilho dela; `null` = qualquer pessoa. */
export function missionAudience(trigger: string): 'REVIEWER' | null {
  return factForXpSource(trigger)?.audience ?? null;
}

export function factForCardTrigger(trigger: string): GamificationFact | null {
  return GAMIFICATION_FACTS.find((fact) => fact.cardTrigger === trigger) ?? null;
}

function withCount(fact: GamificationFact, count: number): string {
  const n = Number.isFinite(count) ? Math.max(1, Math.floor(count)) : 1;
  return n === 1 ? fact.instruction.one : fact.instruction.many.replace('{n}', String(n));
}

/**
 * A instrução da missão como a pessoa lê: com a QUANTIDADE da meta e os filtros.
 *
 * "Participe de 3 atividades do tipo Minicurso com pelo menos 30 minutos" — a
 * lista do organizador mostrava "meta 1 de MINI_COURSE" e a do participante,
 * "Participe de uma atividade", para a mesma missão de meta 3.
 */
export function missionInstruction(input: {
  trigger: string;
  count: number;
  activityTypeLabel?: string | null;
  minutes?: number | null;
}): string {
  const fact = factForXpSource(input.trigger);
  if (!fact) return 'Complete a missão';

  let text = withCount(fact, input.count);
  if (input.activityTypeLabel) text += ` do tipo ${input.activityTypeLabel}`;
  if (input.minutes && input.minutes > 0) text += ` com pelo menos ${input.minutes} minutos`;
  return text;
}

/** Para onde o botão da missão leva — `null` quando o fato não acontece numa tela. */
export function missionDestination(
  trigger: string,
  eventSlug: string | null,
): { label: string; path: string } | null {
  const destination = factForXpSource(trigger)?.destination ?? null;
  if (!destination) return null;

  const path = eventSlug && destination.eventPath ? destination.eventPath(eventSlug) : destination.path;
  return { label: destination.label, path };
}

/** Frase da carta ganha por este gatilho (verso, celebração e e-mail). */
export function cardEarnedPhrase(trigger: string): string {
  return factForCardTrigger(trigger)?.earned ?? 'Conquista desbloqueada';
}

/**
 * Como ganhar uma carta que a pessoa ainda não tem — o que o álbum mostra no lugar
 * vazio. Usa a condição gravada ("Alcance 1000 XP"), porque "Meta de XP" sozinho
 * não diz quanto falta.
 */
export function cardHowToEarn(input: {
  trigger: string;
  condition: unknown;
  /** A carta é prêmio de uma missão visível: a missão é o caminho. */
  rewardOfMission?: string | null;
}): string {
  if (input.rewardOfMission) return `Complete a missão “${input.rewardOfMission}”`;

  const fact = factForCardTrigger(input.trigger);
  if (!fact) return 'Conquista especial';

  if (fact.condition) {
    const value = readConditionNumber(input.condition, fact.condition);
    if (value !== null && value > 0) return fact.instruction.many.replace('{n}', String(value));
  }
  return fact.instruction.one;
}

function readConditionNumber(condition: unknown, field: CardConditionField): number | null {
  if (!condition || typeof condition !== 'object') return null;
  const value = Number((condition as Record<string, unknown>)[field]);
  return Number.isFinite(value) ? Math.floor(value) : null;
}

// ───────────────────────────────────────────────────────────────────────────────
//  De onde veio a carta (o verso) — FASE 178 · ADR-625
// ───────────────────────────────────────────────────────────────────────────────
/**
 * O resgate de missão concede a carta-prêmio com o gatilho de concessão manual e
 * guarda a origem em `sourceRef = "task:<id do progresso>"` desde a FASE 5. O verso
 * lia só o gatilho e dizia "A organização concedeu esta carta a você" a quem a
 * ganhou numa missão. A origem já estava gravada; faltava lê-la — e por isso a
 * correção vale também para as cartas concedidas antes desta fase.
 */
export const MISSION_SOURCE_REF_PREFIX = 'task:';

export function missionProgressIdFromSourceRef(sourceRef: string | null | undefined): string | null {
  if (!sourceRef || !sourceRef.startsWith(MISSION_SOURCE_REF_PREFIX)) return null;
  const id = sourceRef.slice(MISSION_SOURCE_REF_PREFIX.length).trim();
  return id.length > 0 ? id : null;
}

/** A holográfica que veio de 3 repetidas (F180 · ADR-635): `sourceRef = "troca:<id>"`. */
export const CARD_TRADE_SOURCE_REF_PREFIX = 'troca:';

export function cardProvenance(input: {
  source: string;
  sourceRef?: string | null;
  missionName?: string | null;
}): string {
  if (input.sourceRef?.startsWith(CARD_TRADE_SOURCE_REF_PREFIX)) {
    return 'Trocada por 3 cópias repetidas';
  }
  if (missionProgressIdFromSourceRef(input.sourceRef)) {
    return input.missionName ? `Prêmio da missão “${input.missionName}”` : 'Prêmio de uma missão';
  }
  return cardEarnedPhrase(input.source);
}
