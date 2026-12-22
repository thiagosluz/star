'use server';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Server Actions — Gamificação
 *
 *  A autorização é verificada AQUI, não na página. Esconder o botão não impede a
 *  chamada: uma Server Action é um endpoint HTTP como qualquer outro.
 *
 *  As permissões `:own` recebem posse explícita (`ownerId` = usuário da sessão).
 *  Sem isso, `can()` nega — e a negação é intencional (fail-closed).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { type ActionGuardState, guardAction, guardEventAction } from '@/lib/auth/guard-action';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { claimMission } from '@/lib/gamification/task-service';
import { markCardsRevealed, setCardPinned } from '@/lib/gamification/card-service';
import { tradeDuplicates } from '@/lib/gamification/card-trade-service';
import { CARD_TRADE_MODES } from '@/domain/gamification/card-trade-rules';
import { revokeCardShareLink } from '@/lib/gamification/card-share-service';
import { grantCardForTrigger } from '@/lib/gamification/reward-engine';
import { awardTopReviewers } from '@/lib/gamification/achievement-service';
import { MAX_REVIEWER_AWARDS } from '@/domain/raffles/stage-rules';

export type GamificationActionState = ActionGuardState;

// ───────────────────────────────────────────────────────────────────────────────
//  Resgatar missão
// ───────────────────────────────────────────────────────────────────────────────
const claimSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  taskDefinitionId: z.string().uuid(),
});

export async function claimMissionAction(
  _prev: GamificationActionState | null,
  formData: FormData,
): Promise<GamificationActionState> {
  const parsed = claimSchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    taskDefinitionId: formData.get('taskDefinitionId'),
  });

  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Dados inválidos para resgatar a missão.' };
  }

  const auth = await guardAction<GamificationActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.XP_READ_OWN,
  });

  if (!auth.ok) return auth.state;

  const result = await claimMission({
    tenantId: auth.tenantId,
    userId: auth.userId,
    taskDefinitionId: parsed.data.taskDefinitionId,
  });

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  revalidatePath(tenantPath(parsed.data.tenantSlug, '/conquistas'));
  revalidatePath(tenantPath(parsed.data.tenantSlug, '/cartas'));

  return {
    ok: true,
    message: result.alreadyClaimed
      ? 'Esta missão já havia sido resgatada.'
      : `Missão resgatada: +${result.xpAwarded} XP.`,
    data: {
      taskName: result.taskName,
      xpAwarded: result.xpAwarded,
      levelAfter: result.reward.levelAfter,
      leveledUp: result.reward.leveledUp,
      prestiged: result.reward.prestiged,
      currentStreak: result.reward.currentStreak,
      cards: result.cards,
    },
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Destacar carta
// ───────────────────────────────────────────────────────────────────────────────
const pinSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  userCardId: z.string().uuid(),
  isPinned: z.enum(['true', 'false']).transform((value) => value === 'true'),
});

export async function pinCardAction(
  _prev: GamificationActionState | null,
  formData: FormData,
): Promise<GamificationActionState> {
  const parsed = pinSchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    userCardId: formData.get('userCardId'),
    isPinned: formData.get('isPinned') ?? 'true',
  });

  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Dados inválidos para destacar a carta.' };
  }

  const auth = await guardAction<GamificationActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.CARD_READ_OWN,
  });

  if (!auth.ok) return auth.state;

  const result = await setCardPinned({
    tenantId: auth.tenantId,
    userId: auth.userId,
    userCardId: parsed.data.userCardId,
    isPinned: parsed.data.isPinned,
  });

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  revalidatePath(tenantPath(parsed.data.tenantSlug, '/cartas'));

  return {
    ok: true,
    message: parsed.data.isPinned ? 'Carta destacada no seu perfil.' : 'Carta removida do destaque.',
    data: { pinnedCount: result.pinnedCount },
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Revelação de cartas novas (Cartas · Fase 3)
// ───────────────────────────────────────────────────────────────────────────────
const revealSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  templateIds: z.array(z.string().uuid()).max(200),
});

/**
 * A pessoa viu a revelação. Sem `revalidatePath`: o álbum já está na tela com as
 * cartas; recarregá-lo só para tirar o selo de "a revelar" faria a página piscar.
 */
export async function revealCardsAction(input: {
  tenantSlug: string;
  templateIds: string[];
}): Promise<GamificationActionState> {
  const parsed = revealSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Dados inválidos para revelar as cartas.' };
  }

  const auth = await guardAction<GamificationActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.CARD_READ_OWN,
  });
  if (!auth.ok) return auth.state;

  const result = await markCardsRevealed({
    tenantId: auth.tenantId,
    userId: auth.userId,
    templateIds: parsed.data.templateIds,
  });
  if (!result.ok) return { ok: false, code: result.code, message: result.message };

  return { ok: true, message: 'Cartas reveladas.', data: { revealed: result.revealed } };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Trocar repetidas (FASE 180 · ADR-635)
// ───────────────────────────────────────────────────────────────────────────────
const tradeSchema = z.object({
  tenantSlug: z.string().min(1),
  userCardId: z.string().uuid(),
  cardSlug: z.string().min(1).max(120),
  mode: z.enum(CARD_TRADE_MODES as unknown as [string, ...string[]]).transform((value) => value as 'XP' | 'FOIL'),
});

/**
 * Mesma permissão de destacar a carta: é um ato sobre o PRÓPRIO álbum. A posse é
 * conferida no serviço (a linha precisa ser do usuário da sessão) e o `UPDATE`
 * condicional decide a corrida — esconder o botão não impede a chamada.
 */
export async function tradeCardsAction(
  _prev: GamificationActionState | null,
  formData: FormData,
): Promise<GamificationActionState> {
  const parsed = tradeSchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    userCardId: formData.get('userCardId'),
    cardSlug: formData.get('cardSlug'),
    mode: formData.get('mode'),
  });
  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Escolha o que receber pela troca.' };
  }

  const auth = await guardAction<GamificationActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.CARD_READ_OWN,
  });
  if (!auth.ok) return auth.state;

  const result = await tradeDuplicates({
    tenantId: auth.tenantId,
    userId: auth.userId,
    userCardId: parsed.data.userCardId,
    mode: parsed.data.mode,
  });
  if (!result.ok) return { ok: false, code: result.code, message: result.message };

  revalidatePath(tenantPath(parsed.data.tenantSlug, '/cartas'));
  revalidatePath(tenantPath(parsed.data.tenantSlug, `/cartas/${parsed.data.cardSlug}`));
  return { ok: true, message: result.message, data: { level: result.levelAfter, xp: result.xp } };
}

/**
 * ───────────────────────────────────────────────────────────────────────────────
 *  Compartilhar a carta — a criação do link mudou de casa na FASE 51
 * ───────────────────────────────────────────────────────────────────────────────
 *  `shareCardAction` criava o link SEM validade e sem contagem, e ficou órfã quando a
 *  dívida E70 trouxe prazo opcional e medição de acessos: a criação passou a viver em
 *  `card-share-actions.ts` (com a validade escolhida na tela). A ação antiga foi
 *  REMOVIDA em vez de deixada no lugar — duas portas para criar o mesmo link
 *  divergiriam no primeiro ajuste, e a que ninguém usa é a que ninguém testa.
 */
const revokeShareSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  linkId: z.string().uuid(),
});

/** Revoga o link: o endereço deixa de abrir imediatamente. */
export async function revokeCardShareAction(
  _prev: GamificationActionState | null,
  formData: FormData,
): Promise<GamificationActionState> {
  const parsed = revokeShareSchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    linkId: formData.get('linkId'),
  });

  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Dados inválidos para revogar o link.' };
  }

  const auth = await guardAction<GamificationActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.CARD_READ_OWN,
  });

  if (!auth.ok) return auth.state;

  const result = await revokeCardShareLink({
    tenantId: auth.tenantId,
    userId: auth.userId,
    linkId: parsed.data.linkId,
  });

  if (!result.ok) return { ok: false, code: result.code, message: result.message };

  revalidatePath(tenantPath(parsed.data.tenantSlug, '/cartas'));

  return { ok: true, message: 'Link revogado. Ele não abre mais.', data: { url: null } };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Ajuste manual de XP (organização)
// ───────────────────────────────────────────────────────────────────────────────
// ───────────────────────────────────────────────────────────────────────────────
//  Concessão manual de carta (organização)
// ───────────────────────────────────────────────────────────────────────────────
const grantSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  userId: z.string().uuid(),
  cardTemplateId: z.string().uuid(),
  reason: z.string().trim().min(4).max(300).optional(),
});

export async function grantCardAction(
  _prev: GamificationActionState | null,
  formData: FormData,
): Promise<GamificationActionState> {
  const parsed = grantSchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    userId: formData.get('userId'),
    cardTemplateId: formData.get('cardTemplateId'),
    reason: formData.get('reason') || undefined,
  });

  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Dados inválidos para conceder a carta.' };
  }

  const auth = await guardAction<GamificationActionState>({ tenantSlug: parsed.data.tenantSlug, permission: PERMISSIONS.CARD_GRANT });
  if (!auth.ok) return auth.state;

  /**
   * A concessão manual passa pelo MESMO caminho de tiragem das cartas
   * automáticas: respeita nível exigido, janela de disponibilidade e limite de
   * tiragem. Um "passe livre" administrativo criaria cartas além da tiragem e
   * quebraria a escassez que dá valor à coleção.
   */
  const result = await grantCardForTrigger({
    tenantId: auth.tenantId,
    userId: parsed.data.userId,
    trigger: 'MANUAL_GRANT',
    templateId: parsed.data.cardTemplateId,
    sourceRef: parsed.data.reason ?? null,
    actorId: auth.userId,
  });

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  if (result.cards.length === 0) {
    return {
      ok: false,
      code: 'NOT_GRANTED',
      message:
        'A carta não foi concedida: verifique nível exigido, janela de disponibilidade e tiragem restante.',
    };
  }

  revalidatePath(tenantPath(parsed.data.tenantSlug, '/cartas'));

  return {
    ok: true,
    message: `Carta concedida: ${result.cards[0]?.name ?? ''}.`,
    data: { cards: result.cards },
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Revisor destaque do evento (FASE 16, item F1)
// ───────────────────────────────────────────────────────────────────────────────
const topReviewerSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  eventId: z.string().uuid(),
  /**
   * Quantos premiar. O teto vem do DOMÍNIO (`MAX_REVIEWER_AWARDS`): a carta de
   * destaque existe por ser escassa, e um limite escrito no schema e outro na tela
   * divergiriam no primeiro ajuste (FASE 22, item G10).
   */
  top: z.coerce.number().int().min(1).max(MAX_REVIEWER_AWARDS).default(1),
});

/**
 * Premia o(s) revisor(es) que mais concluíram pareceres neste evento.
 *
 * O gatilho `REVIEWER_TOP` existia no catálogo e nunca disparava. Ele é MANUAL (e
 * não derivado de um crédito de XP) porque "ser o destaque" é um julgamento sobre o
 * evento inteiro: o comitê encerra, o ranking é calculado e a premiação é um ato —
 * não um efeito colateral de cada parecer enviado.
 *
 * A autorização é `card:grant` (conceder carta), a mesma da concessão manual: quem
 * pode dar uma carta a dedo pode dar a carta de reconhecimento.
 */
export async function awardTopReviewersAction(
  _prev: GamificationActionState | null,
  formData: FormData,
): Promise<GamificationActionState> {
  const parsed = topReviewerSchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    eventId: formData.get('eventId'),
    top: formData.get('top') ?? 1,
  });

  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Dados inválidos para premiar revisores.' };
  }

  const auth = await guardEventAction<GamificationActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.CARD_GRANT,
    eventId: parsed.data.eventId,
  });
  if (!auth.ok) return auth.state;

  const result = await awardTopReviewers({
    tenantId: auth.tenantId,
    eventId: parsed.data.eventId,
    actorId: auth.userId,
    top: parsed.data.top,
  });

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  revalidatePath(tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}`));

  if (result.awarded.length === 0) {
    return {
      ok: false,
      code: 'NO_REVIEWER',
      message: result.reason ?? 'Nenhum revisor elegível ao reconhecimento neste evento.',
    };
  }

  const names = result.awarded
    .map((entry) => `${entry.reviewerName} (${entry.completedReviews} pareceres)`)
    .join(', ');

  return {
    ok: true,
    message: `Reconhecimento concedido a ${names}.`,
    data: { awarded: result.awarded },
  };
}