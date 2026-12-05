/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — O SINO DE NOTIFICAÇÕES (FASE 176)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O SINO LÊ OS FATOS QUE JÁ EXISTEM — NÃO HÁ TABELA DE NOTIFICAÇÕES
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A carta concedida está em `user_cards`, o certificado em `certificates`, a
 *  decisão do comitê em `submissions.decisionAt` e os avisos (lista de espera,
 *  vaga retida, decisão de proposta, recado da equipe) em `participant_messages`.
 *  Uma tabela de notificações seria uma SEGUNDA cópia de cada fato, gravada por
 *  cada fluxo — e o dia em que um fluxo esquecesse de gravar, o sino mentiria por
 *  omissão. Lendo a fonte, o sino não diverge da tela que mostra o fato.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  "NOVA" É O QUE CHEGOU DEPOIS DA ÚLTIMA VEZ QUE O SINO FOI ABERTO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Carta e certificado não têm "lido". O que existe para todas as fontes é a hora
 *  do fato, então a regra é uma só: nova = `at > seenAt`, e abrir o sino avança o
 *  `seenAt` (uma coluna no vínculo da pessoa com a instituição). O "lido" do recado
 *  continua sendo da caixa de entrada — abrir o sino não marca recado nenhum.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export type NotificationKind = 'MESSAGE' | 'REPLY' | 'WAITLIST' | 'DECISION' | 'CARD' | 'CERTIFICATE' | 'MISSION';

export interface NotificationItem {
  /** `<fonte>:<id>` — único no sino, estável entre leituras. */
  id: string;
  kind: NotificationKind;
  title: string;
  /** Uma linha de contexto (evento, assunto do recado); pode faltar. */
  detail: string | null;
  /** Caminho DENTRO da instituição (`/cartas/x`), sem o prefixo `/t/<slug>`. */
  path: string;
  at: Date;
}

/** Quantos itens cada fonte entrega, no máximo — e por que isso basta para a contagem. */
export const NOTIFICATION_SOURCE_LIMIT = 10;
/** Quantos itens o painel do sino mostra. */
export const NOTIFICATION_FEED_LIMIT = 8;
/** Fato mais antigo do que isto não é notícia: está na tela dele, não no sino. */
export const NOTIFICATION_WINDOW_DAYS = 60;
/** A partir daqui o selo diz "9+": a pessoa precisa saber que há muito, não quanto. */
export const NOTIFICATION_BADGE_CAP = 9;

/** O início da janela, para o `where` de cada fonte. */
export function notificationWindowStart(now: Date): Date {
  return new Date(now.getTime() - NOTIFICATION_WINDOW_DAYS * 86_400_000);
}

/**
 * O tipo do aviso pela `dedupeKey` — o FATO que o originou já está escrito nela
 * (FASE 15: a chave carrega o fato). Ler a chave evita uma coluna nova só para o
 * ícone, e o que não se reconhece é recado comum: nada inventa um tipo.
 */
export function classifyMessageKind(dedupeKey: string): NotificationKind {
  if (dedupeKey.startsWith('waitlist-promoted-')) return 'WAITLIST';
  if (dedupeKey.startsWith('proposal-decided-')) return 'DECISION';

  return 'MESSAGE';
}

/**
 * O título da missão pronta para resgate (FASE 178 · B3). O XP da missão só entra
 * no RESGATE, e o resgate morava no fim da tela de conquistas: o seed mostrava
 * missões concluídas por várias pessoas e resgatadas por nenhuma.
 */
export function missionReadyTitle(missionName: string): string {
  return `Missão concluída: resgate “${missionName}”`;
}

/**
 * O título da resposta no sino. Para a pessoa, quem respondeu é "a organização"
 * (o nome de quem digitou não importa a ela); para a equipe, é o NOME da pessoa —
 * é ele que diz de quem é a pergunta esperando.
 */
export function replyNotificationTitle(input: { audience: 'PARTICIPANT' | 'TEAM'; personName?: string | null }): string {
  if (input.audience === 'PARTICIPANT') return 'A organização respondeu ao seu recado';
  return `${input.personName?.trim() || 'Um participante'} respondeu`;
}

/** Os status de submissão que são DECISÃO — os outros não entram no sino. */
export const DECIDED_SUBMISSION_STATUSES = ['ACCEPTED', 'REJECTED', 'REVISION_REQUESTED'] as const;

const DECISION_TITLES: Readonly<Record<(typeof DECIDED_SUBMISSION_STATUSES)[number], string>> = {
  ACCEPTED: 'Trabalho aceito',
  REJECTED: 'Decisão do comitê sobre o seu trabalho',
  REVISION_REQUESTED: 'O comitê pediu ajustes no seu trabalho',
};

/**
 * O título da decisão. A rejeição não vai no título: o sino aparece na tela de
 * todo mundo que estiver olhando por cima do ombro, e "rejeitado" em destaque é
 * notícia que a pessoa deve ler na página do trabalho, com o parecer ao lado.
 */
export function decisionTitle(status: string): string {
  return (DECISION_TITLES as Readonly<Record<string, string>>)[status] ?? 'Decisão do comitê';
}

/**
 * As fontes chegam separadas; o sino mostra uma lista só, do mais novo para o mais
 * antigo. O desempate pelo `id` deixa a ordem estável entre leituras — sem ele, dois
 * fatos do mesmo instante trocariam de lugar a cada atualização.
 */
export function mergeNotificationFeed(
  sources: readonly (readonly NotificationItem[])[],
  limit: number = NOTIFICATION_FEED_LIMIT,
): NotificationItem[] {
  return sources
    .flat()
    .sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id))
    .slice(0, limit);
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  A CONTAGEM CABE NOS ITENS LIDOS — SEM UM `COUNT` POR FONTE
 * ─────────────────────────────────────────────────────────────────────────────
 *  Cada fonte entrega os seus `NOTIFICATION_SOURCE_LIMIT` (10) mais novos. Se uma
 *  delas tiver 10 ou mais novidades, a contagem passa de 9 e o selo diz "9+" — o
 *  número exato não aparece em lugar nenhum. Se nenhuma chegar a 10, TODAS as
 *  novidades estão entre os itens lidos. Nos dois casos o selo sai certo, com
 *  quatro consultas em vez de oito.
 */
export function countNewNotifications(
  sources: readonly (readonly NotificationItem[])[],
  seenAt: Date | null,
): number {
  return sources.flat().filter((item) => isNewNotification(item, seenAt)).length;
}

export function isNewNotification(item: NotificationItem, seenAt: Date | null): boolean {
  return seenAt === null || item.at.getTime() > seenAt.getTime();
}

/** O texto do selo: vazio sem novidade, o número até 9, "9+" depois. */
export function notificationBadgeLabel(count: number): string {
  if (count <= 0) return '';

  return count > NOTIFICATION_BADGE_CAP ? `${NOTIFICATION_BADGE_CAP}+` : String(count);
}

/**
 * O nome acessível do botão. O selo é visual; quem usa leitor de tela ouve a
 * contagem no nome do botão — "9+" falado vira "mais de 9".
 */
export function notificationBellLabel(count: number): string {
  if (count <= 0) return 'Notificações';
  if (count === 1) return 'Notificações: 1 nova';
  if (count > NOTIFICATION_BADGE_CAP) return `Notificações: mais de ${NOTIFICATION_BADGE_CAP} novas`;

  return `Notificações: ${count} novas`;
}

/** "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias" — o relógio é parâmetro. */
export function relativeTimeLabel(at: Date, now: Date): string {
  const minutos = Math.floor((now.getTime() - at.getTime()) / 60_000);

  if (minutos < 1) return 'agora';
  if (minutos < 60) return `há ${minutos} min`;

  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;

  const dias = Math.floor(horas / 24);
  if (dias === 1) return 'ontem';

  return `há ${dias} dias`;
}

/** Como o sino descreve cada tipo para leitor de tela (o ícone é decorativo). */
export const NOTIFICATION_KIND_LABELS: Readonly<Record<NotificationKind, string>> = {
  MESSAGE: 'Recado',
  REPLY: 'Resposta na conversa',
  WAITLIST: 'Lista de espera',
  DECISION: 'Decisão do comitê',
  CARD: 'Carta',
  CERTIFICATE: 'Certificado',
  MISSION: 'Missão para resgatar',
};

/** O que a rota devolve ao sino — datas em ISO, porque atravessam o JSON. */
export interface NotificationFeedPayload {
  newCount: number;
  items: {
    id: string;
    kind: NotificationKind;
    title: string;
    detail: string | null;
    href: string;
    at: string;
    isNew: boolean;
  }[];
}
