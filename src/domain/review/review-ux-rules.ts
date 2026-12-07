/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — UX do Comitê Científico, Chamadas e Pareceres (FASE 137)
 *
 *  Regras puras (sem Prisma nem Next) para a Onda 3:
 *    1. Rótulos humanos em português para enums que vazavam em inglês no comitê
 *       (`RECOMMENDATION_LABELS`, `ASSIGNMENT_STATUS_LABELS`, `SUBMISSION_STATUS_LABELS`);
 *    2. Tom semântico de status da submissão (`submissionStatusTone`);
 *    3. Contagem de palavras-chave válidas no formulário público (`countProposalKeywords`);
 *    4. Orientação contextual por tipo de chamada (`describeProposalKindDefaults`).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import type { ProposalKind } from '@/domain/proposals/call-rules';

const PT_BR_SCORE_FORMATTER = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Formata notas de avaliação com vírgula decimal em pt-BR (ex.: `80,0`). */
export function formatScorePtBr(score: number): string {
  return PT_BR_SCORE_FORMATTER.format(score);
}

export const RECOMMENDATION_LABELS: Readonly<Record<string, string>> = {
  ACCEPT: 'Aceitar',
  MINOR_REVISION: 'Aceitar com revisões menores',
  MAJOR_REVISION: 'Revisões maiores',
  REJECT: 'Rejeitar',
};

export function formatRecommendationLabel(value: string): string {
  return RECOMMENDATION_LABELS[value] ?? value;
}

export const ASSIGNMENT_STATUS_LABELS: Readonly<Record<string, string>> = {
  INVITED: 'Convidado',
  ACCEPTED: 'Aceito',
  ASSIGNED: 'Atribuído',
  IN_PROGRESS: 'Em andamento',
  SUBMITTED: 'Parecer enviado',
  DECLINED: 'Recusado',
  RECUSED: 'Impedido',
};

export function formatAssignmentStatusLabel(value: string): string {
  return ASSIGNMENT_STATUS_LABELS[value] ?? value;
}

export type AssignmentStatusTone = 'success' | 'warning' | 'info' | 'destructive' | 'neutral';

export function assignmentStatusTone(status: string): AssignmentStatusTone {
  switch (status) {
    case 'SUBMITTED':
      return 'success';
    case 'INVITED':
    case 'ACCEPTED':
    case 'ASSIGNED':
      return 'info';
    case 'IN_PROGRESS':
      return 'warning';
    case 'DECLINED':
    case 'RECUSED':
      return 'destructive';
    default:
      return 'neutral';
  }
}

const AFFINITY_BAND_SUMMARY: Readonly<Record<string, string>> = {
  EXCELLENT: 'Afinidade excelente',
  GOOD: 'Afinidade boa',
  FAIR: 'Afinidade razoável',
  WEAK: 'Afinidade fraca',
};

export function formatAffinitySummary(band: string, score: number): string {
  const label = AFFINITY_BAND_SUMMARY[band] ?? 'Afinidade';
  return `${label} (${Math.round(score)}/100)`;
}

/**
 * Normaliza lista de palavras-chave de especialidade do revisor (separadas por
 * vírgula ou quebra de linha), removendo duplicatas e limitando a 20 itens.
 */
export function parseExpertiseKeywords(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(/[,\n]+/)) {
    const cleaned = part.trim().slice(0, 60);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= 20) break;
  }
  return result;
}

export const SUBMISSION_STATUS_LABELS: Readonly<Record<string, string>> = {
  DRAFT: 'Rascunho',
  SUBMITTED: 'Aguardando atribuição',
  UNDER_REVIEW: 'Em avaliação',
  REVISION_REQUESTED: 'Revisão solicitada',
  ACCEPTED: 'Aceita',
  REJECTED: 'Rejeitada',
  WITHDRAWN: 'Retirada',
  CANCELED: 'Cancelada',
};

export function formatSubmissionStatusLabel(status: string): string {
  return SUBMISSION_STATUS_LABELS[status] ?? status;
}

export type SubmissionStatusTone = 'success' | 'warning' | 'info' | 'destructive' | 'neutral';

export function submissionStatusTone(status: string): SubmissionStatusTone {
  switch (status) {
    case 'ACCEPTED':
      return 'success';
    case 'UNDER_REVIEW':
    case 'REVISION_REQUESTED':
      return 'warning';
    case 'SUBMITTED':
      return 'info';
    case 'REJECTED':
      return 'destructive';
    default:
      return 'neutral';
  }
}

/**
 * Conta palavras-chave distintas separadas por vírgula, espelhando a validação
 * do motor de submissões sem depender de regex pesada.
 */
export function countProposalKeywords(raw: string): number {
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const normalized = part.trim().toLowerCase();
    if (normalized.length > 0) {
      seen.add(normalized);
    }
  }
  return seen.size;
}

export function describeProposalKindDefaults(kind: ProposalKind): string {
  if (kind === 'PAPER' || kind === 'POSTER') {
    return 'Chamada científica: revisão cega por padrão, PDF anonimizado recomendado e vínculo com trilha para afinidade dos revisores.';
  }
  return 'Chamada de atividade/palestra: revisão aberta por padrão e trilha opcional — ideal para convidar palestrantes, minicursos e oficinas.';
}

export const SUBMISSION_FILE_KIND_LABELS: Readonly<Record<string, string>> = {
  BLIND_PDF: 'Versão cega (sem identificação)',
  IDENTIFIED_PDF: 'Versão identificada (com autores)',
  SUPPLEMENTARY: 'Material suplementar',
  PRESENTATION: 'Apresentação',
  CAMERA_READY: 'Versão final (camera-ready)',
};

export function formatSubmissionFileKindLabel(kind: string): string {
  return SUBMISSION_FILE_KIND_LABELS[kind] ?? kind;
}

// ─── O que o comitê lê depois de decidir (F185 · ADR-664) ───────────────────────
/**
 * A decisão em português, do jeito que se fala dela.
 *
 * A ação respondia "Decisão registrada: ACCEPTED." — o enum cru, na única frase que
 * confirma um ato definitivo para o autor.
 */
export const DECISION_RESULT_LABELS: Readonly<Record<string, string>> = {
  ACCEPTED: 'trabalho aceito',
  REJECTED: 'trabalho rejeitado',
  REVISION_REQUESTED: 'revisão solicitada ao autor',
};

export function decisionRecordedMessage(status: string): string {
  const label = DECISION_RESULT_LABELS[status] ?? formatSubmissionStatusLabel(status).toLowerCase();
  return `Decisão registrada: ${label}.`;
}
