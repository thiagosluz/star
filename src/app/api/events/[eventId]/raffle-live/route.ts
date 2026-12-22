/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PRÉVIA AO VIVO DO CREDENCIAMENTO (FASE 16, item G7 · FASE 22, item G13)
 *  `GET /api/events/<eventId>/raffle-live?scope=…&activityId=…&minAttendanceMinutes=…`
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O DEFEITO QUE ISTO FECHA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A tela de sorteio calculava a prévia UMA vez, no carregamento. No palco, com o
 *  credenciamento acontecendo, o organizador via "42 elegíveis" e o número real já
 *  era outro — e a única saída era recarregar a página no meio da apresentação.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE O MESMO ENDEREÇO RESPONDE JSON **E** SSE
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A FASE 16 resolveu com polling de 5 s e escreveu por que NÃO usaria SSE: uma
 *  conexão aberta por tela traria reconexão, heartbeat e timeout de infraestrutura.
 *  O argumento continua verdadeiro — o que mudou é o custo do outro lado. Com N telas
 *  abertas no mesmo evento (palco, balcão, coordenação), o polling é N×12 requisições
 *  por minuto, cada uma refazendo a consulta de elegibilidade; a conexão aberta é UMA
 *  por tela e a consulta passa a ser do servidor, que a compartilha entre as telas (FASE 171).
 *
 *  Como a decisão da FASE 16 está documentada e um cliente antigo pode existir, a
 *  rota NEGOCIA: quem manda `Accept: text/event-stream` recebe o fluxo; qualquer
 *  outra coisa recebe o JSON de sempre, com o mesmo corpo. Nada quebra, e o
 *  comportamento novo é opt-in de quem sabe pedir (ADR-138).
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE VAI NO FLUXO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Os mesmos campos do JSON (`eligibleCount`, `inspectedAttendances`,
 *  `lastCheckInAt`, `sampledAt`), e nada mais: o evento `live` só é emitido quando
 *  algum deles MUDA, então uma tela parada recebe silêncio em vez de repetição.
 *  Um comentário de heartbeat (`: keep-alive`) a cada 20 s mantém a conexão viva em
 *  proxy que fecha o que não trafega.
 *
 *  A consulta é a MESMA da apuração (`previewEligibility`): duas implementações da
 *  contagem divergiriam, e o organizador veria um número na tela e outro no
 *  resultado — exatamente a discrepância que corrói a confiança no sorteio.
 *
 *  Autorização: sessão + vínculo ativo + `event:manage`, como na tela que consome.
 *  A leitura roda sob RLS (`withTenant`), então o recorte de instituição é do banco.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { NextResponse } from 'next/server';

import { readLiveMembership } from '@/lib/tenancy/membership';
import { resolveOperationalTenant } from '@/lib/tenancy/operational-tenant';
import { getAuthenticatedUser, loadPrincipal } from '@/lib/auth/session';
import { can } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { RAFFLE_SCOPES, type RaffleScope } from '@/domain/raffles/raffle-rules';
import { getLiveEligibility, type LiveEligibility } from '@/lib/raffles/raffle-read-service';
import { tenantApiError } from '@/lib/api/tenant-api-error';
import { isUuid } from '@/domain/validation/id-rules';
import { liveStreamResponse } from '@/lib/realtime/live-channel';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Intervalo entre consultas do LADO DO SERVIDOR.
 *
 * Não é o intervalo que o navegador vê: o cliente recebe só quando muda. 3 s é o
 * passo que faz a contagem parecer imediata ao credenciar alguém, e é um número só
 * por evento enquanto houver tela aberta — contra 5 s × N telas do polling.
 */
const SAMPLE_INTERVAL_MS = 3_000;

function badRequest(message: string): NextResponse {
  return tenantApiError(400, 'INVALID_INPUT', message);
}

/** Os campos que a tela mostra — e a assinatura usada para decidir se houve mudança. */
function livePayload(result: LiveEligibility): Record<string, unknown> {
  return {
    ok: true,
    eligibleCount: result.eligibleCount,
    inspectedAttendances: result.inspectedAttendances,
    lastCheckInAt: result.lastCheckInAt?.toISOString() ?? null,
    sampledAt: result.sampledAt.toISOString(),
  };
}

function signatureOf(payload: Record<string, unknown>): string {
  return `${payload.eligibleCount}|${payload.inspectedAttendances}|${payload.lastCheckInAt}`;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ eventId: string }> },
): Promise<Response> {
  const { eventId } = await context.params;

  /**
   * ─── O `eventId` É O ENDEREÇO DA PRÉVIA (FASE 76) ───────────────────────────
   * A rota não é de `/api/t/**`, mas devolve o MESMO envelope — é a prévia que a tela
   * de operação consome, e um segundo formato de erro só para ela seria a divergência
   * que esta fatia veio apagar. Antes, o id malformado descia até a consulta de
   * elegibilidade, o serviço engolia o `P2023` e a rota respondia **200 com
   * `{ok:false}`** no corpo — um erro disfarçado de sucesso. Agora é 404 antes de
   * tocar o banco.
   */
  if (!isUuid(eventId)) {
    return tenantApiError(404, 'NOT_FOUND', 'Evento não encontrado.');
  }

  const url = new URL(request.url);
  const scope = url.searchParams.get('scope') ?? 'EVENT';
  const activityId = url.searchParams.get('activityId')?.trim() || null;

  /**
   * ─── `?activityId=` É ENTRADA OBRIGATÓRIA NO ESCOPO DE ATIVIDADE (FASE 76) ──
   *  A fatia 2 cobriu o `eventId` do caminho e deixou este param de fora. Como
   *  ele só é lido quando `scope = ACTIVITY`, o formato passa pela MESMA régua da
   *  fase: entrada obrigatória → **400 `INVALID_INPUT`**, com o envelope e ANTES
   *  de autenticar/consultar (a pergunta é sobre o PEDIDO, não sobre quem pediu).
   *  Um uuid bem formado e inexistente continua seguindo o caminho de sempre (o
   *  serviço decide 404); o que muda é só o TEXTO torto, que antes descia ao
   *  Prisma e virava 500 `INTERNAL`.
   */
  if (scope === 'ACTIVITY') {
    if (!activityId) {
      return badRequest('Informe a atividade do sorteio.');
    }

    if (!isUuid(activityId)) {
      return tenantApiError(
        400,
        'INVALID_INPUT',
        'A atividade do sorteio não é um identificador válido.',
      );
    }
  }

  const user = await getAuthenticatedUser();

  if (!user) {
    return tenantApiError(401, 'NOT_AUTHENTICATED', 'Sessão expirada. Entre novamente.');
  }

  const tenantSlug = url.searchParams.get('tenantSlug')?.trim() ?? '';

  if (!tenantSlug || !(RAFFLE_SCOPES as readonly string[]).includes(scope)) {
    return badRequest('Informe a instituição e um escopo de sorteio válido.');
  }

  const operational = await resolveOperationalTenant(tenantSlug);

  if (!operational.ok) {
    return tenantApiError(
      operational.code === 'TENANT_SUSPENDED' ? 403 : 404,
      operational.code,
      operational.message,
    );
  }

  const { tenant } = operational;

  const membership = await readLiveMembership(tenant.id, user.id);

  if (!membership || membership.status !== 'ACTIVE') {
    return tenantApiError(
      403,
      'FORBIDDEN',
      'Você não tem vínculo ativo com esta instituição.',
    );
  }

  const principal = await loadPrincipal(user.id, tenant.id, membership.status);

  if (!can(principal, PERMISSIONS.EVENT_MANAGE, { scope: 'EVENT', eventId })) {
    return tenantApiError(403, 'FORBIDDEN', 'Permissão negada: event:manage.');
  }

  const referenceDateParam = url.searchParams.get('referenceDate');

  const config = {
    scope: scope as RaffleScope,
    referenceDate: referenceDateParam ? new Date(`${referenceDateParam}T12:00:00.000Z`) : null,
    activityId,
    minAttendanceMinutes: Number(url.searchParams.get('minAttendanceMinutes') ?? 0) || 0,
    winnersCount: 1,
    alternatesCount: 0,
    weightByMinutes: false,
    allowPriorEventWinners: url.searchParams.get('allowPriorEventWinners') === 'true',
  };

  /**
   * O cliente pediu o FLUXO? O `Accept` é o sinal padrão de SSE (`EventSource` o
   * envia sozinho) — e é o que permite manter o JSON para quem não pediu.
   */
  const wantsStream = request.headers.get('accept')?.includes('text/event-stream') ?? false;

  if (!wantsStream) {
    const result = await getLiveEligibility({ tenantId: tenant.id, eventId, config });

    if (!result.ok) {
      /**
       * `result.code` vem do serviço: `INTERNAL` é falha de leitura (500), `NOT_FOUND`
       * é ausência (404) e o resto é pedido inválido (400). O status deixa de ser
       * 200 — um erro nunca foi sucesso.
       */
      const status = result.code === 'INTERNAL' ? 500 : result.code === 'NOT_FOUND' ? 404 : 400;

      return tenantApiError(status, result.code, result.message);
    }

    return NextResponse.json(livePayload(result), { headers: { 'cache-control': 'no-store' } });
  }

  /**
   * A chave usa o TEXTO dos parâmetros: data inválida e infinito viram `null` em JSON e cairiam
   * no canal de quem não filtrou nada, levando a falha deles para as telas certas.
   */
  const channelKey = `previa:${JSON.stringify([
    tenant.id,
    eventId,
    scope,
    activityId,
    referenceDateParam,
    url.searchParams.get('minAttendanceMinutes'),
    config.allowPriorEventWinners,
  ])}`;

  return liveStreamResponse(request, channelKey, async () => {
    /**
     * A guarda da abertura não vê a suspensão que acontece DURANTE a transmissão:
     * sem reconferir, um telão aberto ontem seguiria lendo a instituição suspensa.
     */
    const current = await resolveOperationalTenant(tenantSlug);

    if (!current.ok) {
      return {
        live: null,
        error: { code: current.code, message: current.message },
        nextInMs: null,
        end: true,
      };
    }

    const result = await getLiveEligibility({ tenantId: tenant.id, eventId, config });

    if (!result.ok) {
      return {
        live: null,
        error: { code: result.code, message: result.message },
        nextInMs: SAMPLE_INTERVAL_MS,
      };
    }

    const payload = livePayload(result);
    return { live: { signature: signatureOf(payload), payload }, nextInMs: SAMPLE_INTERVAL_MS };
  });
}
