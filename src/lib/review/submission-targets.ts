/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PARA ONDE O AUTOR PODE MANDAR TRABALHO (FASE 98 · revisto na FASE 181)
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Duas portas, cada uma com a sua régua:
 *
 *    • a CHAMADA publicada, aberta pela janela DELA (`opensAt`/`closesAt`), num
 *      evento público (`CALL_EVENT_STATUSES`);
 *    • a TRILHA de um evento que não tem chamada aberta — caminho antigo, sem janela
 *      própria, que vale até o evento começar (`LEGACY_SUBMISSION_EVENT_STATUSES`).
 *
 *  As duas consultas moravam dentro de `/submissoes` e `/submissoes/nova`, com o
 *  filtro `PUBLISHED`/`REGISTRATION_OPEN` escrito à mão. Quando a rotina da FASE 181
 *  passou a fechar a inscrição do PÚBLICO pelo relógio, a chamada sumia para o autor
 *  ainda no prazo. Aqui elas ficam num lugar só, com teste no banco.
 */
import type { TxClient } from '@/lib/db/tenant-client';
import {
  CALL_EVENT_STATUSES,
  LEGACY_SUBMISSION_EVENT_STATUSES,
} from '@/domain/events/event-rules';

/** A chamada está dentro da própria janela em `now` (sem data = sem limite daquele lado). */
function callOpenAt(now: Date) {
  return {
    OR: [{ opensAt: null }, { opensAt: { lte: now } }],
    AND: [{ OR: [{ closesAt: null }, { closesAt: { gt: now } }] }],
  };
}

/**
 * Eventos que recebem trabalho pela trilha: os que NÃO têm chamada aberta agora (as
 * duas condições juntas no mesmo `none` — com chamada aberta, a porta é a chamada).
 */
export function findLegacySubmissionEvents(tx: TxClient, now: Date) {
  return tx.event.findMany({
    where: {
      status: { in: [...LEGACY_SUBMISSION_EVENT_STATUSES] },
      deletedAt: null,
      calls: { none: { isPublished: true, deletedAt: null, ...callOpenAt(now) } },
    },
    orderBy: { startsAt: 'asc' },
    select: {
      id: true,
      title: true,
      slug: true,
      tracks: {
        where: { isActive: true, deletedAt: null },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, requiresBlindReview: true },
      },
    },
  });
}

/** Chamadas publicadas e abertas da instituição, a que fecha primeiro no topo. */
export function findOpenCalls(tx: TxClient, tenantId: string, now: Date) {
  return tx.callForProposals.findMany({
    where: {
      tenantId,
      deletedAt: null,
      isPublished: true,
      ...callOpenAt(now),
      event: { status: { in: [...CALL_EVENT_STATUSES] }, deletedAt: null },
    },
    orderBy: { closesAt: 'asc' },
    select: {
      id: true,
      title: true,
      slug: true,
      closesAt: true,
      kind: true,
      event: { select: { id: true, title: true, slug: true } },
    },
  });
}
