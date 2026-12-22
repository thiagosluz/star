/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — As quatro páginas de "Minha conta" (FASE 201 · ADR-721)
 *
 *  A conta era uma tela só, com 74 controles e 10 mil pixels no celular. Cada parte tem
 *  agora o próprio endereço, e é daqui que saem as abas, a volta do login e os links de
 *  quem precisa levar a pessoa direto a uma seção.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export const ACCOUNT_PROFILE_PATH = '/conta';
export const ACCOUNT_SECURITY_PATH = '/conta/seguranca';
export const ACCOUNT_ALERTS_PATH = '/conta/avisos';
export const ACCOUNT_PRIVACY_PATH = '/conta/privacidade';

/** Onde ficam os vínculos e os convites pendentes da pessoa. */
export const ACCOUNT_ACCESSES_PATH = `${ACCOUNT_PROFILE_PATH}#seus-acessos`;
export const ACCOUNT_DELETION_PATH = `${ACCOUNT_PRIVACY_PATH}#encerrar-conta`;

export const ACCOUNT_SECTIONS = [
  { href: ACCOUNT_PROFILE_PATH, label: 'Perfil', exact: true },
  { href: ACCOUNT_SECURITY_PATH, label: 'Segurança' },
  { href: ACCOUNT_ALERTS_PATH, label: 'Avisos' },
  { href: ACCOUNT_PRIVACY_PATH, label: 'Privacidade' },
] as const;

/** O login que devolve a pessoa à MESMA parte da conta que ela pediu. */
export function accountLoginPath(path: string): string {
  return `/login?redirectTo=${encodeURIComponent(path)}`;
}
