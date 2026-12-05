import { randomUUID } from 'node:crypto';

import { withTenant } from '@/lib/db/tenant-client';
import { errorMessage, isUniqueViolation } from '@/lib/db/prisma-errors';
import { recordAudit } from '@/lib/admin/audit';
import { logger } from '@/lib/observability/logger';
import { resolveArt, resolvePalette } from '@/domain/gamification/card-rules';
import { mergeMissionOptions } from '@/domain/gamification/mission-options-rules';
import {
  findGamificationPack,
  packAppliedMessage,
  planGamificationPack,
  packSlug,
  packEventSuffix,
} from '@/domain/gamification/gamification-packs';

export type PackResult =
  | { ok: true; message: string; cardsCreated: number; missionsCreated: number; skipped: string[] }
  | { ok: false; code: 'NOT_FOUND' | 'CONFLICT' | 'INTERNAL'; message: string };

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAR UM PACOTE DE GAMIFICAÇÃO (FASE 179 · ADR-632)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  Tudo numa transação: as cartas nascem antes das missões que as dão como prêmio,
 *  e uma falha no meio não deixa "metade do pacote" — missão apontando para carta
 *  que não chegou a existir.
 *
 *  O que já existe é lido INCLUSIVE arquivado: o índice único de `slug` cobre a
 *  linha excluída, então criar por cima falharia — e restaurar o arquivado é
 *  decisão do organizador, não do pacote. Duas aplicações simultâneas colidem no
 *  índice: a segunda é desfeita inteira e recebe `CONFLICT` (nada pela metade).
 */
export async function applyGamificationPack(input: {
  tenantId: string;
  actorId: string;
  packId: string;
  eventId: string | null;
}): Promise<PackResult> {
  const pack = findGamificationPack(input.packId);
  if (!pack) return { ok: false, code: 'NOT_FOUND', message: 'Pacote não encontrado.' };

  try {
    return await withTenant(input.tenantId, async (tx): Promise<PackResult> => {
      if (input.eventId) {
        const event = await tx.event.findFirst({
          where: { id: input.eventId, tenantId: input.tenantId, deletedAt: null },
          select: { id: true },
        });
        if (!event) return { ok: false, code: 'NOT_FOUND', message: 'Evento não encontrado.' };
      }

      const suffix = packEventSuffix(input.eventId);
      const cardSlugs = pack.cards.map((card) => packSlug(card.slug, suffix));
      const missionSlugs = pack.missions.map((mission) => packSlug(mission.slug, suffix));

      const [existingCards, existingMissions] = await Promise.all([
        tx.cardTemplate.findMany({
          where: { tenantId: input.tenantId, slug: { in: cardSlugs } },
          select: { id: true, slug: true, deletedAt: true },
        }),
        tx.taskDefinition.findMany({
          where: { tenantId: input.tenantId, slug: { in: missionSlugs } },
          select: { slug: true },
        }),
      ]);

      const plan = planGamificationPack(pack, {
        eventId: input.eventId,
        existingCardSlugs: new Set(existingCards.map((card) => card.slug)),
        existingMissionSlugs: new Set(existingMissions.map((mission) => mission.slug)),
      });

      /** Carta arquivada não vira prêmio de missão nova: o prêmio sumiria do álbum de quem resgata. */
      const cardIdBySlug = new Map(
        existingCards.filter((card) => card.deletedAt === null).map((card) => [card.slug, card.id]),
      );

      for (const card of plan.cards) {
        const id = randomUUID();
        await tx.cardTemplate.create({
          data: {
            id,
            tenantId: input.tenantId,
            eventId: input.eventId,
            slug: card.finalSlug,
            name: card.name,
            description: card.description,
            rarity: card.rarity,
            trigger: card.trigger,
            triggerCondition: card.triggerCondition,
            levelRequired: 1,
            dropWeight: 1,
            maxSupply: 0,
            mintedCount: 0,
            isActive: true,
            isSecret: false,
            palette: resolvePalette({}, card.rarity) as unknown as object,
            art: resolveArt({}) as unknown as object,
          },
        });
        cardIdBySlug.set(card.finalSlug, id);
        await recordAudit(
          {
            tenantId: input.tenantId,
            userId: input.actorId,
            action: 'CREATE',
            entityType: 'card_template',
            entityId: id,
            changes: { name: { from: null, to: card.name }, pack: { from: null, to: pack.id } },
          },
          tx,
        );
      }

      for (const [index, mission] of plan.missions.entries()) {
        const id = randomUUID();
        await tx.taskDefinition.create({
          data: {
            id,
            tenantId: input.tenantId,
            eventId: input.eventId,
            slug: mission.finalSlug,
            name: mission.name,
            description: mission.description,
            kind: mission.kind,
            trigger: mission.trigger,
            target: { count: mission.count },
            xpReward: mission.xpReward,
            rewardCardTemplateId: mission.rewardCardSlug ? (cardIdBySlug.get(mission.rewardCardSlug) ?? null) : null,
            repeatEveryHours: 0,
            isActive: true,
            isVisible: true,
            displayOrder: index,
            metadata: mergeMissionOptions(null, { autoClaim: mission.autoClaim === true }) as object,
          },
        });
        await recordAudit(
          {
            tenantId: input.tenantId,
            userId: input.actorId,
            action: 'CREATE',
            entityType: 'task_definition',
            entityId: id,
            changes: { name: { from: null, to: mission.name }, pack: { from: null, to: pack.id } },
          },
          tx,
        );
      }

      return {
        ok: true,
        message: packAppliedMessage(pack.label, {
          cards: plan.cards.length,
          missions: plan.missions.length,
          skipped: plan.skipped.length,
        }),
        cardsCreated: plan.cards.length,
        missionsCreated: plan.missions.length,
        skipped: plan.skipped,
      };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return {
        ok: false,
        code: 'CONFLICT',
        message: 'O pacote foi aplicado ao mesmo tempo por outra pessoa. Recarregue a página para ver o resultado.',
      };
    }
    logger.error(`[gamification] falha ao aplicar pacote: ${errorMessage(error)}`);
    return { ok: false, code: 'INTERNAL', message: 'Não foi possível aplicar o pacote.' };
  }
}
