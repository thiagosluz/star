/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — A conversa do recado (FASE 56 · dívida E45)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE A RESPOSTA APONTA PARA O RECADO RAIZ
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A alternativa era apontar para a mensagem respondida, formando uma ÁRVORE. Numa
 *  caixa de entrada, árvore é o que ninguém quer: para desenhar uma conversa é preciso
 *  percorrer os filhos nível a nível, e a pergunta "esta conversa foi respondida?"
 *  deixa de ter resposta em uma consulta.
 *
 *  Com o ponteiro para a RAIZ, a conversa é uma LISTA de duas consultas
 *  (`parentId = raiz`) — e é isso que faz o indicador "respondeu" ser barato tanto na
 *  caixa de entrada quanto na ficha da pessoa.
 *
 *  A regra é pura e vive aqui porque DUAS telas dependem dela: quem grava a resposta e
 *  quem lê a conversa. Duas implementações divergiriam na primeira manutenção.
 */

/** Teto do corpo da resposta — o mesmo do recado (a coluna é `VarChar(2000)`). */
export const MAX_MESSAGE_BODY_LENGTH = 2000;

/** Teto do assunto, com o prefixo de resposta já contado. */
export const MAX_SUBJECT_LENGTH = 140;

export type ThreadDirection = 'OUTBOUND' | 'INBOUND';

export interface ThreadMessage {
  id: string;
  parentId: string | null;
  direction: ThreadDirection;
}

/**
 * A raiz da conversa: a própria mensagem, quando ela é o recado original; o pai,
 * quando ela já é uma resposta.
 */
export function threadRootFor(message: { id: string; parentId: string | null }): string {
  return message.parentId ?? message.id;
}

/**
 * O assunto da resposta.
 *
 * O prefixo `Re:` é acrescentado UMA vez: responder a uma resposta não pode produzir
 * `Re: Re: Re:`. E o resultado é truncado no teto da coluna — assunto de 140 caracteres
 * com o prefixo estouraria o banco, e o erro apareceria como falha de gravação, não como
 * mensagem longa demais.
 */
export function replySubjectFor(subject: string): string {
  const trimmed = subject.trim();
  const prefixed = /^re:/i.test(trimmed) ? trimmed : `Re: ${trimmed}`;

  return prefixed.slice(0, MAX_SUBJECT_LENGTH);
}

/**
 * A conversa tem resposta DA PESSOA?
 *
 * É o indicador que a ficha da instituição mostra. A direção é o que decide — nunca a
 * contagem de mensagens: uma conversa com duas mensagens da instituição não foi
 * respondida.
 */
export function hasParticipantReply(thread: readonly ThreadMessage[]): boolean {
  return thread.some((message) => message.direction === 'INBOUND');
}

/** Quando a pessoa respondeu pela última vez — `null` quando não respondeu. */
export function lastParticipantReplyAt(
  thread: readonly (ThreadMessage & { sentAt: Date })[],
): Date | null {
  const replies = thread
    .filter((message) => message.direction === 'INBOUND')
    .map((message) => message.sentAt);

  if (replies.length === 0) return null;

  return replies.reduce((latest, current) => (current > latest ? current : latest));
}

/**
 * O corpo da resposta é aceitável?
 *
 * Devolve o motivo em vez de `boolean` porque quem chama tem de DIZER à pessoa o que
 * está errado: "escreva a resposta" e "sua resposta passou do limite" são correções
 * diferentes.
 */
export type ReplyBodyProblem = 'EMPTY' | 'TOO_LONG' | null;

export function replyBodyProblem(body: string): ReplyBodyProblem {
  const trimmed = body.trim();

  if (trimmed.length === 0) return 'EMPTY';
  if (trimmed.length > MAX_MESSAGE_BODY_LENGTH) return 'TOO_LONG';

  return null;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  A CONVERSA TEM FIM
// ═══════════════════════════════════════════════════════════════════════════════
//
//  A conversa ficava aberta para sempre: um recado de seis meses atrás continuava
//  pedindo resposta, e um aviso em massa para 300 pessoas aceitava 300 conversas sem
//  ninguém ter escolhido isso. Agora ela termina de três jeitos:
//
//    • a equipe marca como RESOLVIDA (`closedAt`) — e pode reabrir;
//    • ela se encerra sozinha depois de `CONVERSATION_IDLE_DAYS` sem mensagem nova.
//      Isso é DERIVADO aqui, na leitura, e não gravado por uma rotina: não há job
//      para esquecer de rodar, e uma mensagem nova da equipe a reanima sem passo extra;
//    • o recado nasceu SEM resposta (`allowReplies = false`) — é um aviso.

/** Dias sem mensagem nova até a conversa se encerrar sozinha. */
export const CONVERSATION_IDLE_DAYS = 14;

const DAY_MS = 86_400_000;

export type ConversationState = 'OPEN' | 'RESOLVED' | 'IDLE' | 'NO_REPLIES';

export interface ConversationStateInput {
  closedAt: Date | null;
  allowReplies: boolean;
  /** A mensagem mais recente da conversa (recado ou resposta, de qualquer lado). */
  lastMessageAt: Date;
  now: Date;
}

export function conversationState(input: ConversationStateInput): ConversationState {
  if (!input.allowReplies) return 'NO_REPLIES';
  if (input.closedAt) return 'RESOLVED';
  if (input.now.getTime() - input.lastMessageAt.getTime() > CONVERSATION_IDLE_DAYS * DAY_MS) return 'IDLE';
  return 'OPEN';
}

/** Quando a conversa aberta se encerra sozinha, se ninguém escrever. */
export function conversationIdleAt(lastMessageAt: Date): Date {
  return new Date(lastMessageAt.getTime() + CONVERSATION_IDLE_DAYS * DAY_MS);
}

/** A PESSOA pode responder? Só com a conversa aberta. */
export function participantCanReply(state: ConversationState): boolean {
  return state === 'OPEN';
}

/**
 * A EQUIPE pode responder? Sim, menos quando ELA marcou como resolvida (aí o gesto
 * é reabrir — responder sem reabrir deixaria a pessoa ver uma pergunta numa conversa
 * que diz "resolvida"). Responder numa conversa parada a reanima; num aviso sem
 * resposta, transforma-o em conversa só do lado da equipe — continua permitido.
 */
export function teamCanReply(state: ConversationState): boolean {
  return state !== 'RESOLVED';
}

/**
 * A conversa espera a ORGANIZAÇÃO: a última palavra é da pessoa e a conversa não
 * foi resolvida. É o filtro "aguardando resposta" da equipe.
 */
export function awaitsTeam(input: {
  state: ConversationState;
  lastDirection: ThreadDirection;
}): boolean {
  return input.lastDirection === 'INBOUND' && input.state !== 'RESOLVED';
}

/** A frase do estado — a mesma para as duas telas (caixa da pessoa e ficha). */
export function conversationStateLabel(input: {
  state: ConversationState;
  closedAtLabel?: string | null;
  idleAtLabel?: string | null;
  audience: 'PARTICIPANT' | 'TEAM';
}): string {
  switch (input.state) {
    case 'NO_REPLIES':
      return input.audience === 'PARTICIPANT' ? 'Este recado é um aviso e não recebe respostas.' : 'Aviso sem resposta';
    case 'RESOLVED':
      return input.closedAtLabel
        ? `Conversa encerrada pela organização em ${input.closedAtLabel.replace(/\.$/, '')}.`
        : 'Conversa encerrada pela organização.';
    case 'IDLE':
      return `Conversa encerrada depois de ${CONVERSATION_IDLE_DAYS} dias sem mensagens.`;
    case 'OPEN':
      return input.idleAtLabel
        ? `Aberta · encerra sozinha em ${input.idleAtLabel} se ninguém escrever`
        : 'Aberta';
  }
}

/**
 * O complemento do selo de estado na ficha — o selo já diz "Resolvida"; aqui vai
 * só o que ele não diz (quando, por quem, até quando). Uma frase repetindo o selo
 * no rodapé da conversa era o mesmo fato duas vezes.
 */
export function conversationStateDetail(input: {
  state: ConversationState;
  closedAtLabel?: string | null;
  closedByName?: string | null;
  idleAtLabel?: string | null;
}): string {
  switch (input.state) {
    case 'RESOLVED':
      return [input.closedAtLabel ? `em ${input.closedAtLabel}` : null, input.closedByName ? `por ${input.closedByName}` : null]
        .filter(Boolean)
        .join(' ');
    case 'IDLE':
      return `após ${CONVERSATION_IDLE_DAYS} dias sem mensagens`;
    case 'NO_REPLIES':
      return 'não aceita resposta da pessoa';
    case 'OPEN':
      return input.idleAtLabel ? `encerra sozinha em ${input.idleAtLabel} se ninguém escrever` : '';
  }
}

/** O padrão do "Permitir respostas": recado individual sim, envio em massa não. */
export function defaultAllowReplies(recipients: number): boolean {
  return recipients <= 1;
}
