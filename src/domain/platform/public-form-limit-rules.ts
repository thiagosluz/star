/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  LIMITE DOS FORMULÁRIOS SEM SESSÃO (FASE 169 · ADR-590)
 *
 *  O campo-isca pega robô ingênuo; quem escreve o próprio laço passa por ele. Duas
 *  chaves, como no login:
 *
 *  • IP: existe só com proxy declarado (`TRUSTED_PROXY_HOPS`).
 *  • ALVO (o evento, a plataforma, o token): vale sempre, e é o teto do estrago quando
 *    não há IP confiável. Todos os visitantes dividem essa cota, por isso ela é folgada.
 *
 *  O descadastro conta por token e nunca por instituição: um terceiro não pode impedir
 *  as outras pessoas de saírem.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
interface Rule {
  window: number;
  max: number;
}

export const PUBLIC_FORM_LIMIT_RULES = {
  MEDIA_KIT_INQUIRY: { ip: { window: 600, max: 5 }, target: { window: 600, max: 40 } },
  INSTITUTION_LEAD: { ip: { window: 600, max: 5 }, target: { window: 600, max: 60 } },
  UNSUBSCRIBE: { ip: { window: 300, max: 60 }, target: { window: 300, max: 20 } },
  /** Sem alvo: um balde comum deixaria alguém impedir o registro da escolha dos outros. */
  COOKIE_CONSENT: { ip: { window: 60, max: 60 }, target: null },
  CLIENT_ERROR: { ip: { window: 60, max: 20 }, target: { window: 60, max: 120 } },
  /**
   * "Isto ajudou?" (F189). Sem alvo pela mesma razão do consentimento: um balde por
   * artigo deixaria uma pessoa esgotar a resposta dos outros naquele guia.
   */
  HELP_FEEDBACK: { ip: { window: 600, max: 30 }, target: null },
  SELF_CHECKIN: { ip: { window: 60, max: 30 }, target: { window: 60, max: 15 } },
  AGENDA_ICS: { ip: { window: 60, max: 60 }, target: { window: 60, max: 120 } },
  /** A colheita de um repositório é uma chamada por vez; 60 por minuto cobre com folga. */
  OAI_HARVEST: { ip: { window: 60, max: 60 }, target: null },
  CERTIFICATE_DOWNLOAD: { ip: { window: 60, max: 60 }, target: null },
} as const satisfies Record<string, { ip: Rule; target: Rule | null }>;

export type PublicFormOperation = keyof typeof PUBLIC_FORM_LIMIT_RULES;

export const PUBLIC_FORM_LIMIT_MESSAGE =
  'Recebemos muitos envios em sequência. Aguarde alguns minutos e tente novamente.';
