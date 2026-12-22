/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  A PORTA CERTA PARA CADA PERFIL (FASE 184 · ADR-652)
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Três perfis do piloto entravam por uma porta que mentia:
 *
 *    • o SUSPENSO lia "Sua conta ainda não está ligada a nenhuma instituição. Peça
 *      um convite ao organizador" — falso, e mandava pedir à instituição o que ela
 *      acabou de tirar;
 *    • o CONVIDADO via a instituição com "Entrar" desabilitado, sem dizer por quê nem
 *      como aceitar;
 *    • quem ACEITAVA caía no painel sem saber o que o papel novo faz ali.
 *
 *  As frases moram aqui para a tela não inventar texto, e o teste prende cada uma
 *  sem banco nem navegador. A mensagem do suspenso não diz o motivo: ele é da
 *  instituição, e a tela não é o lugar de expô-lo.
 */

export interface EntryMessage {
  title: string;
  description: string;
}

/** O que a tela diz a quem não tem vínculo ATIVO nem convite pendente. */
export function noActiveMembershipMessage(suspendedTenantNames: readonly string[]): EntryMessage {
  const nomes = [...new Set(suspendedTenantNames.map((nome) => nome.trim()).filter(Boolean))];
  if (nomes.length === 0) {
    return {
      title: 'Nenhuma instituição vinculada',
      description:
        'Sua conta ainda não está ligada a nenhuma instituição. Encontre um evento e faça a inscrição, ou abra o link do convite que recebeu por e-mail.',
    };
  }
  const lista =
    nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
  return {
    title: 'Acesso suspenso',
    description: `Seu acesso a ${lista} está suspenso. Fale com a organização.`,
  };
}

/** A linha do convite pendente no seletor de instituição. */
export const PENDING_INVITE_HINT = 'Convite pendente — abra o link do e-mail para aceitar.';

/**
 * ─── QUEM FOI CONVIDADO PODE PEDIR O E-MAIL DE NOVO, MAS NÃO A TODA HORA ─────
 *  O reenvio gera um convite novo para o MESMO endereço (o link antigo para de
 *  valer). Dez minutos entre pedidos impedem que o botão vire um disparador de
 *  e-mail — e o prazo é medido pelo último envio, não pelo último clique.
 */
export const OWN_INVITE_RESEND_INTERVAL_MS = 10 * 60 * 1000;

export function canResendOwnInvitation(lastSentAt: Date | null, now: Date): boolean {
  return lastSentAt === null || now.getTime() - lastSentAt.getTime() >= OWN_INVITE_RESEND_INTERVAL_MS;
}

/** Os minutos que faltam para poder pedir de novo (arredondados para cima). */
export function minutesUntilResend(lastSentAt: Date, now: Date): number {
  const restante = OWN_INVITE_RESEND_INTERVAL_MS - (now.getTime() - lastSentAt.getTime());
  return Math.max(1, Math.ceil(restante / 60_000));
}

/**
 * As boas-vindas depois do aceite: o que o papel novo faz AQUI, e onde aparece.
 * Papel sem texto próprio volta `null` — e a tela não mostra aviso genérico.
 */
export function welcomeAfterAcceptance(role: string | null | undefined): EntryMessage | null {
  switch (role) {
    case 'REVIEWER':
      return {
        title: 'Agora você é revisor(a)',
        description:
          'Quando o comitê atribuir um trabalho a você, ele aparece em "Minhas revisões", com o prazo do parecer.',
      };
    case 'CHAIR':
      return {
        title: 'Agora você coordena o comitê científico',
        description:
          'Os trabalhos recebidos, a distribuição para revisores e as decisões ficam em "Comitê".',
      };
    case 'STAFF':
      return {
        title: 'Agora você é da equipe do evento',
        description: 'O credenciamento do dia do evento fica em "Credenciamento", no menu da equipe.',
      };
    case 'ORGANIZER':
      return {
        title: 'Agora você organiza eventos aqui',
        description: 'Os eventos e a programação ficam em "Gestão de eventos", no menu.',
      };
    case 'ADMIN':
      return {
        title: 'Agora você administra a instituição',
        description: 'Eventos, equipe, comunicação e a página da instituição ficam em "Administração".',
      };
    case 'FINANCE':
      return {
        title: 'Agora você cuida do financeiro',
        description: 'Patrocínios e finanças de cada evento ficam em "Gestão de eventos", no menu.',
      };
    default:
      return null;
  }
}

/** Marca que a guarda de página põe no endereço do painel ao recusar (FASE 198 · ADR-713). */
export const ACCESS_DENIED_DASHBOARD_PATH = '/dashboard?acesso=negado';

/**
 * A recusa explicada. A guarda devolvia a pessoa ao painel em SILÊNCIO, e o clique
 * parecia não ter funcionado. O texto não diz o que havia na página: a recusa não
 * confirma a existência de dado nenhum.
 */
export function accessDeniedMessage(value: string | string[] | undefined): EntryMessage | null {
  if (value !== 'negado') return null;
  return {
    title: 'Você não tem acesso a essa página',
    description:
      'O seu papel nesta instituição não dá acesso a ela. Se precisar, peça a quem administra a instituição.',
  };
}

/**
 * O título do painel. "Painel de Fundação Oswaldo Cruz" errava a concordância, e
 * "da"/"do" exigiria saber o gênero de cada nome — o separador não depende dele.
 */
export function dashboardTitle(tenantName: string): string {
  return `Painel · ${tenantName}`;
}
