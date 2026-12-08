/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PLATAFORMA — "Isto ajudou?" da central de ajuda (FASE 189 · ADR-684)
 *
 *  `help_feedback` é tabela de PLATAFORMA (o artigo é do produto, não de uma
 *  instituição) e guarda só a CONTAGEM por artigo. Por isso mora aqui e usa
 *  `adminPrisma`: a role de runtime não alcança a tabela (ADR-191).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { helpReasonColumn, type HelpReason, type HelpVote } from '@/domain/help/help-rules';
import { adminPrisma } from '@/lib/db/admin-client';
import { errorMessage } from '@/lib/db/prisma-errors';
import { logger } from '@/lib/observability/logger';

export interface HelpFeedbackCount {
  articleSlug: string;
  helpful: number;
  notHelpful: number;
  reasonNotFound: number;
  reasonMissingCase: number;
  reasonDidNotWork: number;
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

/**
 * Soma UM motivo do "Não" (complemento da F189). O `UPDATE` só acontece se a soma dos
 * motivos ainda está abaixo do número de "Não": motivo sem voto é envio forjado, e
 * aqui ele simplesmente não conta (0 linhas é resposta, não erro — invariante nº 5).
 * O CHECK da tabela é a última linha da mesma regra.
 *
 * Uma consulta ESTÁTICA por motivo, escolhida pelo mapa fechado do domínio: o nome da
 * coluna nunca é montado a partir do que chegou no formulário.
 */
export async function recordHelpReason(articleSlug: string, reason: HelpReason): Promise<boolean> {
  const column = helpReasonColumn(reason);
  try {
    const updated =
      column === 'reasonNotFound'
        ? await adminPrisma.$executeRaw`
            UPDATE "help_feedback" SET "reasonNotFound" = "reasonNotFound" + 1, "updatedAt" = now()
             WHERE "articleSlug" = ${articleSlug}
               AND "reasonNotFound" + "reasonMissingCase" + "reasonDidNotWork" < "notHelpful"`
        : column === 'reasonMissingCase'
          ? await adminPrisma.$executeRaw`
              UPDATE "help_feedback" SET "reasonMissingCase" = "reasonMissingCase" + 1, "updatedAt" = now()
               WHERE "articleSlug" = ${articleSlug}
                 AND "reasonNotFound" + "reasonMissingCase" + "reasonDidNotWork" < "notHelpful"`
          : await adminPrisma.$executeRaw`
              UPDATE "help_feedback" SET "reasonDidNotWork" = "reasonDidNotWork" + 1, "updatedAt" = now()
               WHERE "articleSlug" = ${articleSlug}
                 AND "reasonNotFound" + "reasonMissingCase" + "reasonDidNotWork" < "notHelpful"`;
    return updated === 1;
  } catch (error) {
    logger.error('help.feedback_reason_failed', { articleSlug, error: errorMessage(error) });
    return false;
  }
}

export async function listHelpFeedback(): Promise<HelpFeedbackCount[]> {
  return adminPrisma.helpFeedback.findMany({ orderBy: { articleSlug: 'asc' } });
}
