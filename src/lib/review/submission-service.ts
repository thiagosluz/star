/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CAMADA DE APLICAÇÃO — Submissões de trabalhos
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O FLUXO DE UPLOAD, EM TRÊS ETAPAS
 *  ─────────────────────────────────────────────────────────────────────────────
 *      1. `requestUpload`   reserva a chave e devolve a URL pré-assinada
 *      2. (navegador envia o PDF direto ao storage)
 *      3. `confirmUpload`   confere o objeto e registra o artefato
 *
 *  A etapa 3 é o que transforma um upload em um ARTEFATO ACEITO: sem ela, um
 *  arquivo no bucket não passa de um blob sem proveniência. Só depois da
 *  confirmação a submissão pode ser enviada.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE A VERSÃO IMPORTA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Reenviar o arquivo depois do envio NÃO sobrescreve: cria uma versão nova e
 *  marca a anterior como não-corrente. O parecer aponta para a versão que o
 *  revisor efetivamente leu, então preservar o histórico é o que mantém a
 *  avaliação auditável.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { randomBytes } from 'node:crypto';

import { readTenant } from '@/lib/db/read-batch';
import { withTenant, type TxClient } from '@/lib/db/tenant-client';
import { paginationWindow } from '@/domain/platform/pagination-rules';
import { diffFields, recordAudit } from '@/lib/admin/audit';
import { ensureStorageRoom } from '@/lib/storage/storage-quota';
import { isScanningEnabled } from '@/lib/storage/scan-service';
import { canServeFile, initialScanStatus } from '@/domain/review/file-scan-rules';
import { canSubmitToCall, resolveRequiresBlindReview, type ProposalKind } from '@/domain/proposals/call-rules';
import { canStartAnotherDraftWithFile } from '@/domain/proposals/proposal-draft-rules';
import { NOT_SENT_SUBMISSION_STATUSES } from '@/domain/proposals/proposal-receipt-rules';
import { legacySubmissionPermission } from '@/domain/events/call-optional-rules';
import { formatBytes } from '@/domain/events/image-rules';
import {
  BUCKETS,
  buildObjectKey,
  createDownloadUrl,
  createUploadUrl,
  deleteObject,
  inspectObject,
} from '@/lib/storage/s3-client';
import {
  MAX_FILE_SIZE_BYTES,
  canChangeSubmissionTrack,
  canDeleteSubmission,
  canRemoveSubmissionFile,
  canUploadSubmissionFile,
  canWithdrawSubmission,
  evaluateSubmissionReadiness,
  fileReplacementCreatesVersion,
  isEditableByAuthor,
  isOwnedSubmissionObjectKey,
  isPdfMime,
  normalizeKeywords,
  requiresNewVersionForResubmission,
  validateSubmissionContent,
  validateSubmissionFile,
  verifyStoredObject,
  type SubmissionFileKind,
  type SubmissionStatus,
} from '@/domain/review/submission-rules';
import {
  DEFAULT_RUBRIC,
  canAccessSubmissionFile,
  resolveEffectiveRubric,
  reviewerFacingFileName,
  type RubricCriterion,
  type ViewerRole,
} from '@/domain/review/review-rules';
import { logger } from '@/lib/observability/logger';
import { PROCEEDINGS_PUBLICATION_TERM_VERSION } from '@/domain/proceedings/proceedings-rules';
import { concordarPt } from '@/domain/shared/text-rules';

// ───────────────────────────────────────────────────────────────────────────────
//  Erros
// ───────────────────────────────────────────────────────────────────────────────
export type SubmissionErrorCode =
  | 'NOT_FOUND'
  | 'NOT_EDITABLE'
  | 'INVALID_TRANSITION'
  | 'INVALID_CONTENT'
  | 'FILE_INVALID'
  | 'INVALID_INPUT'
  | 'INTEGRITY_FAILED'
  | 'UPLOAD_MISSING'
  | 'TRACK_NOT_FOUND'
  | 'TRACK_LIMIT_REACHED'
  /**
   * A troca de trilha foi recusada por DEPENDÊNCIA (FASE 51 · dívida E32): já existe
   * parecer, já existe atribuição, ou a submissão já saiu do rascunho. Códigos
   * próprios porque a tela mostra caminhos diferentes para cada caso — e porque
   * "NOT_EDITABLE" faria a pessoa procurar um problema de permissão que não existe.
   */
  | 'HAS_REVIEWS'
  | 'HAS_ASSIGNMENTS'
  | 'NOT_DRAFT'
  | 'INVALID_TRACK'
  /**
   * O evento recebe trabalhos por uma CHAMADA, e este é o caminho por trilha — o
   * alternativo, que não passa pela janela, pelo limite por autor nem pela rubrica
   * dela. Era declarado e NUNCA devolvido até a FASE 68: a barreira que existia
   * olhava a janela do evento, coluna que ninguém escrevia. Quem decide agora é
   * `legacySubmissionPermission` (domínio).
   */
  | 'CFP_CLOSED'
  | 'NOT_READY'
  /**
   * FASE 33 — a proposta veio de uma chamada, e a chamada tem as próprias recusas:
   * não existe, não foi publicada, ainda não abriu, já encerrou, ou a pessoa já
   * usou o limite de propostas dela NESTA chamada. E `TRACK_REQUIRED` cobre o
   * caminho que ficou sem trilha e sem chamada (não há eixo de avaliação nenhum).
   */
  | 'CALL_NOT_FOUND'
  | 'CALL_NOT_PUBLISHED'
  | 'CALL_NOT_OPEN'
  | 'CALL_CLOSED'
  | 'AUTHOR_LIMIT_REACHED'
  | 'TRACK_REQUIRED'
  /**
   * FASE 74 · fatia 4 — o teto de RASCUNHOS COM ARQUIVO por autor por chamada.
   *
   * Código próprio porque ele não é o limite de propostas (`AUTHOR_LIMIT_REACHED`):
   * este não impede a pessoa de enviar, impede de ACUMULAR trabalho começado. A
   * correção que a mensagem pede também é outra — enviar ou excluir um rascunho, e
   * não esperar a chamada reabrir.
   */
  | 'DRAFT_FILE_LIMIT_REACHED'
  /** A instituição esgotou a quota de armazenamento do plano (FASE 21). */
  | 'QUOTA_EXCEEDED'
  /**
   * FASE 36 — o portão da inspeção de arquivos: `FILE_SCANNING` enquanto a
   * varredura não terminou e `FILE_BLOCKED` quando ela encontrou uma ameaça. Os dois
   * códigos são separados porque a orientação ao usuário é diferente: um é "aguarde",
   * o outro é "fale com a organização".
   */
  | 'FILE_SCANNING'
  | 'FILE_BLOCKED'
  | 'FORBIDDEN'
  /**
   * O alvo do upload existe, mas NÃO é do autor da sessão (FASE 74 · fatia 1).
   *
   * Código próprio em vez de `FORBIDDEN` porque a recusa é sobre o RECURSO, não
   * sobre o papel: quem tem `submission:update:own` pode anexar — só não pode
   * anexar na submissão de outra pessoa. `FORBIDDEN` faria a pessoa procurar um
   * problema de permissão que ela não tem.
   */
  | 'NOT_OWNER'
  | 'INTERNAL';

export class SubmissionError extends Error {
  constructor(
    readonly code: SubmissionErrorCode,
    message: string,
    readonly details?: readonly string[],
  ) {
    super(message);
    this.name = 'SubmissionError';
  }
}

export type Result<T> =
  | ({ ok: true } & T)
  | { ok: false; code: SubmissionErrorCode; message: string; details?: readonly string[] };

// ───────────────────────────────────────────────────────────────────────────────
//  Protocolo
// ───────────────────────────────────────────────────────────────────────────────
/**
 * Gera o protocolo público da submissão.
 *
 * Formato: `AAAAT-XXXX` (ano + 4 caracteres). Legível o suficiente para o autor
 * citar por telefone, e o ano facilita o suporte localizar a edição.
 *
 * O alfabeto EXCLUI caracteres ambíguos (`I`, `O`, `0`, `1`) — um protocolo é
 * frequentemente lido em voz alta ou copiado à mão, e confundir `0` com `O`
 * gera chamados de suporte evitáveis.
 */
const PROTOCOL_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';


/** Protocolo a partir de bytes aleatórios criptograficamente seguros. */
export function secureProtocol(year: number): string {
  const bytes = randomBytes(4);
  let suffix = '';
  for (let index = 0; index < 4; index += 1) {
    suffix += PROTOCOL_ALPHABET[bytes[index]! % PROTOCOL_ALPHABET.length];
  }
  return `${year}-${suffix}`;
}

// ───────────────────────────────────────────────────────────────────────────────
//  Criação
// ───────────────────────────────────────────────────────────────────────────────
export interface CreateSubmissionInput {
  tenantId: string;
  eventId: string;
  /**
   * Trilha de avaliação. OBRIGATÓRIA no trabalho científico e ausente na proposta
   * que não tem eixo temático (palestrante, minicurso, oficina, mesa) — FASE 33.
   */
  trackId?: string | null;
  userId: string;
  title: string;
  abstract: string;
  keywords: readonly string[];
  language?: string;
  /**
   * FASE 33 — chamada de origem. Quando presente, a JANELA e o LIMITE que valem são
   * os da chamada, e não os do evento: é a chamada que promete "até 2 propostas por
   * pessoa, até 30/09".
   */
  callId?: string | null;
  /** Campos específicos do tipo, já validados por `validateProposalData`. */
  proposalData?: Record<string, string | number>;
}

export interface CreateSubmissionResult {
  id: string;
  protocol: string;
  status: SubmissionStatus;
}

/**
 * Cria uma submissão em RASCUNHO.
 *
 * O rascunho é o estado natural de entrada: o autor precisa poder salvar e
 * voltar antes de enviar. A validação de ARQUIVO e de AUTORES fica para o envio,
 * porque são coisas que se resolvem depois.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  O CONTEÚDO, PORÉM, É VALIDADO JÁ AQUI (revisão da FASE 4)
 * ─────────────────────────────────────────────────────────────────────────────
 *  Título, resumo, palavras-chave e idioma eram checados SÓ no envio. O resultado
 *  era um rascunho que nascia inválido: o autor salvava com uma palavra-chave, e
 *  descobria no fim — com um "a submissão está incompleta" que não dizia onde
 *  corrigir (e não havia onde: não existia edição do rascunho).
 *
 *  A regra é a MESMA função do envio (`validateSubmissionContent`): o que é
 *  obrigatório para enviar passa a ser obrigatório para salvar.
 */
export async function createSubmission(
  input: CreateSubmissionInput,
): Promise<Result<CreateSubmissionResult>> {
  try {
    const content = validateSubmissionContent({
      title: input.title,
      abstract: input.abstract,
      keywords: input.keywords,
      language: input.language ?? 'pt-BR',
    });

    if (!content.valid) {
      throw new SubmissionError(
        'INVALID_CONTENT',
        'Revise os dados da submissão.',
        content.errors.map((error) => error.message),
      );
    }

    return await withTenant(input.tenantId, async (tx) => {
      /**
       * ── O CAMINHO ANTIGO X A CHAMADA DA F33 (FASE 68) ───────────────────────
       * Roda ANTES de carregar a chamada, porque só vale quando NÃO há chamada: quem
       * vem com `callId` já passa pelo portão próprio dela (`canSubmitToCall`).
       *
       * A janela do evento (`cfpOpensAt`/`cfpClosesAt`) foi REMOVIDA nesta fase — era
       * ela que este comentário citava —, então o portão passa a ser o fato que
       * sobreviveu: o evento tem chamada publicada? Se tem, este atalho não é o
       * caminho, e `CFP_CLOSED` finalmente é devolvido de verdade.
       */
      if (!input.callId) {
        const publishedCalls = await tx.callForProposals.count({
          where: {
            tenantId: input.tenantId,
            eventId: input.eventId,
            isPublished: true,
            deletedAt: null,
          },
        });

        const legado = legacySubmissionPermission({ eventHasPublishedCall: publishedCalls > 0 });

        if (!legado.ok) {
          throw new SubmissionError(legado.code, legado.message);
        }
      }

      /**
       * ── A CHAMADA DE ORIGEM (FASE 33) ───────────────────────────────────────
       * Carregada ANTES da trilha porque ela pode TRAZER a trilha (`call.trackId`) —
       * a chamada de artigo aponta o eixo temático, e quem propõe não escolhe trilha
       * de novo no formulário público.
       */
      const call = input.callId
        ? await tx.callForProposals.findFirst({
            where: { id: input.callId, tenantId: input.tenantId, eventId: input.eventId, deletedAt: null },
            select: {
              id: true,
              kind: true,
              title: true,
              isPublished: true,
              opensAt: true,
              closesAt: true,
              maxSubmissionsPerAuthor: true,
              trackId: true,
            },
          })
        : null;

      if (input.callId && !call) {
        throw new SubmissionError('CALL_NOT_FOUND', 'Chamada não encontrada neste evento.');
      }

      if (call) {
        /**
         * O LIMITE É O DA CHAMADA, e conta as propostas RECEBIDAS desta pessoa
         * NESTA chamada. Contar no evento faria o limite de uma chamada consumir a
         * cota da outra — e a mensagem que o proponente lê fala da chamada que ele
         * abriu.
         *
         * ── RASCUNHO NÃO CONSOME COTA (FASE 74 · fatia 3) ──────────────────────
         * O envio pela chamada cria o rascunho antes de validar a prontidão. Contá-lo
         * aqui fazia a pessoa se trancar fora TENTANDO: o rascunho deixado por uma
         * recusa já ocupava a vaga, e a criação seguinte — que acontece quando o
         * rascunho tem arquivo e não é reusado pela fatia 2 — respondia
         * `AUTHOR_LIMIT_REACHED` (preso em `f74-rascunho-honesto.test.ts`).
         *
         * A régua é a MESMA do painel (`proposal-receipt-rules`): o que não foi
         * ENVIADO também não é proposta para efeito de limite. Retirada, cancelada e
         * recusada continuam consumindo a cota — foram enviadas, e a cota é do envio,
         * não do desfecho (sair do páreo não devolve a vaga). E isso não vira colchão
         * infinito: o formulário público REUSA o rascunho vazio (`findReusableDraft`),
         * então repetir a mesma tentativa não cria outro; o rascunho COM arquivo é
         * trabalho em andamento — não entra na fila — e tem TETO PRÓPRIO logo abaixo
         * (`proposal-draft-rules`), porque a quota de armazenamento da F21 é
         * compartilhada e uma pessoa poderia consumi-la sozinha com rascunhos
         * abandonados. Quem já enviou o que a chamada permite continua recusado: a
         * contagem das recebidas é o que barra o SEGUNDO envio real.
         */
        const authorSubmissions = await tx.submission.count({
          where: {
            tenantId: input.tenantId,
            callId: call.id,
            submittedById: input.userId,
            deletedAt: null,
            status: { notIn: [...NOT_SENT_SUBMISSION_STATUSES] },
          },
        });

        const permission = canSubmitToCall({
          call: {
            isPublished: call.isPublished,
            opensAt: call.opensAt,
            closesAt: call.closesAt,
            now: new Date(),
            maxSubmissionsPerAuthor: call.maxSubmissionsPerAuthor,
            title: call.title,
          },
          authorSubmissions,
        });

        if (!permission.ok) {
          throw new SubmissionError(permission.code, permission.message);
        }

        /**
         * ── O TETO DE RASCUNHOS COM ARQUIVO (FASE 74 · fatia 4) ────────────────
         *
         *  Conta os rascunhos DESTA pessoa NESTA chamada que já têm arquivo. É a
         *  única coisa que o teto conta: rascunho vazio é reciclado pela tentativa
         *  seguinte (fatia 2) e não pode consumir a cota de quem está apenas
         *  tentando enviar.
         *
         *  A verificação roda DEPOIS do limite de propostas de propósito: quando a
         *  pessoa já usou as propostas que a chamada permite, essa é a verdade que
         *  ela precisa ler — o teto de rascunhos é uma proteção de armazenamento, não
         *  a razão principal da recusa.
         */
        const draftsWithFile = await tx.submission.count({
          where: {
            tenantId: input.tenantId,
            callId: call.id,
            submittedById: input.userId,
            status: 'DRAFT',
            deletedAt: null,
            files: { some: { deletedAt: null } },
          },
        });

        const ceiling = canStartAnotherDraftWithFile({ draftsWithFile });

        if (!ceiling.allowed) {
          throw new SubmissionError(ceiling.code, ceiling.message, ceiling.details);
        }
      }

      const effectiveTrackId = input.trackId ?? call?.trackId ?? null;

      if (!effectiveTrackId && !call) {
        throw new SubmissionError(
          'TRACK_REQUIRED',
          'Selecione a trilha temática da submissão.',
        );
      }

      const track = effectiveTrackId
        ? await tx.track.findFirst({
            where: { id: effectiveTrackId, eventId: input.eventId, deletedAt: null },
            select: {
              id: true,
              maxSubmissionsPerAuthor: true,
              reviewRubric: true,
              requiresBlindReview: true,
            },
          })
        : null;

      if (effectiveTrackId && !track) {
        throw new SubmissionError('TRACK_NOT_FOUND', 'Trilha não encontrada.');
      }

      // ── Limite de submissões por autor (na trilha) ─────────────────────────
      const maxPerAuthor = track?.maxSubmissionsPerAuthor ?? 0;
      if (track && maxPerAuthor > 0) {
        const existing = await tx.submission.count({
          where: {
            trackId: track.id,
            submittedById: input.userId,
            deletedAt: null,
            status: { notIn: ['WITHDRAWN', 'CANCELED', 'REJECTED'] },
          },
        });

        if (existing >= maxPerAuthor) {
          throw new SubmissionError(
            'TRACK_LIMIT_REACHED',
            concordarPt(`Limite de ${maxPerAuthor} submissão(ões) por autor nesta trilha já foi atingido.`),
          );
        }
      }

      const id = crypto.randomUUID();
      const protocol = await allocateProtocol(tx, input.tenantId, id);

      const created = await tx.submission.create({
        data: {
          id,
          tenantId: input.tenantId,
          eventId: input.eventId,
          trackId: track?.id ?? null,
          callId: call?.id ?? null,
          proposalData: (input.proposalData ?? {}) as object,
          protocol,
          title: input.title.trim(),
          abstract: input.abstract.trim(),
          // A lista gravada é a NORMALIZADA (sem duplicatas): é ela que a validação
          // contou e que a afinidade dos revisores vai usar.
          keywords: normalizeKeywords(input.keywords),
          language: input.language ?? 'pt-BR',
          status: 'DRAFT',
          submittedById: input.userId,
          version: 1,
        },
        select: { id: true, protocol: true, status: true },
      });

      /**
       * ─── O AUTOR CORRESPONDENTE É SEMPRE O PRIMEIRO AUTOR ─────────────────
       * Quem submete É autor do trabalho. Sem este registro, a validação de
       * prontidão bloquearia o envio com "informe ao menos um autor" — e o autor
       * teria de se adicionar manualmente à própria submissão, o que é absurdo.
       *
       * A lista de autoria é editável depois (coautores, ordem de crédito), mas
       * o ponto de partida precisa ser coerente com quem está submetendo.
       */
      await tx.submissionAuthor.create({
        data: {
          id: crypto.randomUUID(),
          tenantId: input.tenantId,
          submissionId: created.id,
          // `userId` é nulo quando o autor não tem conta na plataforma; aqui
          // temos o id de quem está autenticado, então vinculamos.
          userId: input.userId,
          authorOrder: 1,
          isCorresponding: true,
        },
      });

      return {
        ok: true as const,
        id: created.id,
        protocol: created.protocol,
        status: created.status as SubmissionStatus,
      };
    });
  } catch (error) {
    return toFailure('createSubmission', error);
  }
}

/**
 * Aloca um protocolo único.
 *
 * Tenta até 10 vezes: a colisão é improvável (32^4 ≈ 1 milhão de combinações por
 * ano), mas o índice único `(tenantId, protocol)` é a garantia definitiva — e é
 * melhor tentar de novo do que devolver erro ao autor por azar.
 */
async function allocateProtocol(
  tx: TxClient,
  tenantId: string,
  submissionId: string,
): Promise<string> {
  const year = new Date().getFullYear();

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = secureProtocol(year);
    const existing = await tx.submission.findFirst({
      where: { tenantId, protocol: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
  }

  // Último recurso: deriva do id (que é UUID) — colisão impossível na prática.
  return `${year}-${submissionId.replace(/-/g, '').slice(0, 4).toUpperCase()}`;
}

// ───────────────────────────────────────────────────────────────────────────────
//  Upload — etapa 1
// ───────────────────────────────────────────────────────────────────────────────
export interface RequestUploadInput {
  tenantId: string;
  submissionId: string;
  userId: string;
  kind: SubmissionFileKind;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Checksum SHA-256 calculado pelo cliente (hex). */
  checksum: string;
  /** Bytes iniciais do arquivo, quando o cliente consegue enviá-los. */
  magicBytes?: readonly number[] | null;
}

export interface RequestUploadResult {
  uploadUrl: string;
  objectKey: string;
  bucket: string;
  requiredHeaders: Record<string, string>;
  expiresInSeconds: number;
  /** Versão reservada para este artefato. */
  version: number;
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  POSSE DO ALVO DO UPLOAD (FASE 74 · fatia 1)
 * ─────────────────────────────────────────────────────────────────────────────
 *  `submission:update:own` é uma permissão sobre o PRÓPRIO usuário — a guarda da
 *  action passa `ownerId` da sessão (`guard-action.ts`), não o dono do recurso.
 *  Sem comparar com `submission.submittedById`, quem tem a permissão no tenant
 *  anexa (ou troca) arquivo na submissão de outra pessoa apenas conhecendo o UUID:
 *  a permissão autoriza a PESSOA, não o ALVO. É o IDOR que a FASE 74 fecha.
 *
 *  A comparação vive no SERVIÇO porque a action é só uma das portas — o serviço é
 *  quem decide, e é ele que os testes de integração exercitam diretamente.
 *
 *  O serviço não distingue "não existe" de "é de outro tenant": os dois continuam
 *  `NOT_FOUND`, porque a RLS esconde a linha alheia antes de qualquer comparação.
 *  Só o caso "existe, é deste tenant e não é seu" chega ao `NOT_OWNER`.
 */
function ensureSubmissionOwnedBy(
  submission: { submittedById: string },
  userId: string,
): void {
  if (submission.submittedById !== userId) {
    throw new SubmissionError('NOT_OWNER', 'Esta submissão não é sua.');
  }
}

/**
 * Etapa 1 — reserva a chave do objeto e devolve a URL pré-assinada.
 *
 * A validação de formato e tamanho acontece AQUI, antes de o arquivo sair da
 * máquina do autor: gastar banda para depois recusar é ruim para quem tem
 * conexão lenta e é uma forma gratuita de abuso do storage.
 */
export async function requestUpload(
  input: RequestUploadInput,
): Promise<Result<RequestUploadResult>> {
  try {
    // ── Validação de formato ANTES de qualquer chamada ao storage ────────────
    const fileCheck = validateSubmissionFile({
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      magicBytes: input.magicBytes ?? null,
    });

    if (!fileCheck.valid) {
      throw new SubmissionError(
        'FILE_INVALID',
        fileCheck.errors[0]?.message ?? 'Arquivo inválido.',
        fileCheck.errors.map((error) => error.message),
      );
    }

    return await withTenant(input.tenantId, async (tx) => {
      const submission = await tx.submission.findFirst({
        where: { id: input.submissionId, deletedAt: null },
        select: { id: true, eventId: true, status: true, version: true, submittedById: true },
      });

      if (!submission) {
        throw new SubmissionError('NOT_FOUND', 'Submissão não encontrada.');
      }

      /**
       * A POSSE VEM ANTES DE ASSINAR A URL (FASE 74 · fatia 1): a pré-assinada é o
       * começo do upload, e concedê-la a quem não é o autor já é abrir o furo —
       * mesmo que a confirmação fosse recusar depois.
       */
      ensureSubmissionOwnedBy(submission, input.userId);

      if (
        !canUploadSubmissionFile({
          status: submission.status as SubmissionStatus,
          kind: input.kind,
        })
      ) {
        throw new SubmissionError(
          'NOT_EDITABLE',
          submission.status === 'ACCEPTED'
            ? 'Após o aceite, apenas a versão final (camera-ready) pode ser enviada.'
            : 'Esta submissão não aceita novos arquivos no status atual.',
        );
      }

      // ── Versão do artefato ─────────────────────────────────────────────────
      // Em rascunho, substitui a versão existente. Depois do envio, incrementa.
      const previous = await tx.submissionFile.findFirst({
        where: { submissionId: submission.id, kind: input.kind },
        orderBy: { version: 'desc' },
        select: { version: true, sizeBytes: true },
      });

      const createsVersion = fileReplacementCreatesVersion(
        submission.status as SubmissionStatus,
      );

      /**
       * ─────────────────────────────────────────────────────────────────────────
       *  A QUOTA DE ARMAZENAMENTO É CONFERIDA ANTES DE ASSINAR A URL (FASE 21)
       * ─────────────────────────────────────────────────────────────────────────
       *  Recusar depois do upload deixaria o PDF no bucket, pago e sem registro.
       *  Em RASCUNHO o envio substitui o MESMO objeto (`version` não incrementa), então
       *  os bytes do arquivo anterior saem da conta: sem esse desconto, trocar um PDF
       *  de 5 MB por outro de 5 MB seria recusado numa instituição no limite.
       */
      const replacingBytes =
        previous && !createsVersion ? Number(previous.sizeBytes ?? 0) : 0;

      const room = await ensureStorageRoom({
        tenantId: input.tenantId,
        incomingBytes: input.sizeBytes,
        replacingBytes,
      });

      if (!room.ok) {
        throw new SubmissionError('QUOTA_EXCEEDED', room.message, [
          `A instituição ocupa ${formatBytes(room.usage.totalBytes)} de ${formatBytes(room.usage.maxBytes ?? 0)}.`,
        ]);
      }

      const version = previous ? (createsVersion ? previous.version + 1 : previous.version) : 1;

      const bucket = BUCKETS.submissions();
      const objectKey = buildObjectKey({
        tenantId: input.tenantId,
        eventId: submission.eventId,
        submissionId: submission.id,
        kind: input.kind,
        version,
        fileName: input.fileName,
      });

      const ticket = await createUploadUrl({
        bucket,
        objectKey,
        contentType: input.mimeType,
        contentLength: input.sizeBytes,
        /**
         * O hash que o NAVEGADOR calculou entra assinado no PUT (dívida E26): é o que
         * faz o storage devolver um checksum na confirmação, em vez de obrigar a
         * conferência a se contentar com o tamanho.
         */
        checksumSha256: input.checksum,
      });

      return {
        ok: true as const,
        uploadUrl: ticket.uploadUrl,
        objectKey: ticket.objectKey,
        bucket: ticket.bucket,
        requiredHeaders: ticket.requiredHeaders,
        expiresInSeconds: ticket.expiresInSeconds,
        version,
      };
    });
  } catch (error) {
    return toFailure('requestUpload', error);
  }
}

// ───────────────────────────────────────────────────────────────────────────────
//  Upload — etapa 3
// ───────────────────────────────────────────────────────────────────────────────
export interface ConfirmUploadInput {
  tenantId: string;
  submissionId: string;
  userId: string;
  kind: SubmissionFileKind;
  objectKey: string;
  bucket: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
  version: number;
}

export interface ConfirmUploadResult {
  fileId: string;
  version: number;
  sizeBytes: number;
  checksum: string;
}

/**
 * Etapa 3 — confere o objeto e registra o artefato.
 *
 * A ordem é deliberada: primeiro confere a POSSE do alvo, depois INSPECIONA o
 * storage, valida, e só então grava. A posse vem antes de tudo porque a falha de
 * integridade APAGA o objeto — e um terceiro não pode chegar a esse caminho.
 * Registrar antes de conferir deixaria uma linha apontando para um objeto que
 * talvez não exista — o pior tipo de inconsistência, porque só aparece no momento
 * em que alguém tenta abrir o arquivo.
 *
 * Quando a integridade falha, o objeto É REMOVIDO do bucket: manter um blob
 * órfão que sabemos ser inválido só acumula lixo e superfície de confusão.
 */
export async function confirmUpload(
  input: ConfirmUploadInput,
): Promise<Result<ConfirmUploadResult>> {
  try {
    /**
     * ─── A POSSE É CONFERIDA ANTES DE OLHAR O OBJETO (FASE 74 · fatia 1) ───
     * `inspectObject` é só leitura, mas o caminho de falha de integridade APAGA o
     * objeto do bucket. Se a posse fosse conferida depois, um terceiro com a chave
     * de um objeto alheio poderia apagá-lo passando um checksum errado — a
     * submissão do dono ficaria intacta no banco e quebrada no storage.
     *
     * Por isso a leitura de posse vem primeiro: quando o alvo não é de quem
     * chamou, NADA é tocado — nem o banco, nem o objeto.
     */
    const ownership = await withTenant(input.tenantId, (tx) =>
      tx.submission.findFirst({
        where: { id: input.submissionId, deletedAt: null },
        select: { submittedById: true, eventId: true },
      }),
    );

    if (!ownership) {
      throw new SubmissionError('NOT_FOUND', 'Submissão não encontrada.');
    }

    ensureSubmissionOwnedBy(ownership, input.userId);

    // ─── Trava de alvo S3 ANTES de tocar no storage (Fatia 1 · C1) ──────────
    // Nunca inspecionar nem apagar chaves fora do bucket/prefixo desta submissão.
    if (input.bucket !== BUCKETS.submissions()) {
      throw new SubmissionError('INVALID_INPUT', 'Destino de armazenamento inválido para submissão.');
    }

    if (
      !isOwnedSubmissionObjectKey({
        tenantId: input.tenantId,
        eventId: ownership.eventId,
        submissionId: input.submissionId,
        objectKey: input.objectKey,
      })
    ) {
      throw new SubmissionError('INVALID_INPUT', 'A chave do arquivo não pertence a esta submissão.');
    }

    if (!isPdfMime(input.mimeType)) {
      throw new SubmissionError('FILE_INVALID', 'Tipo de arquivo inválido. Envie o trabalho em PDF.');
    }

    const stored = await inspectObject(input.bucket, input.objectKey);

    if (!stored.exists) {
      throw new SubmissionError(
        'UPLOAD_MISSING',
        'O arquivo não foi encontrado no armazenamento. O envio pode ter falhado.',
      );
    }

    const integrity = verifyStoredObject({
      declaredSize: input.sizeBytes,
      storedSize: stored.sizeBytes,
      declaredChecksum: input.checksum,
      storedChecksum: stored.checksum,
      requireChecksum: true,
    });

    if (!integrity.ok) {
      // Descarta o objeto inválido antes de falhar.
      await deleteObject(input.bucket, input.objectKey).catch(() => {
        // Se a remoção falhar, o erro de integridade continua sendo a resposta —
        // a limpeza é melhor-esforço.
      });

      throw new SubmissionError('INTEGRITY_FAILED', integrity.message);
    }

    return await withTenant(input.tenantId, async (tx) => {
      const submission = await tx.submission.findFirst({
        where: { id: input.submissionId, deletedAt: null },
        select: { id: true, status: true, submittedById: true },
      });

      if (!submission) {
        throw new SubmissionError('NOT_FOUND', 'Submissão não encontrada.');
      }

      /**
       * Reconfere DENTRO da transação que grava: a leitura acima garante que nada
       * toca o storage antes da posse, e esta garante que a escrita também não
       * depende de uma leitura antiga (defesa em profundidade — `submittedById`
       * não muda, mas a escrita é o que realmente importa).
       */
      ensureSubmissionOwnedBy(submission, input.userId);

      if (
        !canUploadSubmissionFile({
          status: submission.status as SubmissionStatus,
          kind: input.kind,
        })
      ) {
        throw new SubmissionError(
          'NOT_EDITABLE',
          submission.status === 'ACCEPTED'
            ? 'Após o aceite, apenas a versão final (camera-ready) pode ser enviada.'
            : 'Esta submissão não aceita novos arquivos no status atual.',
        );
      }

      /**
       * ─── IDEMPOTÊNCIA DA CONFIRMAÇÃO ──────────────────────────────────────
       * Se este MESMO objeto já foi confirmado, devolvemos o registro existente.
       *
       * Acontece de verdade: uma resposta de rede perdida faz o navegador repetir
       * a confirmação. Sem esta checagem, a segunda tentativa colidiria com o
       * índice único `(submissionId, kind, version)` e o autor veria um erro
       * para uma operação que, na prática, já havia dado certo.
       *
       * A comparação é pela CHAVE do objeto: reconfirmar o mesmo upload é
       * idempotente, mas confirmar um objeto DIFERENTE gera versão nova.
       */
      const existing = await tx.submissionFile.findFirst({
        where: { submissionId: submission.id, storageKey: input.objectKey },
        select: {
          id: true,
          version: true,
          sizeBytes: true,
          checksum: true,
        },
      });

      if (existing) {
        return {
          ok: true as const,
          fileId: existing.id,
          version: existing.version,
          sizeBytes: Number(existing.sizeBytes),
          checksum: existing.checksum,
        };
      }

      // ── Marca as versões anteriores como não-correntes ─────────────────────
      // `isCurrent` existe para que "o arquivo atual" seja uma consulta direta,
      // sem depender de ordenação por versão em cada leitura.
      await tx.submissionFile.updateMany({
        where: { submissionId: submission.id, kind: input.kind, isCurrent: true },
        data: { isCurrent: false },
      });

      // Em RASCUNHO (`createsVersion = false`), substituir o PDF reutiliza `version = 1`
      // — limpar a linha prévia do mesmo `(submissionId, kind, version)` evita colidir
      // na unique constraint `submission_files_submissionId_kind_version_key` (FASE 138).
      if (submission.status === 'DRAFT') {
        await tx.submissionFile.deleteMany({
          where: {
            submissionId: submission.id,
            kind: input.kind,
            version: input.version,
          },
        });
      }

      const file = await tx.submissionFile.create({
        data: {
          id: crypto.randomUUID(),
          tenantId: input.tenantId,
          submissionId: submission.id,
          kind: input.kind,
          storageKey: input.objectKey,
          bucket: input.bucket,
          fileName: input.fileName,
          mimeType: input.mimeType,
          sizeBytes: BigInt(stored.sizeBytes),
          checksum: input.checksum.toLowerCase(),
          version: input.version,
          isCurrent: true,
          /**
           * ── O ARQUIVO NASCE PENDENTE QUANDO HÁ INSPEÇÃO (FASE 36) ────────────
           *  Com o driver ligado, `PENDING` — e o portão do download não deixa o
           *  comitê vê-lo antes do veredito. Desligado, `SKIPPED`, que é o valor
           *  honesto: "não inspecionado", e não "limpo". O comentário original
           *  desta linha dizia exatamente isso e ficou como está: a fase cumpriu a
           *  promessa que ele registrava (dívida A3).
           */
          scanStatus: initialScanStatus(isScanningEnabled()),
          uploadedById: input.userId,
        },
        select: { id: true, version: true, sizeBytes: true, checksum: true },
      });

      return {
        ok: true as const,
        fileId: file.id,
        version: file.version,
        sizeBytes: Number(file.sizeBytes),
        checksum: file.checksum,
      };
    });
  } catch (error) {
    return toFailure('confirmUpload', error);
  }
}

export interface RemoveSubmissionFileInput {
  tenantId: string;
  submissionId: string;
  userId: string;
  kind: SubmissionFileKind;
}

/**
 * Remove o arquivo corrente de um tipo específico em uma submissão em RASCUNHO (FASE 138 · ADR-533).
 *
 * Permite ao autor descartar um PDF enviado por engano antes de submeter.
 * Fora de `DRAFT`, a remoção é recusada para preservar o registro avaliado.
 */
export async function removeSubmissionFile(
  input: RemoveSubmissionFileInput,
): Promise<Result<{ removedCount: number }>> {
  try {
    const removed = await withTenant(input.tenantId, async (tx) => {
      const submission = await tx.submission.findFirst({
        where: { id: input.submissionId, deletedAt: null },
        select: { id: true, status: true, submittedById: true, protocol: true },
      });

      if (!submission) {
        throw new SubmissionError('NOT_FOUND', 'Submissão não encontrada.');
      }

      ensureSubmissionOwnedBy(submission, input.userId);

      if (!canRemoveSubmissionFile(submission.status as SubmissionStatus)) {
        throw new SubmissionError(
          'NOT_EDITABLE',
          'Arquivos só podem ser removidos enquanto a submissão está em rascunho.',
        );
      }

      const currentFiles = await tx.submissionFile.findMany({
        where: {
          submissionId: submission.id,
          kind: input.kind,
          isCurrent: true,
          deletedAt: null,
        },
        select: { id: true, bucket: true, storageKey: true, fileName: true, version: true },
      });

      if (currentFiles.length === 0) {
        return { objects: [] as Array<{ bucket: string; storageKey: string }>, removedCount: 0 };
      }

      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.userId,
          action: 'DELETE',
          entityType: 'submission_file',
          entityId: currentFiles[0]!.id,
          changes: {
            protocolo: { from: submission.protocol, to: submission.protocol },
            tipo: { from: input.kind, to: null },
            arquivo: { from: currentFiles[0]!.fileName, to: null },
            versao: { from: currentFiles[0]!.version, to: null },
          },
        },
        tx,
      );

      // Em RASCUNHO não há parecer apontando para o arquivo: exclusão física após
      // gravar a trilha (mesmo princípio de `deleteSubmission`) libera a unique
      // constraint `(submissionId, kind, version)` para um novo envio imediato.
      await tx.submissionFile.deleteMany({
        where: { id: { in: currentFiles.map((f) => f.id) } },
      });

      return {
        objects: currentFiles.map((f) => ({ bucket: f.bucket, storageKey: f.storageKey })),
        removedCount: currentFiles.length,
      };
    });

    // Limpeza melhor-esforço no storage APÓS o commit (mesmo padrão de deleteSubmission).
    for (const obj of removed.objects) {
      await deleteObject(obj.bucket, obj.storageKey).catch(() => {});
    }

    return { ok: true, removedCount: removed.removedCount };
  } catch (error) {
    return toFailure('removeSubmissionFile', error);
  }
}

// ───────────────────────────────────────────────────────────────────────────────
//  Envio
// ───────────────────────────────────────────────────────────────────────────────
export interface SubmitInput {
  tenantId: string;
  submissionId: string;
  userId: string;
}

/**
 * Envia a submissão para avaliação.
 *
 * Aqui roda a validação COMPLETA (`evaluateSubmissionReadiness`): conteúdo
 * mínimo, trilha, autores e o artefato obrigatório conforme a cegueira EFETIVA —
 * CHAMADA → TRILHA → PADRÃO do tipo (`resolveRequiresBlindReview`, FASE 74 · fatia 5).
 * Lendo só a trilha (ou só a chamada), uma das duas decisões sumia em silêncio.
 *
 * O `blindSnapshot` é gravado no envio: é o retrato da autoria naquele instante,
 * e é dele que a revisão cega remove a identificação.
 */
export async function submitSubmission(
  input: SubmitInput,
): Promise<Result<{ status: SubmissionStatus; submittedAt: Date }>> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const submission = await tx.submission.findFirst({
        where: { id: input.submissionId, deletedAt: null },
        select: {
          id: true,
          status: true,
          title: true,
          abstract: true,
          keywords: true,
          language: true,
          eventId: true,
          callId: true,
          trackId: true,
          submittedById: true,
          files: {
            where: { isCurrent: true, deletedAt: null },
            select: { kind: true, checksum: true },
          },
          authors: {
            select: {
              authorOrder: true,
              userId: true,
              guestName: true,
              guestEmail: true,
              guestInstitution: true,
              guestOrcidId: true,
              institution: true,
              isCorresponding: true,
            },
          },
          track: {
            select: {
              id: true,
              requiresBlindReview: true,
              maxSubmissionsPerAuthor: true,
            },
          },
          /**
           * A CHAMADA decide a cegueira e diz o TIPO da proposta (FASE 33): sem ela
           * aqui, uma proposta de minicurso seria avaliada como artigo — bloqueada por
           * não ter PDF. Também revalidamos prazo e cota de autoria no envio inicial.
           */
          call: {
            select: {
              id: true,
              kind: true,
              title: true,
              isPublished: true,
              opensAt: true,
              closesAt: true,
              maxSubmissionsPerAuthor: true,
              requiresBlindReview: true,
            },
          },
        },
      });

      if (!submission) {
        throw new SubmissionError('NOT_FOUND', 'Submissão não encontrada.');
      }

      if (submission.submittedById !== input.userId) {
        throw new SubmissionError(
          'FORBIDDEN',
          'Apenas o autor correspondente pode enviar esta submissão.',
        );
      }

      const currentStatus = submission.status as SubmissionStatus;
      if (!isEditableByAuthor(currentStatus)) {
        throw new SubmissionError(
          'NOT_EDITABLE',
          'Esta submissão não está em um estado que permita envio.',
        );
      }

      // ── Revalidação de janela e cota no envio inicial (corrida de rascunhos) ─
      // Rascunho (`DRAFT`) pode ter sido aberto dentro do prazo ou em paralelo com
      // outros rascunhos; trancamos as submissões do autor neste evento em ordem
      // determinística e revalidamos prazo + cota antes da transição para SUBMITTED.
      // Reenvio após pedido de ajuste (`REVISION_REQUESTED`) NÃO é barrado por prazo
      // ou cota porque a proposta já foi recebida na janela original.
      if (currentStatus === 'DRAFT') {
        await tx.$executeRaw`
          SELECT id FROM "submissions"
          WHERE "tenantId" = ${input.tenantId}::uuid
            AND "submittedById" = ${input.userId}::uuid
            AND "eventId" = ${submission.eventId}::uuid
            AND "deletedAt" IS NULL
          ORDER BY id ASC
          FOR UPDATE
        `;

        if (submission.call) {
          const authorSubmissions = await tx.submission.count({
            where: {
              tenantId: input.tenantId,
              callId: submission.call.id,
              submittedById: input.userId,
              deletedAt: null,
              status: { notIn: [...NOT_SENT_SUBMISSION_STATUSES] },
            },
          });

          const permission = canSubmitToCall({
            call: {
              isPublished: submission.call.isPublished,
              opensAt: submission.call.opensAt,
              closesAt: submission.call.closesAt,
              now: new Date(),
              maxSubmissionsPerAuthor: submission.call.maxSubmissionsPerAuthor,
              title: submission.call.title,
            },
            authorSubmissions,
          });

          if (!permission.ok) {
            throw new SubmissionError(permission.code, permission.message);
          }
        }

        const maxTrackPerAuthor = submission.track?.maxSubmissionsPerAuthor ?? 0;
        if (submission.track && maxTrackPerAuthor > 0) {
          const sentInTrack = await tx.submission.count({
            where: {
              trackId: submission.track.id,
              submittedById: input.userId,
              deletedAt: null,
              status: { notIn: ['WITHDRAWN', 'CANCELED', 'REJECTED', 'DRAFT'] },
            },
          });

          if (sentInTrack >= maxTrackPerAuthor) {
            throw new SubmissionError(
              'TRACK_LIMIT_REACHED',
              concordarPt(
                `Limite de ${maxTrackPerAuthor} submissão(ões) por autor nesta trilha já foi atingido.`,
              ),
            );
          }
        }
      }

      // ── Validação completa ────────────────────────────────────────────────
      const readiness = evaluateSubmissionReadiness({
        title: submission.title,
        abstract: submission.abstract,
        keywords: submission.keywords,
        language: submission.language,
        trackId: submission.trackId,
        files: submission.files.map((file) => ({
          kind: file.kind as SubmissionFileKind,
          checksum: file.checksum,
        })),
        /**
         * A cegueira que o ENVIO vai cobrar (FASE 74 · fatia 5): a mesma função pura
         * que a tela da submissão, a atribuição de revisor e o anúncio da página da
         * chamada usam — CHAMADA → TRILHA → PADRÃO do tipo. Aqui a expressão inline
         * `call ?? track ?? true` escondia a trilha (a coluna da chamada não era
         * nula), então uma chamada aberta fazia a trilha cega desaparecer.
         */
        requiresBlindReview: resolveRequiresBlindReview({
          callRequiresBlindReview: submission.call?.requiresBlindReview ?? null,
          trackRequiresBlindReview: submission.track?.requiresBlindReview ?? null,
          kind: (submission.call?.kind as ProposalKind | undefined) ?? null,
        }).requiresBlindReview,
        authorCount: submission.authors.length,
        proposalKind: (submission.call?.kind as ProposalKind | undefined) ?? null,
      });

      if (!readiness.ready) {
        throw new SubmissionError(
          'NOT_READY',
          'A submissão está incompleta.',
          readiness.blockers,
        );
      }

      // ── Snapshot da autoria ───────────────────────────────────────────────
      // Guardado junto ao envio. É a fonte da versão cega: removemos estes
      // dados da resposta destinada ao revisor.
      const blindSnapshot = {
        capturedAt: new Date().toISOString(),
        authors: submission.authors
          .sort((a, b) => a.authorOrder - b.authorOrder)
          .map((author) => ({
            order: author.authorOrder,
            userId: author.userId,
            name: author.guestName,
            email: author.guestEmail,
            institution: author.institution ?? author.guestInstitution,
            orcidId: author.guestOrcidId,
            isCorresponding: author.isCorresponding,
          })),
      };

      const submittedAt = new Date();

      await tx.submission.update({
        where: { id: submission.id },
        data: {
          status: 'SUBMITTED',
          submittedAt,
          blindSnapshot,
        },
      });

      return { ok: true as const, status: 'SUBMITTED' as SubmissionStatus, submittedAt };
    });
  } catch (error) {
    return toFailure('submitSubmission', error);
  }
}

// ───────────────────────────────────────────────────────────────────────────────
//  Edição do rascunho
// ───────────────────────────────────────────────────────────────────────────────
export interface UpdateSubmissionDraftInput {
  tenantId: string;
  submissionId: string;
  userId: string;
  title: string;
  abstract: string;
  keywords: readonly string[];
  language: string;
  /**
   * Trilha ESCOLHIDA na edição (FASE 51 · dívida E32).
   *
   * `undefined` = a tela não mandou trilha (não mexe); `null` = "sem trilha" (só vale
   * onde a chamada não exige uma). A distinção importa: sem ela, uma tela antiga
   * apagaria a trilha da submissão em silêncio.
   */
  trackId?: string | null;
}

/**
 * Edita o CONTEÚDO do rascunho (título, resumo, palavras-chave e idioma).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ISTO FALTAVA, E POR QUE NÃO É UM "SALVAR QUALQUER COISA"
 * ─────────────────────────────────────────────────────────────────────────────
 *  O autor só conseguia escrever o conteúdo UMA vez, na criação: um resumo com
 *  erro de digitação, uma palavra-chave a menos ou um título provisório ficavam
 *  assim para sempre (a alternativa era excluir o rascunho e recomeçar). Editar é
 *  parte de escrever — e é o que a fase sempre prometeu ao chamar o estado de
 *  "rascunho".
 *
 *  A escrita respeita as três travas que já existiam:
 *    • POSSE — o `submittedById` do banco decide, não o formulário;
 *    • ESTADO — só enquanto o autor pode editar (`isEditableByAuthor`: rascunho ou
 *      revisão solicitada). Depois de aceito ou rejeitado, o texto é registro;
 *    • CONTEÚDO — as mesmas regras do envio (`validateSubmissionContent`), para o
 *      rascunho não guardar algo que o envio vai recusar.
 *
 *  A TRILHA entra desde a FASE 51 (dívida E32), com a guarda do domínio
 *  (`canChangeSubmissionTrack`): só o RASCUNHO sem parecer e sem atribuição pode ser
 *  reclassificado, porque é a partir daí que a trilha passa a decidir rubrica, versão
 *  cega e fila de revisores. Antes, quem errasse o seletor excluía o rascunho e
 *  recomeçava — e recomeçar do zero por causa de um campo é como se perde um trabalho.
 */
export async function updateSubmissionDraft(
  input: UpdateSubmissionDraftInput,
): Promise<Result<{ submissionId: string }>> {
  try {
    const content = validateSubmissionContent({
      title: input.title,
      abstract: input.abstract,
      keywords: input.keywords,
      language: input.language,
    });

    if (!content.valid) {
      throw new SubmissionError(
        'INVALID_CONTENT',
        'Revise os dados da submissão.',
        content.errors.map((error) => error.message),
      );
    }

    const keywords = normalizeKeywords(input.keywords);

    return await withTenant(input.tenantId, async (tx) => {
      const submission = await tx.submission.findFirst({
        where: { id: input.submissionId, deletedAt: null },
        select: {
          id: true,
          title: true,
          abstract: true,
          keywords: true,
          language: true,
          status: true,
          submittedById: true,
          eventId: true,
          trackId: true,
          /**
           * As duas DEPENDÊNCIAS da classificação: parecer e atribuição. É por elas
           * (e não só pelo estado) que a troca de trilha é permitida ou recusada.
           */
          _count: { select: { reviews: true, assignments: true } },
        },
      });

      if (!submission) {
        throw new SubmissionError('NOT_FOUND', 'Submissão não encontrada.');
      }

      if (submission.submittedById !== input.userId) {
        throw new SubmissionError(
          'FORBIDDEN',
          'Apenas o autor correspondente pode editar esta submissão.',
        );
      }

      if (!isEditableByAuthor(submission.status as SubmissionStatus)) {
        throw new SubmissionError(
          'NOT_EDITABLE',
          'Esta submissão não está em um estado que permita edição.',
        );
      }

      /**
       * ─────────────────────────────────────────────────────────────────────────
       *  A TROCA DE TRILHA É VERIFICADA NO SERVIDOR, E SÓ QUANDO HÁ TROCA
       * ─────────────────────────────────────────────────────────────────────────
       *  `undefined` significa "a tela não mandou trilha" e não pode apagar nada; um
       *  valor IGUAL ao atual não é troca e não deve ser recusado por causa de um
       *  parecer que já existe (a pessoa está corrigindo o resumo, não classificando).
       */
      let nextTrackId = submission.trackId;

      if (input.trackId !== undefined && (input.trackId ?? null) !== (submission.trackId ?? null)) {
        const verdict = canChangeSubmissionTrack({
          status: submission.status as SubmissionStatus,
          reviewCount: submission._count.reviews,
          assignmentCount: submission._count.assignments,
        });

        if (!verdict.allowed) {
          throw new SubmissionError(verdict.code ?? 'NOT_EDITABLE', verdict.message ?? 'Não é possível trocar a trilha.');
        }

        if (input.trackId) {
          const track = await tx.track.findFirst({
            where: { id: input.trackId, eventId: submission.eventId, deletedAt: null },
            select: { id: true },
          });

          if (!track) {
            throw new SubmissionError('INVALID_TRACK', 'Trilha inválida para este evento.');
          }
        }

        nextTrackId = input.trackId;
      }

      const data = {
        title: input.title.trim(),
        abstract: input.abstract.trim(),
        keywords,
        language: input.language,
        trackId: nextTrackId,
      };

      await tx.submission.update({ where: { id: submission.id }, data });

      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.userId,
          action: 'UPDATE',
          entityType: 'submission',
          entityId: submission.id,
          changes: diffFields(
            {
              titulo: submission.title,
              resumo: summarize(submission.abstract),
              palavrasChave: submission.keywords.join(', '),
              idioma: submission.language,
            },
            {
              titulo: data.title,
              resumo: summarize(data.abstract),
              palavrasChave: keywords.join(', '),
              idioma: data.language,
            },
            ['titulo', 'resumo', 'palavrasChave', 'idioma'],
          ),
        },
        tx,
      );

      return { ok: true as const, submissionId: submission.id };
    });
  } catch (error) {
    return toFailure('updateSubmissionDraft', error);
  }
}

/**
 * Resumo do texto para a trilha.
 *
 * A auditoria guarda o FATO da alteração, não o texto inteiro: um resumo de 5.000
 * caracteres gravado a cada salvamento encheria a trilha de conteúdo duplicado e
 * ainda exporia o trabalho do autor a quem lê auditoria. O tamanho em caracteres
 * é o que diz "isto mudou de verdade".
 */
function summarize(text: string): string {
  const trimmed = text.trim();
  return `${trimmed.slice(0, 60)}${trimmed.length > 60 ? '…' : ''} (${trimmed.length} caracteres)`;
}

// ───────────────────────────────────────────────────────────────────────────────
//  Exclusão do rascunho
// ───────────────────────────────────────────────────────────────────────────────
export interface DeleteSubmissionInput {
  tenantId: string;
  submissionId: string;
  userId: string;
}

/**
 * Exclui um RASCUNHO do autor.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  EXCLUSÃO FÍSICA — O OPOSTO DO RESTO DO SISTEMA, DE PROPÓSITO
 * ─────────────────────────────────────────────────────────────────────────────
 *  Em quase todo lugar deste projeto "excluir" é `deletedAt` (a trilha guarda
 *  quem removeu e o dado continua explicável). Aqui não: um rascunho não é
 *  registro de NADA — não houve avaliação, não há parecer, atribuição, decisão
 *  nem XP (a recompensa nasce no ENVIO, não na criação). Guardar o rascunho
 *  apagado só manteria um resumo pela metade em nome de uma auditoria que a
 *  própria trilha já faz.
 *
 *  O que a exclusão NÃO pode alcançar é uma submissão enviada: isso é decidido
 *  pelo domínio (`canDeleteSubmission`), que só libera `DRAFT`.
 *
 *  A ordem aqui importa: os objetos do bucket saem DEPOIS do commit e em
 *  melhor-esforço. Se saíssem antes e a transação falhasse, a submissão
 *  continuaria existindo apontando para um arquivo que não existe mais — a pior
 *  inconsistência possível. Um objeto órfão, em comparação, é lixo silencioso.
 */
export async function deleteSubmission(
  input: DeleteSubmissionInput,
): Promise<Result<{ protocol: string; removedFiles: number }>> {
  try {
    const deleted = await withTenant(input.tenantId, async (tx) => {
      const submission = await tx.submission.findFirst({
        where: { id: input.submissionId, deletedAt: null },
        select: {
          id: true,
          protocol: true,
          title: true,
          status: true,
          submittedById: true,
          files: { select: { bucket: true, storageKey: true } },
        },
      });

      if (!submission) {
        throw new SubmissionError('NOT_FOUND', 'Submissão não encontrada.');
      }

      if (submission.submittedById !== input.userId) {
        throw new SubmissionError(
          'FORBIDDEN',
          'Apenas o autor correspondente pode excluir esta submissão.',
        );
      }

      if (!canDeleteSubmission(submission.status as SubmissionStatus)) {
        throw new SubmissionError(
          'NOT_EDITABLE',
          'Só rascunhos podem ser excluídos. Uma submissão enviada faz parte do registro da avaliação.',
        );
      }

      /**
       * A trilha registra o FATO antes de a linha desaparecer — é o que sobra
       * dele, e é o que permite responder "para onde foi a submissão 2026-ABCD?".
       */
      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.userId,
          action: 'DELETE',
          entityType: 'submission',
          entityId: submission.id,
          changes: {
            protocolo: { from: submission.protocol, to: null },
            titulo: { from: submission.title, to: null },
            estado: { from: submission.status, to: null },
            arquivos: { from: submission.files.length, to: 0 },
          },
        },
        tx,
      );

      // Autores e arquivos saem por `onDelete: Cascade` (schema).
      await tx.submission.delete({ where: { id: submission.id } });

      return { protocol: submission.protocol, files: submission.files };
    });

    let removedFiles = 0;
    for (const file of deleted.files) {
      try {
        await deleteObject(file.bucket, file.storageKey);
        removedFiles += 1;
      } catch (error) {
        logger.error(`[submission] rascunho excluído, mas o objeto ${file.storageKey} não foi removido do bucket:`, { error: error instanceof Error ? error.message : error });
      }
    }

    return { ok: true as const, protocol: deleted.protocol, removedFiles };
  } catch (error) {
    return toFailure('deleteSubmission', error);
  }
}

export interface WithdrawSubmissionInput {
  tenantId: string;
  submissionId: string;
  userId: string;
  /** Por que o autor está retirando. Vai para a TRILHA, não para a tela do comitê. */
  reason?: string | null;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  RETIRAR A PRÓPRIA SUBMISSÃO (FASE 56 · dívida E31)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ISTO NÃO É EXCLUSÃO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Excluir só existe no RASCUNHO: depois do envio há pareceres e atribuições apontando
 *  para a submissão, e apagar destruiria o registro da avaliação. RETIRAR muda o ESTADO
 *  — a linha fica, com o motivo, e o trabalho sai do páreo (o limite por trilha já
 *  ignorava `WITHDRAWN` na contagem desde a FASE 4).
 *
 *  A máquina de estados previa `WITHDRAWN` desde então e não havia CAMINHO: só a
 *  comissão conseguia cancelar, e quem enviou por engano dependia de um pedido manual
 *  enquanto o trabalho seguia na fila dos revisores. Este é o caminho que faltava.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A ESCRITA É CONDICIONAL PELO ESTADO QUE A TELA VIU
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Entre a leitura e a escrita, o comitê pode ter ATRIBUÍDO um revisor ou DECIDIDO o
 *  trabalho — e retirar depois disso não é o ato que o autor pediu. O `updateMany` com
 *  `status` no `where` decide no banco (invariante 5): 0 linhas é "o estado mudou", e a
 *  resposta é essa, em vez de uma retirada que passou por cima de uma decisão.
 */
export async function withdrawSubmission(
  input: WithdrawSubmissionInput,
): Promise<Result<{ protocol: string; status: SubmissionStatus }>> {
  try {
    const withdrawn = await withTenant(input.tenantId, async (tx) => {
      const submission = await tx.submission.findFirst({
        where: { id: input.submissionId, deletedAt: null },
        select: { id: true, protocol: true, title: true, status: true, submittedById: true },
      });

      if (!submission) {
        throw new SubmissionError('NOT_FOUND', 'Submissão não encontrada.');
      }

      /**
       * A posse é do AUTOR — e a mensagem diz isso em vez de fingir que a submissão não
       * existe: quem chegou aqui está autenticado no tenant, e "não é sua" é a
       * informação útil (mesma régua do `deleteSubmission`).
       */
      if (submission.submittedById !== input.userId) {
        throw new SubmissionError(
          'FORBIDDEN',
          'Apenas o autor correspondente pode retirar esta submissão.',
        );
      }

      if (!canWithdrawSubmission(submission.status as SubmissionStatus)) {
        throw new SubmissionError(
          'INVALID_TRANSITION',
          submission.status === 'ACCEPTED' || submission.status === 'REJECTED'
            ? 'O resultado desta submissão já foi decidido pelo comitê — fale com a comissão do evento.'
            : 'Esta submissão não pode mais ser retirada.',
        );
      }

      const claimed = await tx.submission.updateMany({
        where: {
          id: submission.id,
          submittedById: input.userId,
          status: submission.status,
        },
        data: { status: 'WITHDRAWN' },
      });

      if (claimed.count === 0) {
        throw new SubmissionError(
          'INVALID_TRANSITION',
          'O estado desta submissão mudou enquanto você decidia — recarregue a página.',
        );
      }

      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.userId,
          action: 'UPDATE',
          entityType: 'submission',
          entityId: submission.id,
          changes: {
            protocolo: { from: submission.protocol, to: submission.protocol },
            estado: { from: submission.status, to: 'WITHDRAWN' },
            motivo: { from: null, to: input.reason?.trim() || 'retirada pelo autor' },
          },
        },
        tx,
      );

      return { protocol: submission.protocol, status: 'WITHDRAWN' as SubmissionStatus };
    });

    return { ok: true as const, ...withdrawn };
  } catch (error) {
    return toFailure('withdrawSubmission', error);
  }
}

// ───────────────────────────────────────────────────────────────────────────────
//  Leitura
// ───────────────────────────────────────────────────────────────────────────────
export interface SubmissionFileView {
  id: string;
  kind: SubmissionFileKind;
  fileName: string;
  sizeBytes: number;
  checksum: string;
  version: number;
  isCurrent: boolean;
  storageKey: string;
  bucket: string;
}

export interface SubmissionDetail {
  id: string;
  protocol: string;
  title: string;
  abstract: string;
  keywords: string[];
  language: string;
  status: SubmissionStatus;
  version: number;
  submittedAt: Date | null;
  trackId: string | null;
  trackName: string | null;
  /**
   * Chamada de origem (FASE 33). NULO = artigo submetido fora de uma chamada — e é
   * dela que sai a rubrica própria, quando existe.
   */
  callId: string | null;
  requiresBlindReview: boolean;
  eventId: string;
  files: SubmissionFileView[];
  authors: {
    order: number;
    userId: string | null;
    name: string | null;
    email: string | null;
    institution: string | null;
    isCorresponding: boolean;
  }[];
  finalScore: number | null;
  decisionAt: Date | null;
  decisionNotes: string | null;
  proceedingsPermissionAcceptedAt: Date | null;
  proceedingsPermissionVersion: string | null;
}

/**
 * Rubrica efetiva de uma submissão: a da CHAMADA vence a da trilha (FASE 33), e sem
 * nenhuma das duas vale a padrão.
 *
 * Os dois parâmetros vêm da própria submissão, e não de uma escolha do chamador: se a
 * tela decidisse qual rubrica pedir, existiriam duas respostas para "por que critérios
 * este parecer foi julgado?".
 */
export async function resolveRubric(
  tenantId: string,
  input: { trackId: string | null; callId: string | null },
): Promise<readonly RubricCriterion[]> {
  if (!input.trackId && !input.callId) return DEFAULT_RUBRIC;

  const [track, call] = await withTenant(tenantId, (tx) =>
    Promise.all([
      input.trackId
        ? tx.track.findFirst({ where: { id: input.trackId }, select: { reviewRubric: true } })
        : null,
      input.callId
        ? tx.callForProposals.findFirst({
            where: { id: input.callId },
            select: { reviewRubric: true },
          })
        : null,
    ]),
  );

  return resolveEffectiveRubric({
    callRubric: call?.reviewRubric,
    trackRubric: track?.reviewRubric,
  }).rubric;
}

/** Detalhe completo de uma submissão, sob RLS. */
/**
 * A submissão aceita troca de TRILHA agora? (FASE 51 · dívida E32)
 *
 * A pergunta é respondida pelo domínio (`canChangeSubmissionTrack`) e as dependências
 * vêm do BANCO — parecer e atribuição. Existe como função própria para que a TELA e o
 * SERVIÇO façam a mesma pergunta: a tela esconde o seletor com esta resposta, e o
 * serviço recusa a troca com a mesma regra. Duas contagens, uma decisão.
 */
export async function canChangeSubmissionTrackOf(
  tenantId: string,
  submissionId: string,
): Promise<{ allowed: boolean; message?: string }> {
  const row = await withTenant(tenantId, (tx) =>
    tx.submission.findFirst({
      where: { id: submissionId, deletedAt: null },
      select: {
        status: true,
        _count: { select: { reviews: true, assignments: true } },
      },
    }),
  );

  if (!row) return { allowed: false, message: 'Submissão não encontrada.' };

  return canChangeSubmissionTrack({
    status: row.status as SubmissionStatus,
    reviewCount: row._count.reviews,
    assignmentCount: row._count.assignments,
  });
}

/**
 * As trilhas que o rascunho pode escolher (FASE 51 · dívida E32).
 *
 * Devolve só as trilhas VIVAS do evento da submissão, em ordem estável: o seletor da
 * tela não pode oferecer trilha de outro evento (o serviço recusaria, mas oferecer e
 * depois recusar é pior que não oferecer) nem trilha excluída.
 */
export async function listTrackOptionsForSubmission(
  tenantId: string,
  eventId: string,
): Promise<{ id: string; name: string }[]> {
  return withTenant(tenantId, (tx) =>
    tx.track.findMany({
      where: { eventId, deletedAt: null },
      orderBy: [{ name: 'asc' }],
      select: { id: true, name: true },
      take: 200,
    }),
  );
}

export async function getSubmission(
  tenantId: string,
  submissionId: string,
  options: { onlyCurrentFiles?: boolean } = {},
): Promise<SubmissionDetail | null> {
  const submission = await withTenant(tenantId, (tx) =>
    tx.submission.findFirst({
      where: { id: submissionId, deletedAt: null },
      select: {
        id: true,
        protocol: true,
        title: true,
        abstract: true,
        keywords: true,
        language: true,
        status: true,
        version: true,
        submittedAt: true,
        trackId: true,
        callId: true,
        eventId: true,
        finalScore: true,
        decisionAt: true,
        decisionNotes: true,
        proceedingsPermissionAcceptedAt: true,
        proceedingsPermissionVersion: true,
        track: { select: { name: true, requiresBlindReview: true } },
        /**
         * A cegueira é da CHAMADA quando ela se pronuncia (FASE 33) — e da TRILHA
         * quando a chamada CALA (FASE 74 · fatia 5). Sem esta coluna, a tela da
         * submissão diria "revisão aberta" para uma proposta que o revisor recebe
         * cega. O `kind` entra junto porque é o último degrau da precedência.
         */
        call: { select: { kind: true, requiresBlindReview: true } },
        files: {
          where: {
            deletedAt: null,
            ...(options.onlyCurrentFiles ? { isCurrent: true } : {}),
          },
          orderBy: [{ kind: 'asc' }, { version: 'desc' }],
          select: {
            id: true,
            kind: true,
            fileName: true,
            sizeBytes: true,
            checksum: true,
            version: true,
            isCurrent: true,
            storageKey: true,
            bucket: true,
          },
        },
        authors: {
          orderBy: { authorOrder: 'asc' },
          select: {
            authorOrder: true,
            userId: true,
            guestName: true,
            guestEmail: true,
            guestInstitution: true,
            institution: true,
            isCorresponding: true,
          },
        },
      },
    }),
  );

  if (!submission) return null;

  return {
    id: submission.id,
    protocol: submission.protocol,
    title: submission.title,
    abstract: submission.abstract,
    keywords: submission.keywords,
    language: submission.language,
    status: submission.status as SubmissionStatus,
    version: submission.version,
    submittedAt: submission.submittedAt,
    trackId: submission.trackId,
    trackName: submission.track?.name ?? null,
    callId: submission.callId,
    /**
     * A cegueira EFETIVA, pela precedência CHAMADA → TRILHA → PADRÃO (FASE 74 ·
     * fatia 5). A tela desta submissão decide os uploads e a frase "revisão cega"
     * com este valor, então ele precisa ser o mesmo que o envio vai cobrar.
     */
    requiresBlindReview: resolveRequiresBlindReview({
      callRequiresBlindReview: submission.call?.requiresBlindReview ?? null,
      trackRequiresBlindReview: submission.track?.requiresBlindReview ?? null,
      kind: (submission.call?.kind as ProposalKind | undefined) ?? null,
    }).requiresBlindReview,
    eventId: submission.eventId,
    files: submission.files.map((file) => ({
      id: file.id,
      kind: file.kind as SubmissionFileKind,
      fileName: file.fileName,
      sizeBytes: Number(file.sizeBytes),
      checksum: file.checksum,
      version: file.version,
      isCurrent: file.isCurrent,
      storageKey: file.storageKey,
      bucket: file.bucket,
    })),
    authors: submission.authors.map((author) => ({
      order: author.authorOrder,
      userId: author.userId,
      name: author.guestName,
      email: author.guestEmail,
      institution: author.institution ?? author.guestInstitution,
      isCorresponding: author.isCorresponding,
    })),
    finalScore: submission.finalScore ? Number(submission.finalScore) : null,
    decisionAt: submission.decisionAt,
    decisionNotes: submission.decisionNotes,
    proceedingsPermissionAcceptedAt: submission.proceedingsPermissionAcceptedAt,
    proceedingsPermissionVersion: submission.proceedingsPermissionVersion,
  };
}

/** Submissões do autor autenticado nesta instituição. */
export interface MySubmissionSummary {
  id: string;
  protocol: string;
  title: string;
  status: SubmissionStatus;
  submittedAt: Date | null;
  trackName: string | null;
  eventTitle: string;
}

export interface MySubmissionsPage {
  submissions: MySubmissionSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  AS MINHAS SUBMISSÕES, EM PÁGINA (FASE 56 · dívida E2)
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 *  Era a lista SEM TETO do autor: quem submetia em vários eventos e chamadas recebia
 *  todas as linhas de uma vez, para ver as mais recentes. A fatia vem do banco
 *  (`skip`/`take`) e o total sai na MESMA transação — a tela diz quantas são e mostra
 *  uma página, sem que os dois números possam discordar.
 */
export async function listMySubmissions(
  tenantId: string,
  userId: string,
  options: { page?: unknown; pageSize?: unknown } = {},
  client?: TxClient,
): Promise<MySubmissionsPage> {
  const query = async (tx: TxClient) => {
    const where = { submittedById: userId, deletedAt: null };

    const total = await tx.submission.count({ where });

    const window = paginationWindow({
      page: options.page,
      pageSize: options.pageSize,
      total,
    });

    const rows = await tx.submission.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: window.skip,
      take: window.take,
      select: {
        id: true,
        protocol: true,
        title: true,
        status: true,
        submittedAt: true,
        track: { select: { name: true } },
        event: { select: { title: true } },
      },
    });

    return { rows, window };
  };

  const result = client ? await query(client) : await readTenant(tenantId, query);

  return {
    submissions: result.rows.map((row) => ({
      id: row.id,
      protocol: row.protocol,
      title: row.title,
      status: row.status as SubmissionStatus,
      submittedAt: row.submittedAt,
      trackName: row.track?.name ?? null,
      eventTitle: row.event.title,
    })),
    total: result.window.total,
    page: result.window.page,
    pageSize: result.window.pageSize,
    totalPages: result.window.totalPages,
    hasPrev: result.window.hasPrev,
    hasNext: result.window.hasNext,
  };
}

/** URL assinada de download de um artefato. Validade curta. */
/**
 * Emite a URL de download de um artefato.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  O `viewer` É OBRIGATÓRIO — E ISSO É A GARANTIA
 * ─────────────────────────────────────────────────────────────────────────────
 *  A regra da revisão cega é aplicada aqui, e não apenas na página que monta a
 *  lista de arquivos. Se ela vivesse só na UI, qualquer novo ponto de uso
 *  (um route handler de download, um e-mail com link, um relatório) poderia
 *  emitir uma URL assinada para a versão IDENTIFICADA — e uma URL assinada é
 *  acesso direto ao objeto, sem passar de novo pela aplicação.
 *
 *  Exigir o par (papel, sigilo) na assinatura torna impossível esquecer: o
 *  compilador cobra a decisão.
 */
export async function getFileDownloadUrl(
  tenantId: string,
  fileId: string,
  viewer: { role: ViewerRole; isBlind: boolean },
): Promise<Result<{ url: string; fileName: string; expiresInSeconds: number }>> {
  try {
    const file = await withTenant(tenantId, (tx) =>
      tx.submissionFile.findFirst({
        where: { id: fileId, deletedAt: null },
        select: { bucket: true, storageKey: true, fileName: true, kind: true, scanStatus: true },
      }),
    );

    if (!file) {
      throw new SubmissionError('NOT_FOUND', 'Arquivo não encontrado.');
    }

    /**
     * ─── O PORTÃO DA INSPEÇÃO (FASE 36) ─────────────────────────────────────────
     *  Este é o caminho pelo qual o COMITÊ recebe o PDF, e é aqui que a promessa
     *  "inspecionar antes de disponibilizar" vale: arquivo com ameaça detectada não
     *  sai nunca, e arquivo ainda não inspecionado espera a varredura terminar.
     *
     *  A regra é do domínio (`canServeFile`), não desta função: os outros caminhos
     *  que servem upload de terceiro (material do palestrante) precisam da MESMA
     *  decisão, e duas cópias dela divergiriam (armadilha 55).
     */
    const serve = canServeFile({
      status: file.scanStatus,
      scanningEnabled: isScanningEnabled(),
    });

    if (!serve.ok) {
      throw new SubmissionError(
        serve.code === 'INFECTED' ? 'FILE_BLOCKED' : 'FILE_SCANNING',
        serve.message,
      );
    }

    if (
      !canAccessSubmissionFile({
        kind: file.kind as SubmissionFileKind,
        viewerRole: viewer.role,
        isBlind: viewer.isBlind,
      })
    ) {
      throw new SubmissionError(
        'FORBIDDEN',
        'Este arquivo não está disponível para você nesta avaliação.',
      );
    }

    const url = await createDownloadUrl({
      bucket: file.bucket,
      objectKey: file.storageKey,
      fileName: file.fileName,
    });

    return { ok: true as const, url, fileName: file.fileName, expiresInSeconds: 300 };
  } catch (error) {
    return toFailure('getFileDownloadUrl', error);
  }
}

/**
 * Abre o arquivo da submissão para o REVISOR designado (FASE 182 · ADR-643).
 *
 * ─── POR QUE NÃO UMA URL ASSINADA ────────────────────────────────────────────
 *  A chave do objeto no bucket carrega o nome que o autor deu ao arquivo
 *  (`.../blind_pdf/v1/Relato-Silva-e-Souza.pdf`), e a URL assinada é essa chave
 *  com uma assinatura na frente: trocar só o `Content-Disposition` deixaria o
 *  nome do autor na barra de endereço e no histórico do revisor. Por isso o
 *  revisor baixa por uma rota da aplicação, que confere a ATRIBUIÇÃO a cada
 *  clique e transmite os bytes com o nome neutro.
 *
 *  As mesmas três regras de `getFileDownloadUrl`, na mesma ordem: o portão da
 *  inspeção, a revisão cega e — novidade aqui — a atribuição viva.
 */
export async function openReviewerFile(
  tenantId: string,
  input: { submissionId: string; fileId: string; reviewerId: string },
): Promise<
  Result<{ bucket: string; storageKey: string; mimeType: string; sizeBytes: bigint; downloadName: string }>
> {
  try {
    const found = await readTenant(tenantId, async (tx) => {
      const assignment = await tx.reviewAssignment.findFirst({
        where: {
          submissionId: input.submissionId,
          reviewerId: input.reviewerId,
          status: { notIn: ['DECLINED', 'RECUSED'] },
        },
        select: { isBlind: true },
      });
      if (!assignment) return null;
      const file = await tx.submissionFile.findFirst({
        where: { id: input.fileId, submissionId: input.submissionId, isCurrent: true, deletedAt: null },
        select: {
          bucket: true,
          storageKey: true,
          fileName: true,
          mimeType: true,
          sizeBytes: true,
          kind: true,
          scanStatus: true,
          submission: { select: { protocol: true, deletedAt: true } },
        },
      });
      if (!file || file.submission.deletedAt) return null;
      return { assignment, file };
    });

    /** Sem atribuição e sem arquivo respondem igual: não confirmar que o arquivo existe. */
    if (!found) throw new SubmissionError('NOT_FOUND', 'Arquivo não encontrado.');
    const { assignment, file } = found;

    const serve = canServeFile({ status: file.scanStatus, scanningEnabled: isScanningEnabled() });
    if (!serve.ok) {
      throw new SubmissionError(serve.code === 'INFECTED' ? 'FILE_BLOCKED' : 'FILE_SCANNING', serve.message);
    }

    if (
      !canAccessSubmissionFile({
        kind: file.kind as SubmissionFileKind,
        viewerRole: 'REVIEWER',
        isBlind: assignment.isBlind,
      })
    ) {
      throw new SubmissionError('FORBIDDEN', 'Este arquivo não está disponível para você nesta avaliação.');
    }

    return {
      ok: true as const,
      bucket: file.bucket,
      storageKey: file.storageKey,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      downloadName: reviewerFacingFileName({
        protocol: file.submission.protocol,
        fileName: file.fileName,
        isBlind: assignment.isBlind,
      }),
    };
  } catch (error) {
    return toFailure('openReviewerFile', error);
  }
}

// ───────────────────────────────────────────────────────────────────────────────
//  Conversão de erro
// ───────────────────────────────────────────────────────────────────────────────
function toFailure<T>(operation: string, error: unknown): Result<T> & { ok: false } {
  if (error instanceof SubmissionError) {
    return {
      ok: false,
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    };
  }

  logger.error(`[submission] falha inesperada em ${operation}:`, { error: error instanceof Error ? error.message : error });

  return {
    ok: false,
    code: 'INTERNAL',
    message: 'Não foi possível concluir a operação. Tente novamente.',
  };
}

export { MAX_FILE_SIZE_BYTES, requiresNewVersionForResubmission };

/**
 * Registra a autorização de publicação nos anais dada pelo autor após o aceite
 * do trabalho (FASE 111).
 */
export async function recordProceedingsPermission(input: {
  tenantId: string;
  submissionId: string;
  userId: string;
  accepted: boolean;
}): Promise<Result<{ acceptedAt: Date; version: string }>> {
  try {
    if (!input.accepted) {
      throw new SubmissionError(
        'INVALID_CONTENT',
        'É necessário marcar o aceite do termo de publicação.',
      );
    }

    return await withTenant(input.tenantId, async (tx) => {
      const submission = await tx.submission.findFirst({
        where: { id: input.submissionId, deletedAt: null },
        select: {
          id: true,
          status: true,
          submittedById: true,
          proceedingsPermissionAcceptedAt: true,
          proceedingsPermissionVersion: true,
        },
      });

      if (!submission) {
        throw new SubmissionError('NOT_FOUND', 'Submissão não encontrada.');
      }

      ensureSubmissionOwnedBy(submission, input.userId);

      if (submission.status !== 'ACCEPTED') {
        throw new SubmissionError(
          'NOT_EDITABLE',
          'A autorização para anais só fica disponível após o aceite do trabalho.',
        );
      }

      const now = submission.proceedingsPermissionAcceptedAt ?? new Date();
      const version = PROCEEDINGS_PUBLICATION_TERM_VERSION;

      await tx.submission.update({
        where: { id: submission.id },
        data: {
          proceedingsPermissionAcceptedAt: now,
          proceedingsPermissionVersion: version,
        },
      });

      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.userId,
          action: 'UPDATE',
          entityType: 'Submission',
          entityId: submission.id,
          changes: {
            proceedingsPermissionVersion: {
              from: submission.proceedingsPermissionVersion,
              to: version,
            },
          },
        },
        tx,
      );

      return { ok: true as const, acceptedAt: now, version };
    });
  } catch (error) {
    return toFailure('recordProceedingsPermission', error);
  }
}
