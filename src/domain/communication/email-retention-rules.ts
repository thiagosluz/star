/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Por quanto tempo o e-mail enviado fica guardado (FASE 204 · ADR-742)
 *
 *  Passado o prazo, o CONTEÚDO é apagado e a LINHA fica. A chave do fato (`dedupeKey`)
 *  mora nela: sem a linha, uma rotina que repassasse o mesmo fato mandaria o e-mail de
 *  novo, meses depois. O que sobra é o que a caixa de saída precisa para contar a
 *  história: assunto, tipo, situação e datas.
 *
 *  180 dias é um TETO declarado em `/privacidade`. Quem instala pode encurtar, nunca
 *  esticar — a página ficaria mentindo.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export const EMAIL_RETENTION_MAX_DAYS = 180;

/** Abaixo disto a equipe perderia a resposta a "o que essa pessoa recebeu?" durante o evento. */
export const EMAIL_RETENTION_MIN_DAYS = 30;

export type EmailRetentionPolicy =
  | { readonly ok: true; readonly days: number }
  | { readonly ok: false; readonly message: string };

/** Valor inválido não vira o padrão em silêncio: a rotina falha e a tela mostra o motivo. */
export function readEmailRetentionDays(raw: string | null | undefined): EmailRetentionPolicy {
  const text = raw?.trim();
  if (!text) return { ok: true, days: EMAIL_RETENTION_MAX_DAYS };

  const days = Number(text);
  if (!Number.isInteger(days) || days < EMAIL_RETENTION_MIN_DAYS || days > EMAIL_RETENTION_MAX_DAYS) {
    return {
      ok: false,
      message: `EMAIL_RETENTION_DAYS precisa ser um inteiro entre ${EMAIL_RETENTION_MIN_DAYS} e ${EMAIL_RETENTION_MAX_DAYS}.`,
    };
  }
  return { ok: true, days };
}

export function emailRetentionCutoff(now: Date, days: number): Date {
  return new Date(now.getTime() - days * 86_400_000);
}
