/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  O DOMÍNIO QUE A VITRINE PODE MOSTRAR (FASE 182 · ADR-645)
 * ─────────────────────────────────────────────────────────────────────────────
 *  O rodapé e o diretório escreviam "instituicao.lvh.me" e "fiocruz-demo.lvh.me"
 *  para o visitante: `lvh.me` é o truque de desenvolvimento que resolve qualquer
 *  subdomínio para 127.0.0.1, e na vitrine ele é texto de programador — e um
 *  endereço que não abre fora da máquina de quem desenvolve.
 *
 *  A vitrine mostra o domínio só quando ele é de VERDADE. Os domínios de
 *  desenvolvimento (lvh.me, localhost, *.localhost, *.test, *.local, IPs) somem:
 *  melhor não dizer o endereço do que dizer um que não funciona.
 * ─────────────────────────────────────────────────────────────────────────────
 */

const DEV_SUFFIXES = ['.localhost', '.test', '.local', '.lvh.me', '.example'];
const DEV_HOSTS = new Set(['lvh.me', 'localhost', 'example.com', 'example.org']);

/** `null` = não mostrar endereço nenhum na vitrine. */
export function publicShowcaseDomain(rootDomain: string | null | undefined): string | null {
  const host = (rootDomain ?? '').trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (!host || !host.includes('.')) return null;
  if (DEV_HOSTS.has(host)) return null;
  if (DEV_SUFFIXES.some((suffix) => host.endsWith(suffix))) return null;
  if (/^[\d.]+$/.test(host) || host.includes(':')) return null;
  return host;
}
