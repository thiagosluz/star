/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PLATAFORMA — "Isto ajudou?" da central de ajuda (FASE 189 · ADR-684)
 *
 *  `help_feedback` é tabela de PLATAFORMA (o artigo é do produto, não de uma
 *  instituição) e guarda só a CONTAGEM por artigo. Por isso mora aqui e usa
 *  `adminPrisma`: a role de runtime não alcança a tabela (ADR-191).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import type { HelpVote } from '@/domain/help/help-rules';
import { adminPrisma } from '@/lib/db/admin-client';
import { errorMessage } from '@/lib/db/prisma-errors';
import { logger } from '@/lib/observability/logger';

export interface HelpFeedbackCount {
  articleSlug: string;
  helpful: number;
  notHelpful: number;
  updatedAt: Date;
}

/**
 * Soma UM voto. É `INSERT ... ON CONFLICT DO UPDATE` com incremento no banco — dois
 * votos simultâneos no mesmo artigo não se sobrescrevem (invariante nº 5). Nunca
 * lança: a resposta da pessoa não pode virar tela de erro (invariante nº 8).
 */
export async function recordHelpFeedback(articleSlug: string, vote: HelpVote): Promise<boolean> {
  const helpful = vote === 'sim' ? 1 : 0;
  const notHelpful = vote === 'nao' ? 1 : 0;
  try {
    await adminPrisma.helpFeedback.upsert({
      where: { articleSlug },
      create: { articleSlug, helpful, notHelpful },
      update: {
        helpful: { increment: helpful },
        notHelpful: { increment: notHelpful },
      },
    });
    return true;
  } catch (error) {
    logger.error('help.feedback_record_failed', { articleSlug, error: errorMessage(error) });
    return false;
  }
}

export async function listHelpFeedback(): Promise<HelpFeedbackCount[]> {
  return adminPrisma.helpFeedback.findMany({ orderBy: { articleSlug: 'asc' } });
}
