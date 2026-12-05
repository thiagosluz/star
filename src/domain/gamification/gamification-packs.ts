/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Pacotes prontos de gamificação (FASE 179 · ADR-632)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  A tela vazia de Missões e de Cartas era uma barreira: o organizador precisava
 *  saber que gatilho existe, que meta é razoável e que carta combina com qual
 *  missão — antes de ver qualquer coisa funcionando. O pacote é o mesmo espírito
 *  dos templates de evento da F176: uma COMPOSIÇÃO do que já existe (os fatos do
 *  catálogo da F178, a condição validada de `buildCardTriggerCondition`), aplicada
 *  em um clique e editável depois como qualquer missão ou carta.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O PACOTE PREENCHE O VAZIO — NUNCA SOBRESCREVE (a régua da F176)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  `planGamificationPack` decide item a item: identificador que já existe no
 *  catálogo (inclusive arquivado — o índice único também cobre a linha excluída) é
 *  PULADO e relatado, nunca regravado. Aplicar duas vezes não duplica nada.
 *
 *  Cada gatilho do pacote é um fato que ACONTECE por ação de quem participa (o
 *  catálogo diz isso em `missionEligible`); uma catraca de unidade prende que o
 *  pacote nunca use gatilho legado — a lição da F178, em que missão com "Ajuste
 *  administrativo" ficava parada para sempre.
 */
import type { CardRarity, CardTrigger, TaskKind, XpSourceKind } from '@/domain/gamification/types';
import { buildCardTriggerCondition, type CardDistribution } from '@/domain/gamification/card-distribution-rules';
import { pluralPt } from '@/domain/shared/text-rules';

export const GAMIFICATION_PACK_IDS = ['SIMPOSIO', 'SEMANA_ACADEMICA', 'WORKSHOP'] as const;
export type GamificationPackId = (typeof GAMIFICATION_PACK_IDS)[number];

export interface PackCard {
  /** Identificador-base; o do evento ganha sufixo (ver `packSlug`). */
  slug: string;
  name: string;
  description: string;
  rarity: CardRarity;
  trigger: CardTrigger;
  distribution: Exclude<CardDistribution, 'UP_TO'>;
  /** 1–99; ausente = sempre cai. */
  chancePercent?: number;
}

export interface PackMission {
  slug: string;
  name: string;
  description: string;
  kind: Extract<TaskKind, 'ONE_OFF' | 'DAILY'>;
  trigger: XpSourceKind;
  count: number;
  xpReward: number;
  /** `slug` de uma carta DESTE pacote, entregue como prêmio do resgate. */
  rewardCard?: string;
  autoClaim?: boolean;
}

export interface GamificationPack {
  id: GamificationPackId;
  label: string;
  description: string;
  cards: readonly PackCard[];
  missions: readonly PackMission[];
}

const SURVEY: PackMission = {
  slug: 'sua-opiniao-conta',
  name: 'Sua opinião conta',
  description: 'Responda à pesquisa de satisfação do evento.',
  kind: 'ONE_OFF',
  trigger: 'BONUS',
  count: 1,
  xpReward: 30,
};

const CERTIFICATE: PackMission = {
  slug: 'certificado-na-mao',
  name: 'Certificado na mão',
  description: 'Receba o seu certificado de participação.',
  kind: 'ONE_OFF',
  trigger: 'CERTIFICATE_ISSUED',
  count: 1,
  xpReward: 40,
};

export const GAMIFICATION_PACKS: readonly GamificationPack[] = [
  {
    id: 'SIMPOSIO',
    label: 'Simpósio',
    description: 'Para evento científico: presença, trabalho submetido, pareceres e certificado.',
    cards: [
      {
        slug: 'primeira-chegada',
        name: 'Primeira Chegada',
        description: 'Fez o credenciamento no simpósio.',
        rarity: 'COMMON',
        trigger: 'CHECKIN',
        distribution: 'ONCE',
      },
      {
        slug: 'autor-do-simposio',
        name: 'Autor do Simpósio',
        description: 'Submeteu um trabalho.',
        rarity: 'RARE',
        trigger: 'SUBMISSION_SUBMITTED',
        distribution: 'ONCE',
      },
      {
        slug: 'guardiao-do-metodo',
        name: 'Guardião do Método',
        description: 'Concluiu pareceres para o comitê.',
        rarity: 'EPIC',
        trigger: 'REVIEW_COMPLETED',
        distribution: 'ONCE',
        chancePercent: 50,
      },
      {
        slug: 'veterano-do-simposio',
        name: 'Veterano do Simpósio',
        description: 'Prêmio de quem esteve em três atividades.',
        rarity: 'EPIC',
        trigger: 'MANUAL_GRANT',
        distribution: 'ONCE',
      },
      {
        slug: 'voz-da-comunidade',
        name: 'Voz da Comunidade',
        description: 'Prêmio de quem respondeu à pesquisa.',
        rarity: 'RARE',
        trigger: 'MANUAL_GRANT',
        distribution: 'ONCE',
      },
    ],
    missions: [
      {
        slug: 'presenca-tripla',
        name: 'Presença tripla',
        description: 'Participe de três atividades do simpósio.',
        kind: 'ONE_OFF',
        trigger: 'ACTIVITY_ATTENDANCE',
        count: 3,
        xpReward: 60,
        rewardCard: 'veterano-do-simposio',
      },
      {
        slug: 'primeiro-trabalho',
        name: 'Primeiro trabalho',
        description: 'Submeta um trabalho para o simpósio.',
        kind: 'ONE_OFF',
        trigger: 'SUBMISSION_SUBMITTED',
        count: 1,
        xpReward: 50,
      },
      {
        slug: 'parecerista',
        name: 'Parecerista',
        description: 'Conclua dois pareceres para o comitê.',
        kind: 'ONE_OFF',
        trigger: 'REVIEW_COMPLETED',
        count: 2,
        xpReward: 60,
      },
      { ...SURVEY, rewardCard: 'voz-da-comunidade' },
      CERTIFICATE,
    ],
  },
  {
    id: 'SEMANA_ACADEMICA',
    label: 'Semana Acadêmica',
    description: 'Para vários dias de programação: presença diária, minicursos, estandes e sorteio.',
    cards: [
      {
        slug: 'calouro',
        name: 'Calouro',
        description: 'Confirmou a inscrição na semana.',
        rarity: 'COMMON',
        trigger: 'REGISTRATION_CONFIRMED',
        distribution: 'ONCE',
      },
      {
        slug: 'mao-na-massa',
        name: 'Mão na Massa',
        description: 'Concluiu um minicurso.',
        rarity: 'RARE',
        trigger: 'MINI_COURSE_COMPLETION',
        distribution: 'ONCE',
      },
      {
        slug: 'cacador-de-estandes',
        name: 'Caçador de Estandes',
        description: 'Visitou o estande de um patrocinador.',
        rarity: 'COMMON',
        trigger: 'SPONSOR_QR',
        distribution: 'ONCE',
      },
      {
        slug: 'maratonista',
        name: 'Maratonista',
        description: 'Prêmio de quem esteve em cinco atividades.',
        rarity: 'EPIC',
        trigger: 'MANUAL_GRANT',
        distribution: 'ONCE',
      },
      {
        slug: 'sortudo',
        name: 'Sortudo',
        description: 'Ganhou um sorteio da semana.',
        rarity: 'LEGENDARY',
        trigger: 'RAFFLE_WON',
        distribution: 'EVERY_TIME',
      },
    ],
    missions: [
      {
        slug: 'maratona',
        name: 'Maratona',
        description: 'Participe de cinco atividades da semana.',
        kind: 'ONE_OFF',
        trigger: 'ACTIVITY_ATTENDANCE',
        count: 5,
        xpReward: 80,
        rewardCard: 'maratonista',
      },
      {
        slug: 'minicurso',
        name: 'Minicurso',
        description: 'Conclua um minicurso.',
        kind: 'ONE_OFF',
        trigger: 'MINI_COURSE_COMPLETION',
        count: 1,
        xpReward: 50,
      },
      {
        slug: 'visite-3-estandes',
        name: 'Visite 3 estandes',
        description: 'Leia o QR de três estandes de patrocinadores.',
        kind: 'ONE_OFF',
        trigger: 'SPONSOR_QR',
        count: 3,
        xpReward: 40,
      },
      {
        slug: 'presenca-diaria',
        name: 'Presença diária',
        description: 'Participe de uma atividade hoje.',
        kind: 'DAILY',
        trigger: 'ACTIVITY_ATTENDANCE',
        count: 1,
        xpReward: 15,
      },
      SURVEY,
    ],
  },
  {
    id: 'WORKSHOP',
    label: 'Workshop rápido',
    description: 'Para um encontro curto: chegar, ficar até o fim, opinar e levar o certificado.',
    cards: [
      {
        slug: 'participante-do-workshop',
        name: 'Participante',
        description: 'Fez o credenciamento no workshop.',
        rarity: 'COMMON',
        trigger: 'CHECKIN',
        distribution: 'ONCE',
      },
      {
        slug: 'concluinte',
        name: 'Concluinte',
        description: 'Prêmio de quem esteve na atividade do começo ao fim.',
        rarity: 'RARE',
        trigger: 'MANUAL_GRANT',
        distribution: 'ONCE',
      },
    ],
    missions: [
      {
        slug: 'inscricao-confirmada',
        name: 'Inscrição confirmada',
        description: 'Confirme a sua inscrição no workshop.',
        kind: 'ONE_OFF',
        trigger: 'REGISTRATION_CONFIRMED',
        count: 1,
        xpReward: 10,
        /** Um marco, não um feito: ninguém precisa apertar "Resgatar" por ele. */
        autoClaim: true,
      },
      {
        slug: 'do-comeco-ao-fim',
        name: 'Do começo ao fim',
        description: 'Participe da atividade do workshop.',
        kind: 'ONE_OFF',
        trigger: 'ACTIVITY_ATTENDANCE',
        count: 1,
        xpReward: 40,
        rewardCard: 'concluinte',
      },
      SURVEY,
      CERTIFICATE,
    ],
  },
];

export function findGamificationPack(id: string): GamificationPack | null {
  return GAMIFICATION_PACKS.find((pack) => pack.id === id) ?? null;
}

/**
 * O identificador no catálogo. Com evento, ganha um sufixo curto do evento: o
 * mesmo pacote em dois eventos não colide, e o sufixo é estável — aplicar de novo
 * no mesmo evento encontra o que já existe e pula.
 */
export function packSlug(base: string, eventSuffix: string | null): string {
  return eventSuffix ? `${base}-${eventSuffix}` : base;
}

/** Os 8 primeiros caracteres do UUID do evento, sem hífen. */
export function packEventSuffix(eventId: string | null): string | null {
  return eventId ? eventId.replace(/-/g, '').slice(0, 8).toLowerCase() : null;
}

export interface PlannedPackCard extends PackCard {
  finalSlug: string;
  triggerCondition: Record<string, number>;
}

export interface PlannedPackMission extends PackMission {
  finalSlug: string;
  /** O identificador FINAL da carta de prêmio (existente ou criada agora). */
  rewardCardSlug: string | null;
}

export interface GamificationPackPlan {
  cards: PlannedPackCard[];
  missions: PlannedPackMission[];
  /** Identificadores que já existiam e ficaram como estavam. */
  skipped: string[];
}

export function planGamificationPack(
  pack: GamificationPack,
  input: { eventId: string | null; existingCardSlugs: ReadonlySet<string>; existingMissionSlugs: ReadonlySet<string> },
): GamificationPackPlan {
  const suffix = packEventSuffix(input.eventId);
  const skipped: string[] = [];

  const cards: PlannedPackCard[] = [];
  for (const card of pack.cards) {
    const finalSlug = packSlug(card.slug, suffix);
    if (input.existingCardSlugs.has(finalSlug)) {
      skipped.push(finalSlug);
      continue;
    }
    const built = buildCardTriggerCondition({
      trigger: card.trigger,
      threshold: null,
      streak: null,
      level: null,
      chance: card.chancePercent ? String(card.chancePercent) : null,
      distribution: card.distribution,
      perUserMax: null,
    });
    /** O pacote é constante deste código: condição inválida é defeito, e o teste a prende. */
    if (!built.ok) throw new Error(`Carta do pacote com condição inválida: ${card.slug}`);
    cards.push({ ...card, finalSlug, triggerCondition: built.condition });
  }

  const missions: PlannedPackMission[] = [];
  for (const mission of pack.missions) {
    const finalSlug = packSlug(mission.slug, suffix);
    if (input.existingMissionSlugs.has(finalSlug)) {
      skipped.push(finalSlug);
      continue;
    }
    missions.push({
      ...mission,
      finalSlug,
      /** A carta pulada (já existia) continua sendo o prêmio: o identificador é o mesmo. */
      rewardCardSlug: mission.rewardCard ? packSlug(mission.rewardCard, suffix) : null,
    });
  }

  return { cards, missions, skipped };
}

/** "Pacote Simpósio aplicado: 5 cartas e 5 missões criadas." — com o que foi pulado. */
export function packAppliedMessage(label: string, plan: { cards: number; missions: number; skipped: number }): string {
  /** Só cita o que foi criado: "1 carta e 0 missões criada" era o que a primeira versão dizia. */
  const parts = [
    plan.cards > 0 ? pluralPt(plan.cards, 'carta', 'cartas') : null,
    plan.missions > 0 ? pluralPt(plan.missions, 'missão', 'missões') : null,
  ].filter((part): part is string => part !== null);
  const total = plan.cards + plan.missions;
  const created = total === 0 ? 'nada novo a criar' : `${parts.join(' e ')} ${total === 1 ? 'criada' : 'criadas'}`;
  const skipped =
    plan.skipped === 0
      ? ''
      : plan.skipped === 1
        ? ' 1 item já existia e ficou como estava.'
        : ` ${plan.skipped} itens já existiam e ficaram como estavam.`;
  return `Pacote ${label} aplicado: ${created}.${skipped}`;
}
