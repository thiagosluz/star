'use server';

/**
 * "Isto ajudou?" da central de ajuda (FASE 189 · ADR-684). Funciona com e sem sessão:
 * a ajuda pública (`/ajuda`) também pergunta. Nada da pessoa é lido para gravar — nem
 * a sessão — porque o que se guarda é só a contagem do artigo.
 */
import { headers } from 'next/headers';

import { isHelpReason, isHelpVote, type HelpVote } from '@/domain/help/help-rules';
import { loadHelpLibrary } from '@/lib/help/help-content';
import { consumePublicFormLimit } from '@/lib/http/public-form-limit';
import { recordHelpFeedback, recordHelpReason } from '@/lib/platform/help-feedback-service';

export interface HelpFeedbackState {
  status: 'idle' | 'recorded' | 'limited' | 'failed';
  vote: HelpVote | null;
}

export async function sendHelpFeedbackAction(
  _previous: HelpFeedbackState,
  formData: FormData,
): Promise<HelpFeedbackState> {
  const slug = formData.get('artigo');
  const vote = formData.get('voto');
  if (typeof slug !== 'string' || !isHelpVote(vote)) return { status: 'failed', vote: null };

  // Só artigo que existe: sem isto, qualquer texto viraria linha na tabela.
  const library = await loadHelpLibrary();
  if (!library.bySlug.has(slug)) return { status: 'failed', vote: null };

  const allowed = await consumePublicFormLimit({
    operation: 'HELP_FEEDBACK',
    target: slug,
    headers: await headers(),
  });
  if (!allowed) return { status: 'limited', vote };

  const recorded = await recordHelpFeedback(slug, vote);
  return { status: recorded ? 'recorded' : 'failed', vote };
}

export interface HelpReasonState {
  status: 'idle' | 'recorded' | 'limited' | 'failed';
}

/**
 * O motivo do "Não", depois do voto (complemento da F189). Mesmo balde de limite do
 * voto — é a mesma conversa — e a mesma régua: artigo que existe, valor de uma lista
 * fechada, nada da pessoa.
 */
export async function sendHelpReasonAction(
  _previous: HelpReasonState,
  formData: FormData,
): Promise<HelpReasonState> {
  const slug = formData.get('artigo');
  const reason = formData.get('motivo');
  if (typeof slug !== 'string' || !isHelpReason(reason)) return { status: 'failed' };

  const library = await loadHelpLibrary();
  if (!library.bySlug.has(slug)) return { status: 'failed' };

  const allowed = await consumePublicFormLimit({
    operation: 'HELP_FEEDBACK',
    target: slug,
    headers: await headers(),
  });
  if (!allowed) return { status: 'limited' };

  return { status: (await recordHelpReason(slug, reason)) ? 'recorded' : 'failed' };
}
