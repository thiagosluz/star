/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  "ABRIR INSCRIÇÕES AGORA" — o último passo do guia, como ato (FASE 176)
 *
 *  O guia de partida mostra quatro passos; o último vira botão quando os três
 *  anteriores estão dados (`canOpenRegistrationFromGuide`). Esta é a escrita do
 *  botão, e ela NÃO confia na tela: os fatos são relidos aqui, na mesma
 *  transação da troca — a tela pode ter sido aberta antes de alguém despublicar a
 *  página ou apagar a última atividade.
 *
 *  A troca é `updateMany` CONDICIONAL ao rascunho (invariante 5): dois cliques, ou
 *  o organizador que abriu as inscrições em outra aba, encontram 0 linhas — e 0 é
 *  resposta de negócio ("as inscrições já estavam abertas"), não erro.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { recordAudit } from '@/lib/admin/audit';
import { withTenant } from '@/lib/db/tenant-client';
import { logger } from '@/lib/observability/logger';
import { canOpenRegistrationFromGuide, eventLaunchPath } from '@/domain/events/event-launch-path';

export type OpenRegistrationResult =
  | { ok: true; eventSlug: string }
  | { ok: false; code: 'NOT_FOUND' | 'STEPS_PENDING' | 'ALREADY_CHANGED' | 'INTERNAL'; message: string };

export async function openEventRegistrationFromGuide(input: {
  tenantId: string;
  actorId: string;
  eventId: string;
}): Promise<OpenRegistrationResult> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const escopo = { tenantId: input.tenantId, eventId: input.eventId };
      const [event, activityCount, page] = await Promise.all([
        tx.event.findFirst({
          where: { id: input.eventId, tenantId: input.tenantId, deletedAt: null },
          select: { slug: true, status: true, registrationClosesAt: true },
        }),
        tx.activity.count({ where: { ...escopo, deletedAt: null } }),
        tx.eventPage.findFirst({ where: escopo, select: { isPublished: true } }),
      ]);

      if (!event) {
        return { ok: false as const, code: 'NOT_FOUND' as const, message: 'Evento não encontrado.' };
      }

      const status = event.status;
      const path = eventLaunchPath({
        registrationHasDeadline: event.registrationClosesAt !== null,
        activityCount,
        pagePublished: page?.isPublished ?? null,
        status,
      });

      if (status !== 'DRAFT') {
        return {
          ok: false as const,
          code: 'ALREADY_CHANGED' as const,
          message: 'O evento já saiu do rascunho. Confira o status em Dados do evento.',
        };
      }

      if (!canOpenRegistrationFromGuide(path, status)) {
        const faltam = path.steps.filter((step) => step.id !== 'abrir-inscricoes' && step.state === 'PENDING');

        return {
          ok: false as const,
          code: 'STEPS_PENDING' as const,
          message: `Antes de abrir as inscrições, conclua: ${faltam.map((step) => step.label).join(', ')}.`,
        };
      }

      const changed = await tx.event.updateMany({
        where: { id: input.eventId, tenantId: input.tenantId, deletedAt: null, status: 'DRAFT' },
        data: { status: 'REGISTRATION_OPEN' },
      });

      if (changed.count === 0) {
        return {
          ok: false as const,
          code: 'ALREADY_CHANGED' as const,
          message: 'O evento já saiu do rascunho. Confira o status em Dados do evento.',
        };
      }

      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorId,
          action: 'UPDATE',
          entityType: 'event',
          entityId: input.eventId,
          changes: { status: { from: 'DRAFT', to: 'REGISTRATION_OPEN' } },
        },
        tx,
      );

      return { ok: true as const, eventSlug: event.slug };
    });
  } catch (error) {
    logger.error(`[partida] falha ao abrir as inscrições: ${error instanceof Error ? error.message : String(error)}`);

    return { ok: false, code: 'INTERNAL', message: 'Não foi possível abrir as inscrições agora. Tente novamente.' };
  }
}
