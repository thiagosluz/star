import { randomUUID } from 'node:crypto';

import { withTenant } from '@/lib/db/tenant-client';
import { errorMessage } from '@/lib/db/prisma-errors';
import { recordAudit } from '@/lib/admin/audit';
import { logger } from '@/lib/observability/logger';
import {
  CARD_MAX_LEVEL,
  CARD_TRADE_COST,
  cardTradeResultMessage,
  cardTradeXp,
  type CardTradeMode,
} from '@/domain/gamification/card-trade-rules';
import { CARD_TRADE_SOURCE_REF_PREFIX } from '@/domain/gamification/gamification-facts';
import type { CardRarity } from '@/domain/gamification/types';
import { applyRewardInTx } from './reward-engine';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  TROCA DE REPETIDAS (FASE 180 · ADR-635)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  Uma transação, três escritas que são UM fato:
 *    1. tirar 3 cópias da versão comum E subir o nível — num `UPDATE` só, condicional
 *       a `quantity >= 4` (a primeira cópia nunca entra). Dois cliques simultâneos:
 *       o segundo encontra 0 linhas e recebe "não há repetidas", em vez de levar a
 *       carta do álbum junto (invariante 5);
 *    2. pagar — o XP pelo MESMO motor de `awardForEvent` (`applyRewardInTx`), ou a
 *       cópia holográfica pelo mesmo `INSERT … ON CONFLICT` da concessão;
 *    3. a trilha de auditoria.
 *  Separar o pagamento do desconto abriria a janela em que a falha do crédito consome
 *  as cartas sem pagar nada.
 *
 *  A holográfica da troca NÃO mexe no `mintedCount` da carta: a tiragem limita o que
 *  a instituição distribui, e a troca não distribui carta nova — converte cópias que
 *  já foram contadas.
 */
export type CardTradeErrorCode = 'NOT_FOUND' | 'NOT_ENOUGH' | 'INTERNAL';

export type CardTradeResult =
  | {
      ok: true;
      mode: CardTradeMode;
      xp: number;
      levelBefore: number;
      levelAfter: number;
      quantityAfter: number;
      message: string;
    }
  | { ok: false; code: CardTradeErrorCode; message: string };

class TradeRefused extends Error {
  constructor(
    readonly code: CardTradeErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export async function tradeDuplicates(input: {
  tenantId: string;
  userId: string;
  /** A linha da versão COMUM no álbum da pessoa. */
  userCardId: string;
  mode: CardTradeMode;
  now?: Date;
}): Promise<CardTradeResult> {
  const now = input.now ?? new Date();
  const tradeId = randomUUID();

  try {
    return await withTenant(input.tenantId, async (tx) => {
      const card = await tx.userCard.findFirst({
        where: { id: input.userCardId, tenantId: input.tenantId, userId: input.userId, isFoil: false },
        select: {
          level: true,
          cardTemplateId: true,
          eventId: true,
          source: true,
          cardTemplate: { select: { name: true, rarity: true } },
        },
      });
      if (!card) throw new TradeRefused('NOT_FOUND', 'Carta não encontrada no seu álbum.');

      const updated = await tx.$queryRaw<{ quantity: number; level: number }[]>`
        UPDATE "user_cards"
        SET "quantity" = "quantity" - ${CARD_TRADE_COST},
            "level" = LEAST("level" + 1, ${CARD_MAX_LEVEL}),
            "updatedAt" = ${now}
        WHERE "id" = ${input.userCardId}::uuid
          AND "tenantId" = ${input.tenantId}::uuid
          AND "userId" = ${input.userId}::uuid
          AND "isFoil" = false
          AND "quantity" >= ${CARD_TRADE_COST + 1}
        RETURNING "quantity", "level"
      `;
      const row = updated[0];
      if (!row) {
        throw new TradeRefused(
          'NOT_ENOUGH',
          `Você precisa de ${CARD_TRADE_COST} cópias repetidas — a primeira fica no álbum.`,
        );
      }

      const rarity = card.cardTemplate.rarity as CardRarity;
      const xp = input.mode === 'XP' ? cardTradeXp(rarity) : 0;

      if (input.mode === 'XP') {
        await applyRewardInTx(tx, {
          tenantId: input.tenantId,
          userId: input.userId,
          source: 'CARD_TRADE',
          amount: xp,
          /**
           * Sem evento: o XP da troca não entra no ranking do evento (ADR-633) — senão
           * trocar repetidas subiria a pessoa no placar de um congresso a que ela não foi.
           */
          eventId: null,
          reason: `Troca de ${CARD_TRADE_COST} cópias de “${card.cardTemplate.name}”`,
          idempotencyKey: `card-trade:${input.tenantId}:${tradeId}`,
          occurredAt: now,
        });
      } else {
        const foil = await tx.$queryRaw<{ isNew: boolean }[]>`
          INSERT INTO "user_cards" (
            "id", "tenantId", "userId", "cardTemplateId", "eventId",
            "level", "quantity", "isPinned", "isFoil",
            "source", "sourceRef", "grantedById", "grantedAt", "createdAt", "updatedAt"
          )
          VALUES (
            ${randomUUID()}::uuid,
            ${input.tenantId}::uuid,
            ${input.userId}::uuid,
            ${card.cardTemplateId}::uuid,
            ${card.eventId}::uuid,
            1, 1, false, true,
            ${card.source}::"CardTrigger",
            ${`${CARD_TRADE_SOURCE_REF_PREFIX}${tradeId}`},
            NULL,
            ${now}, ${now}, ${now}
          )
          ON CONFLICT ("tenantId", "userId", "cardTemplateId", "isFoil")
          DO UPDATE SET "quantity" = "user_cards"."quantity" + 1, "updatedAt" = ${now}
          RETURNING ("quantity" = 1) AS "isNew"
        `;
        if (foil[0]?.isNew) {
          await tx.userXpProfile.updateMany({
            where: { tenantId: input.tenantId, userId: input.userId },
            data: { cardsCollected: { increment: 1 } },
          });
        }
      }

      const levelAfter = Number(row.level);
      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.userId,
          action: 'UPDATE',
          entityType: 'user_card_trade',
          entityId: input.userCardId,
          changes: {
            modo: { from: null, to: input.mode },
            copias: { from: Number(row.quantity) + CARD_TRADE_COST, to: Number(row.quantity) },
            nivel: { from: card.level, to: levelAfter },
            ...(xp > 0 ? { xp: { from: null, to: xp } } : {}),
          },
        },
        tx,
      );

      return {
        ok: true as const,
        mode: input.mode,
        xp,
        levelBefore: card.level,
        levelAfter,
        quantityAfter: Number(row.quantity),
        message: cardTradeResultMessage({
          mode: input.mode,
          cardName: card.cardTemplate.name,
          xp,
          levelBefore: card.level,
          levelAfter,
        }),
      };
    });
  } catch (error) {
    if (error instanceof TradeRefused) return { ok: false, code: error.code, message: error.message };
    logger.error(`[gamification] falha na troca de cartas: ${errorMessage(error)}`);
    return { ok: false, code: 'INTERNAL', message: 'Não foi possível fazer a troca agora. Tente de novo.' };
  }
}
