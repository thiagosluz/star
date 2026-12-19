/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — O que o celular e o navegador mostram quando o sino ganha novidade
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O TEXTO É GENÉRICO DE PROPÓSITO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A notificação passa pelos servidores do Google e aparece na tela BLOQUEADA. Por isso
 *  ela diz o TIPO do fato e nada do conteúdo: nem o assunto do recado, nem o título do
 *  trabalho, nem o nome da carta (que ainda é surpresa). Quem quer saber abre o app.
 *
 *  Vários fatos na mesma passada viram UM aviso: um check-in pode dar carta e missão
 *  no mesmo instante, e dois toques seguidos no bolso são incômodo, não informação.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { tenantPath } from '../tenancy/resolution';
import type { NotificationItem, NotificationKind } from './notification-bell-rules';

/**
 * Até quanto tempo depois um fato ainda é aviso. Cobre o worker parado num deploy; mais
 * que isso, a pessoa já viu na tela, e ligar o worker não pode despejar o atraso nela.
 */
export const PUSH_WINDOW_MS = 2 * 60 * 60 * 1000;
/** Quanto tempo guardar "já avisei": precisa passar da janela, com folga. */
export const PUSH_DELIVERY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
/** Aparelhos por pessoa: o mais antigo sai quando um novo passa do teto. */
export const MAX_DEVICES_PER_USER = 10;
/** O canal do Android; o app cria um com este mesmo nome. */
export const PUSH_ANDROID_CHANNEL = 'koveno_avisos';

export const PUSH_PLATFORMS = ['android', 'ios'] as const;
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];

/** O que o navegador recebe, já decifrado. `url` é sempre um caminho do próprio site. */
export interface BrowserPushPayload {
  title: string;
  body: string;
  url: string;
}

export interface BrowserAlertStatus {
  /** `null` = avisos desligados no servidor. */
  publicKey: string | null;
  /** Código opaco da conta, para o navegador saber se quem voltou é a mesma pessoa. */
  person: string;
  on: boolean;
  /** Já recebe no app: o navegador fica quieto para não tocar duas vezes. */
  appActive: boolean;
}

export interface PushContent {
  title: string;
  body: string;
  kind: PushKind;
}

/**
 * Os tipos do sino e mais dois: `SUMMARY`, quando são vários, e `SUBMISSION`, o resultado
 * de um trabalho — que o app não mostra, então o aviso manda a pessoa ao site.
 */
export type PushKind = NotificationKind | 'SUBMISSION' | 'SUMMARY';

const CONTENT: Readonly<Record<Exclude<PushKind, 'SUMMARY'>, { title: string; body: string }>> = {
  MESSAGE: { title: 'Novo recado da organização', body: 'Abra o Koveno para ler.' },
  REPLY: { title: 'A organização respondeu ao seu recado', body: 'Abra o Koveno para ler.' },
  WAITLIST: { title: 'Novidade na sua lista de espera', body: 'Abra o Koveno para ver os detalhes.' },
  DECISION: { title: 'Saiu a decisão sobre a sua proposta', body: 'Abra o Koveno para ler.' },
  SUBMISSION: { title: 'Saiu o resultado da sua submissão', body: 'Veja os detalhes no site do Koveno.' },
  CARD: { title: 'Você ganhou uma carta', body: 'Abra o Koveno para revelar.' },
  CERTIFICATE: { title: 'Seu certificado está pronto', body: 'Abra o Koveno para ver e baixar.' },
  MISSION: { title: 'Missão concluída', body: 'Abra o Koveno para resgatar a recompensa.' },
};

/** Os fatos do sino que viram aviso para UM aparelho. */
export function pushableItems<T extends NotificationItem & { isNew: boolean }>(
  items: readonly T[],
  input: { now: Date; deviceSince: Date },
): T[] {
  const since = Math.max(input.now.getTime() - PUSH_WINDOW_MS, input.deviceSince.getTime());

  return items.filter((item) => item.isNew && item.at.getTime() >= since);
}

/** O item do sino é do mesmo tipo `DECISION` para proposta (recado) e trabalho (submissão). */
const pushKind = (item: Pick<NotificationItem, 'kind' | 'path'>): Exclude<PushKind, 'SUMMARY'> =>
  item.kind === 'DECISION' && item.path.startsWith('/submissoes/') ? 'SUBMISSION' : item.kind;

/**
 * O clique leva direto ao fato; com destinos diferentes, ao painel, onde o sino os lista.
 * O caminho `/t/<slug>` vale em qualquer endereço do site, inclusive domínio próprio.
 */
export function browserPayload(
  content: PushContent,
  items: readonly Pick<NotificationItem, 'path'>[],
  tenantSlug: string,
): BrowserPushPayload {
  const first = items[0]?.path;
  const path = first && items.every((item) => item.path === first) ? first : '/dashboard';

  return {
    title: content.title,
    body: content.body.replace('Abra o Koveno', 'Clique').replace('no site do Koveno', 'no site'),
    url: tenantPath(tenantSlug, path),
  };
}

export function pushContent(items: readonly Pick<NotificationItem, 'kind' | 'path'>[]): PushContent | null {
  const first = items[0];
  if (!first) return null;

  const kind = pushKind(first);
  if (items.length === 1) return { ...CONTENT[kind], kind };

  return {
    title: `Você tem ${items.length} novidades`,
    body: 'Abra o Koveno para ver.',
    kind: items.every((item) => pushKind(item) === kind) ? kind : 'SUMMARY',
  };
}
