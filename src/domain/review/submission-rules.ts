/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CAMADA DE DOMÍNIO — Ciclo de vida da submissão e integridade de arquivos
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O PRINCÍPIO QUE ORGANIZA ESTE MÓDULO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Uma submissão científica tem valor de registro: ela documenta o que foi
 *  avaliado e quando. Por isso, tudo aqui é pensado para tornar difícil
 *  "reescrever a história":
 *
 *    • transições de status são uma máquina de estados explícita;
 *    • uma submissão enviada só volta a rascunho pelo comitê, com motivo;
 *    • o hash do arquivo é registrado e verificado — trocar o PDF depois de
 *      enviado é detectável;
 *    • reenviar durante a revisão cria uma VERSÃO NOVA, preservando a anterior.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  SOBRE O LIMITE DE TAMANHO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O limite aqui é a última linha de defesa. O limite primário é aplicado na
 *  geração da URL pré-assinada (o S3 rejeita o corpo maior) e no `Content-Length`
 *  declarado. Mesmo assim validamos no domínio: nunca confie em uma única
 *  camada para uma regra que protege o sistema.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { isScientific, type ProposalKind } from '@/domain/proposals/call-rules';

export type SubmissionStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'REVISION_REQUESTED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'CANCELED';

export type SubmissionFileKind =
  | 'BLIND_PDF'
  | 'IDENTIFIED_PDF'
  | 'SUPPLEMENTARY'
  | 'PRESENTATION'
  | 'CAMERA_READY';

// ───────────────────────────────────────────────────────────────────────────────
//  Máquina de estados
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Transições permitidas.
 *
 * Leia com atenção os estados TERMINAIS (lista vazia): `ACCEPTED` e `REJECTED`
 * não voltam atrás por ação do autor. Isso é intencional — o resultado de uma
 * avaliação é um registro, e "desfazer" um aceite publicado geraria inconsistência
 * entre o que o autor viu e o que o comitê decidiu. Mudanças nesses casos são
 * feitas por uma AÇÃO ADMINISTRATIVA explícita (que gera auditoria), não por uma
 * transição silenciosa.
 */
const ALLOWED_TRANSITIONS: Record<SubmissionStatus, readonly SubmissionStatus[]> = {
  DRAFT: ['SUBMITTED', 'WITHDRAWN', 'CANCELED', 'REVISION_REQUESTED', 'ACCEPTED', 'REJECTED'],
  SUBMITTED: ['UNDER_REVIEW', 'REVISION_REQUESTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'CANCELED'],
  UNDER_REVIEW: ['REVISION_REQUESTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'CANCELED'],
  REVISION_REQUESTED: ['SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'CANCELED'],
  // Terminais para o autor.
  ACCEPTED: [],
  REJECTED: [],
  WITHDRAWN: [],
  CANCELED: [],
};

export function canTransitionSubmission(
  from: SubmissionStatus,
  to: SubmissionStatus,
): boolean {
  if (from === to) return false;
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/** O status é terminal (nenhuma transição de autor é possível)? */
export function isTerminalStatus(status: SubmissionStatus): boolean {
  return ALLOWED_TRANSITIONS[status].length === 0;
}

/** A submissão ainda aceita edição de conteúdo pelo autor? */
export function isEditableByAuthor(status: SubmissionStatus): boolean {
  return status === 'DRAFT' || status === 'REVISION_REQUESTED';
}

/**
 * O autor pode EXCLUIR esta submissão?
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  SÓ O RASCUNHO — E A RAZÃO É O PRINCÍPIO DESTE MÓDULO
 * ─────────────────────────────────────────────────────────────────────────────
 *  Uma submissão ENVIADA documenta o que foi avaliado e quando: existem
 *  atribuições de parecerista, pareceres e um `blindSnapshot` apontando para ela.
 *  Apagá-la seria "reescrever a história" — exatamente o que este módulo existe
 *  para impedir. Quem precisa desistir de um trabalho enviado usa a retirada
 *  (`WITHDRAWN`), que preserva o registro e o torna explícito.
 *
 *  O rascunho é outra coisa: nunca saiu da mão do autor, ninguém o avaliou e nada
 *  aponta para ele. Poder apagá-lo é o que permite corrigir um envio errado sem
 *  deixar lixo na própria lista.
 *
 *  Repare que `REVISION_REQUESTED` é EDITÁVEL (`isEditableByAuthor`) e mesmo assim
 *  NÃO é excluível: a essa altura já houve envio e já existe parecer que se refere
 *  a uma versão específica. Editar e excluir são perguntas diferentes.
 */
export function canDeleteSubmission(status: SubmissionStatus): boolean {
  return status === 'DRAFT';
}

/**
 * O autor pode REMOVER um arquivo já anexado à submissão?
 * Apenas em RASCUNHO: depois do envio, o arquivo faz parte do histórico avaliado
 * (em `REVISION_REQUESTED`, o autor substitui enviando uma nova versão `v2`, sem apagar `v1`).
 */
export function canRemoveSubmissionFile(status: SubmissionStatus): boolean {
  return status === 'DRAFT';
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O AUTOR PODE RETIRAR O PRÓPRIO TRABALHO (FASE 56 · dívida E31)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ISTO NÃO É `canDeleteSubmission`
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Excluir só vale no RASCUNHO, porque depois do envio existem pareceres e atribuições
 *  apontando para a submissão: apagar destruiria o registro da avaliação. RETIRAR é
 *  outra coisa — o trabalho sai do páreo e o registro FICA, com o estado explícito.
 *
 *  A máquina de estados já previa `WITHDRAWN` desde a revisão da FASE 4, e o limite de
 *  propostas por trilha já a ignorava na contagem; o que não existia era CAMINHO: só a
 *  comissão conseguia cancelar. Quem enviava por engano ficava esperando um pedido
 *  manual, e o trabalho seguia no páreo até alguém agir.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE O AUTOR NÃO PODE RETIRAR — E POR QUÊ
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Decidido o resultado (`ACCEPTED`/`REJECTED`), a retirada reescreveria a história do
 *  comitê: o parecer existe, a decisão está na trilha, e o programa do evento pode já
 *  contar com o trabalho. Depois disso, quem conversa com a comissão é a pessoa, não o
 *  botão. `CANCELED` e `WITHDRAWN` são terminais, e rascunho retirado também sai do
 *  páreo — não há o que retirar duas vezes.
 *
 *  A lista de permitidos sai da TABELA DE TRANSIÇÕES (fonte única): se um estado novo
 *  ganhar caminho para `WITHDRAWN`, ele passa a valer aqui sem ninguém lembrar de vir
 *  mexer nesta função.
 */
export function canWithdrawSubmission(status: SubmissionStatus): boolean {
  /**
   * RASCUNHO NÃO SE RETIRA, SE EXCLUI. Os dois caminhos levam ao mesmo lugar — o
   * trabalho sai do páreo —, mas o rascunho nunca foi enviado: não há parecer, não há
   * atribuição e não há protocolo a preservar. Oferecer os dois botões na mesma tela
   * faria a pessoa escolher entre duas ações que parecem a mesma coisa e não são.
   */
  if (status === 'DRAFT') return false;

  return ALLOWED_TRANSITIONS[status].includes('WITHDRAWN');
}

/**
 * ───────────────────────────────────────────────────────────────────────────────
 *  Trocar a TRILHA do rascunho (FASE 51 · dívida E32)
 * ───────────────────────────────────────────────────────────────────────────────
 *  A trilha ficou de fora da edição de conteúdo desde a revisão da FASE 4, e por um
 *  motivo bom: trocá-la muda a RUBRICA de avaliação, o requisito de versão cega e a
 *  fila de revisores — é decisão do comitê, não ajuste de texto. Quem errou a trilha
 *  tinha de excluir o rascunho e recomeçar, e recomeçar do zero por causa de um
 *  seletor é o tipo de atrito que faz a pessoa desistir do trabalho.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE FAZ A TROCA SER SEGURA — E O QUE A PROÍBE
 * ─────────────────────────────────────────────────────────────────────────────
 *  A troca só é permitida enquanto NADA depende da classificação:
 *    • `DRAFT` — o trabalho nunca saiu da mão do autor;
 *    • NENHUM parecer (`reviewCount = 0`) — um parecer responde a uma rubrica, e a
 *      rubrica vem da trilha; trocá-la depois invalidaria a nota que alguém já deu;
 *    • NENHUMA atribuição a revisor (`assignmentCount = 0`) — a fila foi montada por
 *      trilha, e mudar a trilha deixaria a atribuição apontando para outra regra.
 *
 *  Depois disso, a resposta é NÃO com o caminho: quem precisa reclassificar fala com
 *  o comitê (a decisão tem registro, e o comitê tem tela para isso). Recusar sem
 *  dizer o que fazer seria repetir o defeito que esta dívida descreve.
 *
 *  As duas contagens entram na assinatura — e não apenas o `status` —, porque a
 *  regra precisa continuar verdadeira se um dia existir parecer em rascunho: a
 *  pergunta é sobre DEPENDÊNCIAS, e o estado é só o indício mais comum delas.
 */
export function canChangeSubmissionTrack(input: {
  status: SubmissionStatus;
  reviewCount: number;
  assignmentCount: number;
}): SubmissionTrackChangeVerdict {
  if (input.reviewCount > 0) {
    return {
      allowed: false,
      code: 'HAS_REVIEWS',
      message:
        'Esta submissão já tem parecer, e o parecer responde à rubrica da trilha atual. ' +
        'Fale com o comitê para reclassificar.',
    };
  }

  if (input.assignmentCount > 0) {
    return {
      allowed: false,
      code: 'HAS_ASSIGNMENTS',
      message:
        'Esta submissão já foi distribuída a revisores, e a distribuição foi feita por trilha. ' +
        'Fale com o comitê para reclassificar.',
    };
  }

  if (input.status !== 'DRAFT') {
    return {
      allowed: false,
      code: 'NOT_DRAFT',
      message:
        'A trilha só pode ser trocada enquanto a submissão é rascunho. ' +
        'Depois do envio, reclassificar é decisão do comitê.',
    };
  }

  return { allowed: true };
}

export interface SubmissionTrackChangeVerdict {
  allowed: boolean;
  code?: 'HAS_REVIEWS' | 'HAS_ASSIGNMENTS' | 'NOT_DRAFT';
  message?: string;
}

/**
 * Reenviar durante a revisão cria uma nova versão?
 *
 * Quando a submissão já está em análise, o autor pode ser autorizado a corrigir
 * o arquivo. Isso NÃO deve apagar o que foi avaliado: criamos uma versão nova e
 * preservamos a anterior, para que o parecer continue rastreável ao arquivo que
 * o originou.
 */
export function requiresNewVersionForResubmission(status: SubmissionStatus): boolean {
  return status === 'UNDER_REVIEW' || status === 'SUBMITTED' || status === 'REVISION_REQUESTED';
}

// ───────────────────────────────────────────────────────────────────────────────
//  Requisitos de arquivo
// ───────────────────────────────────────────────────────────────────────────────
/** 25 MiB — suficiente para um artigo com figuras em alta resolução. */
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;

/** Assinatura de arquivo PDF: `%PDF-`. */
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d];

export type FileValidationError =
  | { code: 'TOO_LARGE'; message: string }
  | { code: 'EMPTY'; message: string }
  | { code: 'NOT_PDF'; message: string }
  | { code: 'INVALID_MIME'; message: string };

export type FileValidation =
  | { valid: true }
  | { valid: false; errors: FileValidationError[] };

export interface FileDescriptor {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Primeiros bytes do arquivo, quando disponíveis (validação da assinatura). */
  magicBytes?: readonly number[] | null;
}

/**
 * Valida um arquivo de submissão.
 *
 * A checagem de `mimeType` sozinha é fraca: o tipo declarado pelo cliente é
 * arbitrário. Quando os bytes iniciais estão disponíveis, validamos a assinatura
 * real do PDF — a única forma confiável de afirmar "isto é um PDF".
 */
export function validateSubmissionFile(file: FileDescriptor): FileValidation {
  const errors: FileValidationError[] = [];

  if (!Number.isFinite(file.sizeBytes) || file.sizeBytes <= 0) {
    errors.push({
      code: 'EMPTY',
      message: 'O arquivo está vazio.',
    });
  } else if (file.sizeBytes > MAX_FILE_SIZE_BYTES) {
    errors.push({
      code: 'TOO_LARGE',
      message: `O arquivo excede o limite de ${Math.floor(
        MAX_FILE_SIZE_BYTES / 1024 / 1024,
      )} MB.`,
    });
  }

  if (file.magicBytes && file.magicBytes.length > 0) {
    // Assinatura presente: é a evidência mais forte.
    if (!matchesPdfSignature(file.magicBytes)) {
      errors.push({
        code: 'NOT_PDF',
        message: 'O arquivo não é um PDF válido.',
      });
    }
  } else if (!isPdfMime(file.mimeType)) {
    // Sem assinatura, caímos no tipo declarado (mais fraco, mas melhor que nada).
    errors.push({
      code: 'INVALID_MIME',
      message: 'Envie o arquivo em PDF.',
    });
  }

  return errors.length > 0 ? { valid: false, errors } : { valid: true };
}

function matchesPdfSignature(bytes: readonly number[]): boolean {
  if (bytes.length < PDF_MAGIC.length) return false;
  return PDF_MAGIC.every((byte, index) => bytes[index] === byte);
}

export function isPdfMime(mimeType: string): boolean {
  const normalized = mimeType.trim().toLowerCase();
  return normalized === 'application/pdf' || normalized === 'application/x-pdf';
}

/**
 * Confere se a chave do objeto pertence exatamente à submissão dentro do tenant e
 * do evento (Fatia 1 · C1), impedindo path traversal (`..`, `\`) ou referência a
 * objetos de outros tenants/submissões/buckets.
 */
export function isOwnedSubmissionObjectKey(input: {
  tenantId: string;
  eventId: string;
  submissionId: string;
  objectKey: string;
}): boolean {
  if (!input.objectKey) return false;
  if (
    input.objectKey.includes('..') ||
    input.objectKey.includes('\\') ||
    input.objectKey.includes('//') ||
    /[\x00-\x1f\x7f]/.test(input.objectKey)
  ) {
    return false;
  }

  const prefix = `tenants/${input.tenantId}/eventos/${input.eventId}/submissoes/${input.submissionId}/`;
  return input.objectKey.startsWith(prefix) && input.objectKey.length > prefix.length;
}

// ───────────────────────────────────────────────────────────────────────────────
//  Integridade do artefato
// ───────────────────────────────────────────────────────────────────────────────
/** SHA-256 em hexadecimal minúsculo. */
const SHA256_HEX = /^[a-f0-9]{64}$/;

export function isSha256Hex(value: string): boolean {
  return SHA256_HEX.test(value);
}

export type IntegrityCheckResult =
  | { ok: true }
  | {
      ok: false;
      reason: 'HASH_MISMATCH' | 'SIZE_MISMATCH' | 'MISSING_OBJECT' | 'INVALID_HASH' | 'MISSING_CHECKSUM';
      message: string;
    };

/**
 * Confere o objeto armazenado contra o que foi declarado no upload.
 *
 * ─── POR QUE ISTO EXISTE ─────────────────────────────────────────────────────
 * O upload vai direto para o S3 via URL pré-assinada: o arquivo NUNCA passa pelo
 * servidor da aplicação. Isso é bom (escala, memória) e é um risco: a aplicação
 * não vê o conteúdo. A conferência pós-upload é o que fecha essa lacuna —
 * comparamos o que o storage reporta (tamanho e metadados de checksum) com o que
 * o cliente declarou.
 *
 * Um hash divergente significa que o objeto mudou entre o upload e a
 * confirmação. Nunca aceitamos: o arquivo pode ter sido trocado.
 */
export function verifyStoredObject(input: {
  declaredSize: number;
  storedSize: number;
  declaredChecksum: string;
  /** Checksum reportado pelo storage (quando disponível). */
  storedChecksum?: string | null;
  /** Exige que o storage tenha reportado checksum independente (uploads assinados). */
  requireChecksum?: boolean;
}): IntegrityCheckResult {
  const { declaredSize, storedSize, declaredChecksum, storedChecksum, requireChecksum } = input;

  if (!isSha256Hex(declaredChecksum)) {
    return {
      ok: false,
      reason: 'INVALID_HASH',
      message: 'O hash declarado do arquivo é inválido.',
    };
  }

  if (storedSize <= 0) {
    return {
      ok: false,
      reason: 'MISSING_OBJECT',
      message: 'O arquivo não foi encontrado no armazenamento.',
    };
  }

  if (declaredSize !== storedSize) {
    return {
      ok: false,
      reason: 'SIZE_MISMATCH',
      message: `O tamanho do arquivo armazenado (${storedSize} bytes) difere do enviado (${declaredSize} bytes).`,
    };
  }

  if (requireChecksum && !storedChecksum) {
    return {
      ok: false,
      reason: 'MISSING_CHECKSUM',
      message: 'O armazenamento não confirmou a integridade do arquivo. Reenvie o arquivo.',
    };
  }

  // Só comparamos checksums quando o storage realmente fornece um (ou quando exigido acima).
  if (storedChecksum && storedChecksum.toLowerCase() !== declaredChecksum.toLowerCase()) {
    return {
      ok: false,
      reason: 'HASH_MISMATCH',
      message:
        'O conteúdo do arquivo armazenado não corresponde ao enviado. Reenvie o arquivo.',
    };
  }

  return { ok: true };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Conteúdo mínimo da submissão
// ───────────────────────────────────────────────────────────────────────────────
export const MIN_TITLE_LENGTH = 8;
export const MAX_TITLE_LENGTH = 300;
export const MIN_ABSTRACT_LENGTH = 150;
export const MAX_ABSTRACT_LENGTH = 5000;
export const MIN_KEYWORDS = 3;
export const MAX_KEYWORDS = 8;

export type ContentValidationError = {
  field: 'title' | 'abstract' | 'keywords' | 'language';
  code: 'TOO_SHORT' | 'TOO_LONG' | 'TOO_FEW' | 'TOO_MANY' | 'INVALID';
  message: string;
};

export type ContentValidation =
  | { valid: true }
  | { valid: false; errors: ContentValidationError[] };

/** Idioma aceito para o texto submetido (BCP-47 simplificado). */
const SUPPORTED_LANGUAGES = new Set(['pt-BR', 'en', 'es']);

/**
 * Normaliza a lista de palavras-chave: sem vazias, sem duplicatas (ignorando caixa).
 *
 * É a MESMA lista que a validação conta e a que se grava. Duplicata que passa na
 * contagem e fica no banco é pior do que parece: a afinidade dos revisores é
 * calculada por interseção de termos, e `teste, teste, teste` viraria três
 * palavras distintas na tela e UMA no índice — o autor veria "3 palavras-chave" e
 * o sistema trabalharia com uma.
 */
export function normalizeKeywords(keywords: readonly string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];

  for (const keyword of keywords) {
    const trimmed = keyword.trim();
    if (trimmed.length === 0) continue;

    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;

    seen.add(key);
    unique.push(trimmed);
  }

  return unique;
}

/**
 * Valida o conteúdo textual de uma submissão.
 *
 * O resumo mínimo de 150 caracteres não é burocracia: um resumo muito curto
 * torna impossível avaliar o trabalho, e o revisor acaba recusando por falta de
 * informação em vez de por mérito.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  A MESMA REGRA VALE PARA O RASCUNHO (revisão da FASE 4)
 * ─────────────────────────────────────────────────────────────────────────────
 *  Esta função nasceu para o ENVIO, e por isso o rascunho podia nascer inválido —
 *  o autor preenchia uma palavra-chave, salvava, e só descobria o problema no fim,
 *  com um "a submissão está incompleta" que não dizia o que corrigir nem oferecia
 *  onde. Criar e editar usam agora as MESMAS regras: o que é obrigatório para
 *  enviar é obrigatório para salvar.
 */
export function validateSubmissionContent(input: {
  title: string;
  abstract: string;
  keywords: readonly string[];
  language: string;
}): ContentValidation {
  const errors: ContentValidationError[] = [];

  const title = input.title.trim();
  if (title.length < MIN_TITLE_LENGTH) {
    errors.push({
      field: 'title',
      code: 'TOO_SHORT',
      message: `O título deve ter ao menos ${MIN_TITLE_LENGTH} caracteres.`,
    });
  } else if (title.length > MAX_TITLE_LENGTH) {
    errors.push({
      field: 'title',
      code: 'TOO_LONG',
      message: `O título deve ter no máximo ${MAX_TITLE_LENGTH} caracteres.`,
    });
  }

  const abstract = input.abstract.trim();
  if (abstract.length < MIN_ABSTRACT_LENGTH) {
    errors.push({
      field: 'abstract',
      code: 'TOO_SHORT',
      message: `O resumo deve ter ao menos ${MIN_ABSTRACT_LENGTH} caracteres para permitir avaliação.`,
    });
  } else if (abstract.length > MAX_ABSTRACT_LENGTH) {
    errors.push({
      field: 'abstract',
      code: 'TOO_LONG',
      message: `O resumo deve ter no máximo ${MAX_ABSTRACT_LENGTH} caracteres.`,
    });
  }

  const uniqueKeywords = normalizeKeywords(input.keywords);

  if (uniqueKeywords.length < MIN_KEYWORDS) {
    errors.push({
      field: 'keywords',
      code: 'TOO_FEW',
      message: `Informe ao menos ${MIN_KEYWORDS} palavras-chave distintas.`,
    });
  } else if (uniqueKeywords.length > MAX_KEYWORDS) {
    errors.push({
      field: 'keywords',
      code: 'TOO_MANY',
      message: `Informe no máximo ${MAX_KEYWORDS} palavras-chave.`,
    });
  }

  if (!SUPPORTED_LANGUAGES.has(input.language)) {
    errors.push({
      field: 'language',
      code: 'INVALID',
      message: 'Idioma não suportado. Use pt-BR, en ou es.',
    });
  }

  return errors.length > 0 ? { valid: false, errors } : { valid: true };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Prontidão para envio
// ───────────────────────────────────────────────────────────────────────────────
export interface SubmissionReadinessInput {
  title: string;
  abstract: string;
  keywords: readonly string[];
  language: string;
  trackId?: string | null;
  /** Artefatos já confirmados (com integridade verificada). */
  files: readonly { kind: SubmissionFileKind; checksum: string | null }[];
  /** A trilha exige versão cega? */
  requiresBlindReview: boolean;
  /** Ao menos um autor precisa ter sido informado. */
  authorCount: number;
  /**
   * FASE 33 — o TIPO da chamada de origem, quando a proposta veio de uma.
   *
   * Ausente/nulo = submissão científica das fases anteriores (trilha e PDF
   * obrigatórios). Preenchido com um tipo NÃO científico (palestrante, minicurso,
   * oficina, mesa), a trilha temática deixa de ser exigida e o arquivo passa a ser
   * OPCIONAL — quem propõe um minicurso descreve a proposta, não anexa um artigo.
   *
   * O que é científico NÃO afrouxa: `PAPER` e `POSTER` continuam exigindo os dois.
   */
  proposalKind?: ProposalKind | null;
}

export interface SubmissionReadiness {
  ready: boolean;
  blockers: readonly string[];
  warnings: readonly string[];
}

// ───────────────────────────────────────────────────────────────────────────────
//  O que a submissão EXIGE — uma fonte para a recusa e para a tela
// ───────────────────────────────────────────────────────────────────────────────
/**
 * O artefato que a régua abaixo cobra — e que a página da chamada ANUNCIA.
 *
 * `ANY_PDF` é "qualquer versão do trabalho": quem não exige revisão cega aceita a
 * anonimizada ou a identificada, porque as duas são o trabalho.
 */
export type SubmissionArtifactKey = 'BLIND_PDF' | 'IDENTIFIED_PDF' | 'ANY_PDF';

export interface SubmissionArtifactRequirement {
  key: SubmissionArtifactKey;
  /** A frase da TELA — é ela que "O que esta chamada pede" mostra. */
  label: string;
  /** Bloqueia o envio? `false` = recomendação (a régua devolve como AVISO). */
  required: boolean;
  /** A recusa que a régua devolve quando o artefato falta e é obrigatório. */
  refusal?: string;
  /** O aviso que a régua devolve quando o artefato falta e não é obrigatório. */
  notice?: string;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  AS EXIGÊNCIAS DE ARQUIVO, EM UM LUGAR SÓ (FASE 74 · fatia 2)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O DEFEITO QUE ISTO CONSERTA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A página da chamada dizia o que o formulário pede (título, resumo, campos do
 *  tipo) e NÃO dizia o que o SERVIDOR exige para aceitar o envio. A pessoa
 *  preenchia tudo, recebia "anexe a versão sem identificação dos autores" e não
 *  tinha onde anexar — a promessa e a exigência apareciam separadas.
 *
 *  Escrever a frase na tela resolveria hoje e divergiria amanhã: a régua abaixo
 *  mudaria (um aviso virasse bloqueio, um tipo deixasse de exigir arquivo) e o
 *  anúncio continuaria o mesmo. Por isso a régua e o anúncio leem ESTA função —
 *  acrescentar uma exigência aqui a faz aparecer nos dois lugares, e o teste que
 *  compara as duas listas prende a coincidência.
 *
 *  A ordem também é a da tela: primeiro o que o envio exige, depois o que é
 *  recomendação.
 */
export function submissionArtifactRequirements(input: {
  requiresBlindReview: boolean;
  proposalKind?: ProposalKind | null;
}): readonly SubmissionArtifactRequirement[] {
  if (input.requiresBlindReview) {
    return [
      {
        key: 'BLIND_PDF',
        label: 'PDF anonimizado, sem identificação dos autores',
        required: true,
        refusal: 'A trilha exige revisão cega: anexe a versão sem identificação dos autores.',
      },
      {
        /**
         * A identificada NÃO impede a avaliação (o revisor cego julga a anonimizada),
         * mas é ela que vai para a publicação — por isso recomendação, e não bloqueio.
         */
        key: 'IDENTIFIED_PDF',
        label: 'PDF com identificação dos autores — recomendado: é ele que vai para a publicação',
        required: false,
        notice:
          'A versão com identificação dos autores ainda não foi anexada. Ela será necessária para a publicação.',
      },
    ];
  }

  /**
   * Fora da ciência, a proposta de programação não pede PDF: quem propõe um
   * minicurso descreve a proposta, não anexa um artigo (FASE 33, ADR-162). A lista
   * vazia não é esquecimento — é a afirmação de que não há exigência de arquivo.
   */
  const scientific = input.proposalKind == null || isScientific(input.proposalKind);

  return scientific
    ? [
        {
          key: 'ANY_PDF',
          label: 'PDF do trabalho',
          required: true,
          refusal: 'Anexe o arquivo do trabalho em PDF.',
        },
      ]
    : [];
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O AVISO DO FLUXO QUANDO O ENVIO EXIGE ARQUIVO (FASE 74 · fatia 4)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A DECISÃO QUE ESTE TEXTO ACOMPANHA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A proposta científica NÃO se completa na página pública: o upload acontece na
 *  área do autor, onde a esteira existe inteira (arquivo, bloqueios, envio) e onde o
 *  autor já está autenticado. Duplicar o upload na chamada custaria uma segunda
 *  superfície de storage e um passo que só funciona com JavaScript numa página que
 *  hoje funciona sem ele — e ainda deixaria o ENVIO de fora, porque enviar é o passo
 *  seguinte e ele mora na mesma área. O caminho é: os dados são gravados aqui, o
 *  rascunho fica salvo, e a pessoa continua de onde o trabalho se completa.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE O AVISO É DE DOMÍNIO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Quem sabe se há exigência obrigatória de arquivo é `submissionArtifactRequirements`
 *  — a MESMA função que a régua usa para recusar. Escrever a frase na página faria a
 *  tela prometer um passo que a régua talvez não cobre (ou esconder um que ela cobre)
 *  no dia em que a exigência mudar. `null` é resposta legítima: numa chamada de
 *  minicurso sem cegueira, nada é exigido e o envio acontece ali mesmo.
 */
export function proposalAttachmentStepNotice(input: {
  requiresBlindReview: boolean;
  proposalKind?: ProposalKind | null;
}): string | null {
  const hasRequiredArtifact = submissionArtifactRequirements(input).some(
    (requirement) => requirement.required,
  );

  if (!hasRequiredArtifact) return null;

  return (
    'Esta chamada exige um arquivo do trabalho. Preencha os dados abaixo: o rascunho ' +
    'fica salvo e você continua na sua área, onde anexa o arquivo e envia para avaliação.'
  );
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  O AVISO DE CHEGADA AO RASCUNHO (FASE 74 · ajuste da fatia 2)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ELE É UMA FRASE SÓ, E DO DOMÍNIO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A recusa `NOT_READY` não é um erro para ler e refazer: o rascunho já está
 *  gravado, e o envio só não terminou porque falta o arquivo. A action redireciona
 *  para a página desse rascunho com `?rascunho=1`, e é este aviso que EXPLICA a
 *  chegada — sem ele a pessoa cai numa tela de rascunho sem saber por quê, e o
 *  caminho de volta (a recusa com link) teria virado uma tela muda.
 *
 *  A frase mora aqui pelo mesmo motivo das exigências: a página não pode escrever
 *  a própria versão do que aconteceu. Um teste unitário compara o texto e prende a
 *  tela ao símbolo, então mudar a frase é mudar o que a pessoa lê nos dois lados.
 *
 *  Ela NÃO substitui os bloqueios: o aviso diz por que a pessoa chegou ali, e a
 *  régua abaixo continua dizendo o que ainda falta para enviar.
 */
export const SUBMISSION_DRAFT_ARRIVAL_NOTICE =
  'Seu rascunho foi salvo. Anexe o arquivo e envie para avaliação.';

/**
 * A submissão pode ser enviada?
 *
 * Separa BLOQUEIOS (impedem o envio) de AVISOS (o autor pode prosseguir, mas
 * merece saber). Misturar os dois faz o autor ignorar a lista inteira.
 */
export function evaluateSubmissionReadiness(
  input: SubmissionReadinessInput,
): SubmissionReadiness {
  const blockers: string[] = [];
  const warnings: string[] = [];

  const content = validateSubmissionContent({
    title: input.title,
    abstract: input.abstract,
    keywords: input.keywords,
    language: input.language,
  });

  if (!content.valid) {
    for (const error of content.errors) {
      blockers.push(error.message);
    }
  }

  if (!input.trackId) {
    /**
     * A TRILHA É DO TRABALHO CIENTÍFICO (FASE 33).
     *
     * Ela é o eixo de avaliação por pares — quem avalia um artigo precisa saber a
     * que chamada temática ele responde. Uma proposta de palestrante ou de
     * minicurso não tem eixo temático: exigir trilha dela obrigaria a inventar uma
     * trilha "geral" só para o formulário passar, e a avaliação da programação
     * passaria a ter uma trilha que não significa nada.
     */
    const scientific = input.proposalKind == null || isScientific(input.proposalKind);

    if (scientific) {
      blockers.push('Selecione a trilha temática da submissão.');
    }
  }

  if (input.authorCount === 0) {
    blockers.push('Informe ao menos um autor.');
  }

  // ── Artefato obrigatório ───────────────────────────────────────────────────
  const confirmed = input.files.filter((file) => file.checksum !== null);
  const hasBlind = confirmed.some((file) => file.kind === 'BLIND_PDF');
  const hasIdentified = confirmed.some((file) => file.kind === 'IDENTIFIED_PDF');

  /**
   * A LISTA DE EXIGÊNCIAS É A MESMA QUE A PÁGINA DA CHAMADA ANUNCIA (FASE 74).
   * Ver `submissionArtifactRequirements`: a frase e a recusa nascem juntas.
   */
  const artifactRequirements = submissionArtifactRequirements({
    requiresBlindReview: input.requiresBlindReview,
    proposalKind: input.proposalKind ?? null,
  });

  const hasArtifact = (key: SubmissionArtifactKey): boolean => {
    if (key === 'BLIND_PDF') return hasBlind;
    if (key === 'IDENTIFIED_PDF') return hasIdentified;
    return hasBlind || hasIdentified;
  };

  for (const requirement of artifactRequirements) {
    if (hasArtifact(requirement.key)) continue;

    if (requirement.required) {
      if (requirement.refusal) blockers.push(requirement.refusal);
    } else if (requirement.notice) {
      warnings.push(requirement.notice);
    }
  }

  /**
   * SEM ARQUIVO NENHUM na proposta de programação: AVISO, nunca bloqueio.
   *
   * Um minicurso proposto sem material de apoio é uma proposta completa — e se ele
   * anexou QUALQUER coisa (material, slides, programação), não há nem o que avisar:
   * a lista de exigências acima está vazia justamente porque o tipo não pede PDF, e
   * o aviso só faz sentido quando o conjunto está vazio de verdade. Transformar isso
   * em bloqueio faria a chamada de minicurso exigir um arquivo que ninguém pediu.
   */
  if (artifactRequirements.length === 0 && confirmed.length === 0) {
    warnings.push(
      'Nenhum arquivo anexado. Você pode enviar a proposta assim e combinar o material depois.',
    );
  }

  return {
    ready: blockers.length === 0,
    blockers,
    warnings,
  };
}

/**
 * O artefato pode ser substituído?
 *
 * Depois de enviada, a substituição cria uma versão nova — nunca sobrepõe, para
 * que o parecer continue apontando para o arquivo que foi efetivamente avaliado.
 */
export function fileReplacementCreatesVersion(status: SubmissionStatus): boolean {
  return status !== 'DRAFT';
}

/**
 * O autor pode enviar ou substituir este tipo de artefato no estado atual?
 *
 * Em rascunho ou correção solicitada, todos os tipos seguem abertos. Depois do
 * aceite final (`ACCEPTED`), apenas a versão final (`CAMERA_READY`) pode ser
 * enviada ou substituída — os arquivos avaliados permanecem congelados.
 */
export function canUploadSubmissionFile(input: {
  status: SubmissionStatus;
  kind: SubmissionFileKind;
}): boolean {
  if (isEditableByAuthor(input.status)) return true;
  return input.status === 'ACCEPTED' && input.kind === 'CAMERA_READY';
}
