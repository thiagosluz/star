/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Guarda compartilhada das Server Actions
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ISTO EXISTE (FASE 31)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Cada arquivo de actions tinha a SUA cópia da mesma guarda: sessão, instituição por
 *  slug, vínculo ativo e permissão. Cópia de regra é regra que diverge (armadilha 55) —
 *  e a autorização é o pior lugar para uma cópia divergir.
 *
 *  O ESCOPO é o que muda de caso para caso, e é por isso que ele entra por parâmetro:
 *
 *    • `TENANT` — quem tem o papel na instituição inteira (o caso mais comum);
 *    • `EVENT` — quem tem o papel só naquele evento (a equipe do dia, FASE 12/I7).
 *      Quem chega por aqui precisa dizer QUAL evento, e a permissão é conferida
 *      contra ele — não basta "tem em algum evento".
 *
 *  `loadPrincipal` é quem resolve as concessões: a guarda não inventa permissão.
 *  A RLS continua sendo a última linha; isto é a PRIMEIRA (invariante nº 3).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { getAuthenticatedUser, loadPrincipal } from '@/lib/auth/session';
import { resolveEventTarget, type EventTargetRefs } from '@/lib/auth/event-target';
import { readLiveMembership, readMembership } from '@/lib/tenancy/membership';
import { resolveOperationalTenant } from '@/lib/tenancy/operational-tenant';
import { can, type Principal } from '@/domain/rbac/authorization';
import type { PERMISSIONS } from '@/domain/rbac/permissions';

export type ActionPermission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export interface ActionGuardState {
  ok: boolean;
  code?: string;
  message?: string;
  details?: readonly string[];
  data?: Record<string, unknown>;
}

/**
 * Por que a guarda recusou — separado do `code`, porque dois motivos diferentes
 * compartilham o MESMO código.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ISTO EXISTE (FASE 75 · fatia 2)
 * ─────────────────────────────────────────────────────────────────────────────
 *  "Sem vínculo ativo" e "sem permissão" devolvem `FORBIDDEN` e são coisas
 *  diferentes para quem chama: a primeira manda a pessoa entrar de novo (ou pedir
 *  vínculo), a segunda é um erro de autorização que precisa ser VISÍVEL. A guarda
 *  de `registration-actions` traduz exatamente essa diferença — `null` no primeiro
 *  caso, exceção no segundo —, e antes da FASE 75 ela conseguia isso porque tinha a
 *  própria cópia da checagem. Ler a mensagem para adivinhar o motivo seria frágil;
 *  o motivo passa a ser DADO.
 *
 *  `FORBIDDEN` é sempre falta de PERMISSÃO (o código do estado continua o mesmo de
 *  antes: o catálogo de mensagens das actions é contrato).
 */
export type GuardFailureReason =
  | 'NOT_AUTHENTICATED'
  | 'TENANT_NOT_FOUND'
  | 'TENANT_SUSPENDED'
  | 'NO_MEMBERSHIP'
  | 'FORBIDDEN';

export type GuardedAction<TState extends ActionGuardState> =
  | { ok: true; userId: string; tenantId: string; principal: Principal }
  | { ok: false; reason: GuardFailureReason; state: TState };

/**
 * Autoriza uma Server Action.
 *
 * A ordem das checagens é contrato: sessão → instituição → vínculo → permissão.
 * Inverter deixaria uma pessoa sem vínculo receber "permissão negada" (uma mensagem
 * sobre a coisa errada) e um slug inexistente virar "sessão expirada".
 */
export async function guardAction<TState extends ActionGuardState = ActionGuardState>(input: {
  tenantSlug: string;
  permission: ActionPermission;
  /** Escopos aceitos. O padrão é `TENANT` (o papel vale na instituição inteira). */
  allowedScopes?: readonly ('TENANT' | 'EVENT' | 'ACTIVITY' | 'PLATFORM')[];
  /** Evento da operação, quando o escopo de EVENTO autoriza. */
  eventId?: string | null;
  /**
   * Mensagem própria para a recusa por PERMISSÃO (o `code` continua `FORBIDDEN`).
   *
   * ─────────────────────────────────────────────────────────────────────────────
   *  POR QUE UMA MENSAGEM POR CHAMADOR (FASE 75 · fatia 2)
   * ─────────────────────────────────────────────────────────────────────────────
   *  A mensagem padrão — `Permissão negada: <permissão>.` — fala na linguagem da
   *  matriz de papéis, e é a certa para quase todas as portas. Duas delas falam com
   *  quem NÃO é da equipe e precisam dizer o que fazer: a página pública da
   *  instituição ("só quem administra a instituição edita a página pública") e o
   *  cancelamento de inscrição ("fale com a organização do evento").
   *
   *  Sem este parâmetro, migrar essas duas guardas para cá exigiria manter duas
   *  cópias da checagem só por causa de uma frase — que é exatamente o que a fase
   *  veio apagar. É OPCIONAL: as outras 44 chamadas seguem sem passar nada.
   */
  deniedMessage?: string;
}): Promise<GuardedAction<TState>> {
  const fail = (
    reason: GuardFailureReason,
    code: string,
    message: string,
  ): GuardedAction<TState> => ({ ok: false, reason, state: { ok: false, code, message } as TState });

  const user = await getAuthenticatedUser();
  if (!user) {
    return fail('NOT_AUTHENTICATED', 'NOT_AUTHENTICATED', 'Sessão expirada. Entre novamente.');
  }

  const operational = await resolveOperationalTenant(input.tenantSlug);

  if (!operational.ok) {
    return fail(
      operational.code === 'TENANT_SUSPENDED' ? 'TENANT_SUSPENDED' : 'TENANT_NOT_FOUND',
      operational.code,
      operational.message,
    );
  }

  const { tenant } = operational;

  const membership = await readLiveMembership(tenant.id, user.id);

  if (!membership || membership.status !== 'ACTIVE') {
    return fail(
      'NO_MEMBERSHIP',
      'FORBIDDEN',
      'Você não tem vínculo ativo com esta instituição.',
    );
  }

  const principal = await loadPrincipal(user.id, tenant.id, membership.status);
  const scopes = input.allowedScopes ?? ['TENANT'];

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  PERMISSÃO `:own` NA ACTION: O DONO É SEMPRE QUEM ESTÁ NA SESSÃO (FASE 32)
   * ─────────────────────────────────────────────────────────────────────────────
   *  `can()` recusa uma permissão `:own` sem `ownerId` (fail-closed, invariante nº 4).
   *  A guarda de PÁGINA já resolvia isso (`requirePagePermission` passa
   *  `ownerId: context.user.id`); esta guarda não passava, e o efeito era silencioso:
   *  a action recusava com "permissão negada" para a PRÓPRIA pessoa.
   *
   *  Numa action, o alvo de uma permissão `:own` é a pessoa autenticada — o dono do
   *  RECURSO continua sendo conferido depois, no serviço, com o id vindo do BANCO
   *  (é o que separa "pode usar a própria caixa" de "pode usar a caixa de qualquer
   *  um"). Sem esta linha, metade da lição da FASE 25 voltava pela porta dos fundos.
   */
  const ownership = input.permission.endsWith(':own') ? { ownerId: user.id } : undefined;

  const authorized = scopes.some((scope) =>
    scope === 'EVENT'
      ? can(
          principal,
          input.permission,
          { scope: 'EVENT', eventId: input.eventId ?? undefined },
          ownership,
        )
      : can(principal, input.permission, { scope }, ownership),
  );

  if (!authorized) {
    return fail(
      'FORBIDDEN',
      'FORBIDDEN',
      input.deniedMessage ?? `Permissão negada: ${input.permission}.`,
    );
  }

  return { ok: true, userId: user.id, tenantId: tenant.id, principal };
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Guarda das ações de UM evento (FASE 199 · ADR-715)
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Quem tem o papel na INSTITUIÇÃO passa como sempre passou. Quem tem o papel só em um
 *  evento passa quando TUDO o que a ação toca é daquele evento — e quem diz de que
 *  evento é cada item é o banco (`event-target.ts`), não o formulário.
 *
 *  `refs` é a lista dos itens que vieram por id. Esquecer um deles abriria exatamente o
 *  que a guarda fecha; a catraca de código confere que a ação que lê um id o declara.
 *
 *  `onlyEventId` vem preenchido só para quem passou PELO EVENTO: é o sinal para a ação
 *  não oferecer o que é da instituição (o cadastro de outro evento, por exemplo).
 */
export type GuardedEventAction<TState extends ActionGuardState> =
  | { ok: true; userId: string; tenantId: string; principal: Principal; onlyEventId: string | null }
  | { ok: false; reason: GuardFailureReason; state: TState };

export async function guardEventAction<TState extends ActionGuardState = ActionGuardState>(input: {
  tenantSlug: string;
  permission: ActionPermission;
  /** Omitido: vale o evento dos itens. `null`: a operação é da instituição. */
  eventId?: unknown;
  refs?: EventTargetRefs;
  deniedMessage?: string;
}): Promise<GuardedEventAction<TState>> {
  const auth = await guardAction<TState>({
    tenantSlug: input.tenantSlug,
    permission: input.permission,
    allowedScopes: ['TENANT', 'EVENT'],
    eventId: typeof input.eventId === 'string' ? input.eventId : null,
    deniedMessage: input.deniedMessage,
  });
  if (!auth.ok) return auth;

  if (can(auth.principal, input.permission, { scope: 'TENANT' })) {
    return { ...auth, onlyEventId: null };
  }

  const eventId = await resolveEventTarget({
    tenantId: auth.tenantId,
    eventId: input.eventId,
    refs: input.refs,
  });

  if (!eventId || !can(auth.principal, input.permission, { scope: 'EVENT', eventId })) {
    return {
      ok: false,
      reason: 'FORBIDDEN',
      state: {
        ok: false,
        code: 'FORBIDDEN',
        message:
          input.deniedMessage ??
          'Seu acesso vale só para o seu evento, e isto é de outro evento ou da instituição. Peça a quem administra a instituição.',
      } as TState,
    };
  }

  return { ...auth, onlyEventId: eventId };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Guarda de AÇÃO PÚBLICA AUTENTICADA (inscrição, proposta…)
// ───────────────────────────────────────────────────────────────────────────────
export type SelfServiceGuard =
  | {
      ok: true;
      userId: string;
      tenantId: string;
      /** Sem vínculo ativo: quem decide o resto é o serviço, sob RLS. */
      viaPublicLink: boolean;
    }
  | { ok: false; reason: 'NOT_AUTHENTICATED' | 'TENANT_NOT_FOUND' | 'TENANT_SUSPENDED' | 'FORBIDDEN' };

/**
 * Autoriza quem chegou por uma PÁGINA PÚBLICA — com ou sem vínculo.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE A `guardAction` NÃO SERVE AQUI (FASE 33)
 * ─────────────────────────────────────────────────────────────────────────────
 *  A `guardAction` exige vínculo ativo. Mas quem acabou de criar conta para se
 *  inscrever num evento aberto **não tem vínculo nenhum** — é justamente o vínculo
 *  que a inscrição vai criar. Usar a guarda comum ali recusaria o caso normal com
 *  "você não tem vínculo ativo com esta instituição": uma mensagem sobre a coisa
 *  errada, no momento em que a pessoa está entrando.
 *
 *  A regra tem dois ramos:
 *
 *    1. **VÍNCULO ATIVO** — vale a permissão pedida. Um papel com vínculo e sem
 *       `registration:create` NÃO se inscreve: abrir a porta para quem está fora não
 *       reescreveu as regras de quem está dentro (decisão da FASE 10). O patrocinador
 *       passou a tê-la na F188, por decisão de produto — a regra é a mesma;
 *    2. **SEM VÍNCULO ATIVO** — passa, e o SERVIÇO aplica os bloqueios (vínculo
 *       suspenso ou removido) sob RLS, na transação do próprio fato.
 *
 *  Isto mora aqui, e não numa cópia por arquivo de action, porque a inscrição pública
 *  (FASE 10) e a proposta de chamada (FASE 33) fazem exatamente a mesma pergunta — e
 *  duas cópias da mesma autorização divergem na primeira manutenção (armadilha 55).
 */
export async function guardSelfServiceAction(input: {
  tenantSlug: string;
  permission: ActionPermission;
  /** Escopos aceitos (padrão: `TENANT`). O perfil público aceita EVENTO — F188 · S5. */
  allowedScopes?: readonly ('TENANT' | 'EVENT')[];
}): Promise<SelfServiceGuard> {
  const user = await getAuthenticatedUser();
  if (!user) return { ok: false, reason: 'NOT_AUTHENTICATED' };

  const operational = await resolveOperationalTenant(input.tenantSlug);
  if (!operational.ok) {
    return {
      ok: false,
      reason: operational.code === 'TENANT_SUSPENDED' ? 'TENANT_SUSPENDED' : 'TENANT_NOT_FOUND',
    };
  }

  const { tenant } = operational;

  /**
   * O vínculo é lido SEM filtrar `deletedAt`: quem foi removido precisa receber
   * "acesso bloqueado" (mensagem do serviço), e não o silêncio de um vínculo
   * inexistente. Um filtro aqui transformaria um bloqueio em "não encontrado".
   */
  const membership = await readMembership(tenant.id, user.id);

  if (membership?.status === 'ACTIVE' && membership.deletedAt === null) {
    const principal = await loadPrincipal(user.id, tenant.id, 'ACTIVE');
    const ownership = input.permission.endsWith(':own') ? { ownerId: user.id } : undefined;

    const permitido = (input.allowedScopes ?? ['TENANT']).some((scope) =>
      can(principal, input.permission, { scope }, ownership),
    );
    if (!permitido) {
      return { ok: false, reason: 'FORBIDDEN' };
    }

    return { ok: true, userId: user.id, tenantId: tenant.id, viaPublicLink: false };
  }

  return { ok: true, userId: user.id, tenantId: tenant.id, viaPublicLink: true };
}
