/**
 * O que a tela `/verificacao` pode afirmar (FASE 198 · ADR-710).
 *
 * A tela tratava "sem erro" como "confirmado", então abri-la direto dizia "E-mail
 * confirmado!" a qualquer pessoa. Agora quem decide é o dado: com sessão, o que está no
 * banco; sem sessão, a marca que só o link do e-mail carrega.
 */
export const VERIFICATION_CALLBACK_PATH = '/verificacao?confirmado=1';

export type VerificationOutcome = 'CONFIRMED' | 'LINK_FAILED' | 'PENDING' | 'UNKNOWN';

export function verificationOutcome(input: {
  error?: string | string[] | undefined;
  confirmed?: string | string[] | undefined;
  /** `null` = ninguém conectado neste navegador. */
  emailVerified: boolean | null;
}): VerificationOutcome {
  if (input.emailVerified === true) return 'CONFIRMED';
  if (input.error) return 'LINK_FAILED';
  if (input.emailVerified === false) return 'PENDING';
  return input.confirmed === '1' ? 'CONFIRMED' : 'UNKNOWN';
}

export const VERIFICATION_COPY: Readonly<Record<VerificationOutcome, { title: string; description: string }>> = {
  CONFIRMED: {
    title: 'E-mail confirmado!',
    description:
      'Seu endereço está confirmado. É o que permite recuperar a senha e receber os avisos dos eventos.',
  },
  LINK_FAILED: {
    title: 'O link não valeu',
    description:
      'O link de confirmação expirou ou já foi usado. Entre na sua conta e peça outro — o novo chega em instantes.',
  },
  PENDING: {
    title: 'Falta confirmar seu e-mail',
    description:
      'O endereço desta conta ainda não foi confirmado. Abra o link que enviamos ou peça outro no aviso do seu painel.',
  },
  UNKNOWN: {
    title: 'Confirmação de e-mail',
    description:
      'Para confirmar, abra o link que enviamos ao seu e-mail. Se já confirmou, entre na sua conta.',
  },
};
