/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  LIMITE DE TENTATIVAS DOS FORMULÁRIOS DE IDENTIDADE (FASE 168 · ADR-582)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE EXISTE, SE O BETTER AUTH JÁ TEM LIMITADOR
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O limitador da biblioteca roda no ROTEADOR HTTP (`/api/auth/*`). As Server
 *  Actions chamam `auth.api.*` direto e passam ao lado dele: o formulário de login
 *  não tinha limite nenhum.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  DUAS CHAVES, COM PAPÉIS DIFERENTES
 *  ─────────────────────────────────────────────────────────────────────────────
 *  • CONTA: segura a força bruta contra UMA pessoa, mesmo com o IP trocando a cada
 *    tentativa (o `x-forwarded-for` é forjável sem proxy confiável na frente).
 *  • IP: segura a varredura de MUITAS contas. É folgado de propósito — no dia do
 *    evento, um auditório inteiro sai pelo mesmo endereço da universidade.
 *
 *  As janelas são curtas e não há bloqueio permanente: um terceiro não pode trancar
 *  a conta de ninguém por mais do que alguns minutos.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export interface AuthLimitRule {
  window: number;
  max: number;
}

export const AUTH_LIMIT_RULES = {
  SIGN_IN: { account: { window: 300, max: 10 }, ip: { window: 60, max: 60 } },
  SIGN_UP: { account: { window: 300, max: 5 }, ip: { window: 60, max: 60 } },
  PASSWORD_RESET_REQUEST: { account: { window: 300, max: 3 }, ip: { window: 300, max: 60 } },
  PASSWORD_RESET: { account: { window: 300, max: 5 }, ip: { window: 300, max: 60 } },
  TWO_FACTOR: { account: { window: 300, max: 10 }, ip: { window: 300, max: 100 } },
  PASSWORD_CONFIRM: { account: { window: 300, max: 10 }, ip: { window: 300, max: 100 } },
  EMAIL_VERIFICATION: { account: { window: 300, max: 3 }, ip: { window: 300, max: 60 } },
} as const satisfies Record<string, { account: AuthLimitRule; ip: AuthLimitRule }>;

export type AuthLimitOperation = keyof typeof AUTH_LIMIT_RULES;

/** A mesma frase exista ou não a conta: o limite não pode virar oráculo. */
export const AUTH_LIMIT_MESSAGE =
  'Muitas tentativas em sequência. Aguarde alguns minutos e tente novamente.';

/**
 * O limite está ligado?
 *
 * A MESMA decisão para o roteador do Better Auth e para as actions: duas condições
 * separadas divergiriam, e o ambiente passaria a ter "metade" da proteção.
 */
export function isAuthLimitEnabled(env: {
  NODE_ENV?: string | undefined;
  RATE_LIMIT_ENABLED?: string | undefined;
}): boolean {
  return env.NODE_ENV === 'production' && env.RATE_LIMIT_ENABLED !== 'false';
}
