import { formatShortDatePtBr, formatTimePtBr, formatDateTimePtBr } from '@/domain/shared/date-format';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Como a tela "Minhas conquistas" apresenta o que já sabe (FASE 194)
 *
 *  Nenhuma regra aqui inventa dado: missões, extrato e ranking chegam prontos dos
 *  serviços. O que estas funções decidem é a LEITURA — em que ordem a pessoa vê as
 *  missões, quando uma frase repete outra, qual missão não é para ela. Ficam no
 *  domínio porque cada uma é uma decisão de produto com caso de borda, e caso de
 *  borda se prova sem navegador.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

// ───────────────────────────────────────────────────────────────────────────────
//  1. As missões em grupos pela situação
// ───────────────────────────────────────────────────────────────────────────────
/**
 * A lista única tratava igual a missão pronta para resgatar e a que nem começou:
 * seis cartões do mesmo tamanho, e a pergunta "o que eu faço agora?" sem resposta.
 * Os grupos seguem a ordem da ação: resgatar (o prêmio está parado), continuar (já
 * começou), começar, e por último o que já acabou.
 */
export type MissionBoardSection = 'READY' | 'IN_PROGRESS' | 'AVAILABLE' | 'DONE';

export const MISSION_BOARD_SECTIONS: readonly MissionBoardSection[] = ['READY', 'IN_PROGRESS', 'AVAILABLE', 'DONE'];

export const MISSION_BOARD_LABELS: Readonly<Record<MissionBoardSection, string>> = {
  READY: 'Prontas para resgatar',
  IN_PROGRESS: 'Em andamento',
  AVAILABLE: 'Para começar',
  DONE: 'Concluídas',
};

export interface MissionBoardInput {
  status: string;
  claimable: boolean;
  progress: number;
  locked: boolean;
}

/**
 * - O resgate disponível vence tudo: é dinheiro na mesa.
 * - Travada (FASE 180) vai para "Para começar" — no FIM dele, pela ordem que já chega —,
 *   e nunca para "Em andamento": o progresso dela não conta enquanto a anterior não acabar.
 * - Expirada é passado: fica com as concluídas, recolhida.
 * - "Em andamento" exige progresso de verdade; `IN_PROGRESS` com 0 é só o rótulo do banco.
 */
export function missionBoardSection(mission: MissionBoardInput): MissionBoardSection {
  if (mission.claimable) return 'READY';
  if (mission.status === 'CLAIMED' || mission.status === 'EXPIRED' || mission.status === 'COMPLETED') return 'DONE';
  if (!mission.locked && mission.progress > 0) return 'IN_PROGRESS';
  return 'AVAILABLE';
}

/** Os grupos NÃO vazios, na ordem da ação, cada um com a ordem em que as missões chegaram. */
export function splitMissionBoard<T extends MissionBoardInput>(
  missions: readonly T[],
): { section: MissionBoardSection; label: string; missions: T[] }[] {
  return MISSION_BOARD_SECTIONS.map((section) => ({
    section,
    label: MISSION_BOARD_LABELS[section],
    missions: missions.filter((mission) => missionBoardSection(mission) === section),
  })).filter((group) => group.missions.length > 0);
}

// ───────────────────────────────────────────────────────────────────────────────
//  2. O prazo dito como gente diz
// ───────────────────────────────────────────────────────────────────────────────
/**
 * "Até 21/12/2026, 21:00" obriga a pessoa a conferir o calendário para saber que é
 * hoje. A missão diária é justamente a que vence no dia: "Termina hoje às 21:00".
 * O dia é o do FUSO DO EVENTO (o mesmo que o serviço usa para fechar a janela) —
 * comparar no fuso do servidor faria a missão "terminar amanhã" às 22h em Salvador.
 */
export function missionDeadlineLabel(expiresAt: Date, now: Date, timeZone: string): string {
  const day = formatShortDatePtBr(expiresAt, timeZone);
  const time = formatTimePtBr(expiresAt, timeZone);
  if (day === formatShortDatePtBr(now, timeZone)) return `Termina hoje às ${time}`;
  if (day === formatShortDatePtBr(new Date(now.getTime() + 24 * 60 * 60 * 1000), timeZone)) {
    return `Termina amanhã às ${time}`;
  }
  return `Até ${formatDateTimePtBr(expiresAt, timeZone)}`;
}

// ───────────────────────────────────────────────────────────────────────────────
//  3. Uma frase por missão
// ───────────────────────────────────────────────────────────────────────────────
const NUMBER_WORDS: Readonly<Record<string, string>> = {
  um: '1',
  uma: '1',
  dois: '2',
  duas: '2',
  tres: '3',
  quatro: '4',
  cinco: '5',
  seis: '6',
  sete: '7',
  oito: '8',
  nove: '9',
  dez: '10',
};

/** Sem acento, sem pontuação, caixa baixa e número por extenso virando algarismo. */
export function comparableText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => NUMBER_WORDS[word] ?? word)
    .join(' ');
}

/**
 * A descrição é o texto da instituição; a instrução ("Conclua 2 pareceres") é a regra
 * que o progresso mede. Quando a descrição já CONTÉM a instrução, a segunda linha só
 * repetia a primeira ("Faça o credenciamento no evento." / "Faça o credenciamento no
 * evento") — e ela sai. Quando diz outra coisa, as duas ficam: a instrução é o que o
 * contador "0 de 3" está contando, e esconder isso seria esconder a regra.
 */
export function missionTextView(input: { description: string | null; instruction: string }): {
  description: string | null;
  instruction: string | null;
} {
  const description = input.description?.trim() || null;
  if (!description) return { description: null, instruction: input.instruction };
  const contains = comparableText(description).includes(comparableText(input.instruction));
  return { description, instruction: contains ? null : input.instruction };
}

// ───────────────────────────────────────────────────────────────────────────────
//  4. A missão que a pessoa não pode cumprir
// ───────────────────────────────────────────────────────────────────────────────
/**
 * "Conclua dois pareceres" aparecia para o participante que nunca vai receber um
 * trabalho para avaliar, com um atalho para uma tela que o menu esconde dele (F185 ·
 * ADR-665). A missão de público restrito só aparece para quem é desse público — com
 * uma exceção: o que a pessoa JÁ fez (progresso ou resgate) nunca some, porque sumir
 * com a conquista de alguém que deixou de revisar seria apagar história.
 */
export function isMissionForViewer(input: {
  audience: 'REVIEWER' | null;
  canReview: boolean;
  progress: number;
  status: string;
}): boolean {
  if (input.audience !== 'REVIEWER' || input.canReview) return true;
  return input.progress > 0 || input.status === 'COMPLETED' || input.status === 'CLAIMED';
}

// ───────────────────────────────────────────────────────────────────────────────
//  5. O extrato sem eco
// ───────────────────────────────────────────────────────────────────────────────
/**
 * O motivo gravado no lançamento repete o rótulo e o valor: "Credenciamento no evento"
 * em cima, "Credenciamento no evento · 50 XP" embaixo e "+50" ao lado. O detalhe útil
 * é o que SOBRA — a atividade, o trabalho, o evento.
 *
 * - O " · N XP" do fim sai (o valor já está na coluna).
 * - Igual ao rótulo: não há detalhe.
 * - Começa pelo rótulo: fica o resto ("Inscrição confirmada" + "em atividade").
 * - Traz " — ": fica o que vem depois ("Credenciamento — Minicurso: Escrita científica").
 * - Fora disso, o motivo inteiro, que é texto de quem lançou (ajuste, sorteio, bônus).
 */
export function xpEntryDetail(reason: string | null, label: string): string | null {
  if (!reason) return null;
  const cleaned = reason.replace(/\s*·\s*[+-]?[\d.]+\s*XP\s*$/i, '').trim();
  if (!cleaned) return null;

  const reasonKey = comparableText(cleaned);
  const labelKey = comparableText(label);
  if (reasonKey === labelKey) return null;

  if (labelKey && reasonKey.startsWith(`${labelKey} `)) {
    const words = cleaned.split(/\s+/);
    const tail = words.slice(label.trim().split(/\s+/).length).join(' ').trim();
    return tail ? capitalize(tail) : null;
  }

  const dash = cleaned.split(' — ');
  if (dash.length > 1) return dash.slice(1).join(' — ').trim() || null;

  return cleaned;
}

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase('pt-BR') + text.slice(1);
}

// ───────────────────────────────────────────────────────────────────────────────
//  6. O painel de nível sem número repetido
// ───────────────────────────────────────────────────────────────────────────────
/**
 * "1.510 XP no total · 1.510 XP nesta temporada" e "Ofensiva 1" + "Maior ofensiva:
 * 1 dia": dois números iguais em lugares diferentes fazem a pessoa procurar a
 * diferença que não existe. A temporada só aparece quando difere do total; a maior
 * ofensiva, quando é maior que a atual.
 */
export function xpPanelExtras(input: {
  totalXp: number;
  seasonXp: number;
  currentStreak: number;
  longestStreak: number;
}): { showSeason: boolean; showLongestStreak: boolean } {
  return {
    showSeason: input.seasonXp !== input.totalXp,
    showLongestStreak: input.longestStreak > input.currentStreak,
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  7. A sua posição quando você não está no topo
// ───────────────────────────────────────────────────────────────────────────────
/**
 * O ranking mostra as 8 primeiras posições; quem estava em 14º abria a lista e não se
 * achava. A linha "Você · 14º" aparece abaixo — só quando a pessoa pontuou e não está
 * entre as mostradas (se está, a linha da lista já é dela).
 */
export function rankingSelfRow(input: {
  shownUserIds: readonly string[];
  userId: string;
  position: number | null;
  xp: number;
}): { position: number; xp: number } | null {
  if (input.position === null || input.xp <= 0) return null;
  if (input.shownUserIds.includes(input.userId)) return null;
  return { position: input.position, xp: input.xp };
}

// ───────────────────────────────────────────────────────────────────────────────
//  8. O extrato completo, por página
// ───────────────────────────────────────────────────────────────────────────────
export const XP_HISTORY_PAGE_SIZE = 25;

/** A página pedida na URL, presa entre 1 e a última; lixo vira 1. */
export function xpHistoryPage(raw: string | undefined, total: number): { page: number; pages: number; skip: number } {
  const pages = Math.max(1, Math.ceil(Math.max(0, total) / XP_HISTORY_PAGE_SIZE));
  const parsed = Number.parseInt(raw ?? '', 10);
  const page = Number.isFinite(parsed) ? Math.min(Math.max(1, parsed), pages) : 1;
  return { page, pages, skip: (page - 1) * XP_HISTORY_PAGE_SIZE };
}
