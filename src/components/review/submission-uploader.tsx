'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  FileText,
  FileUp,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';

import type { ActionState } from '@/app/actions/review-actions';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { readMagicBytes, sha256Hex } from '@/lib/client/file-crypto';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Upload direto ao object storage (evoluído na FASE 138 · ADR-533)
 *
 *  Fluxo de baixa carga cognitiva:
 *    1. Zona de seleção clara (clique ou arrastar e soltar PDF) em destaque inicial;
 *    2. Botão "Anexar arquivo" acende em cor primária apenas após escolher o PDF;
 *    3. Após anexado, oferece "Substituir PDF" (nova versão v2) enquanto editável
 *       e "Remover" enquanto a submissão está em rascunho.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export type UploadKind =
  | 'BLIND_PDF'
  | 'IDENTIFIED_PDF'
  | 'SUPPLEMENTARY'
  | 'PRESENTATION'
  | 'CAMERA_READY';

export interface UploadedArtifact {
  kind: UploadKind;
  fileName: string;
  sizeBytes: number;
  checksum: string;
  version: number;
}

const KIND_LABELS: Record<UploadKind, string> = {
  BLIND_PDF: 'Versão cega (sem identificação)',
  IDENTIFIED_PDF: 'Versão identificada (com autores)',
  SUPPLEMENTARY: 'Material suplementar',
  PRESENTATION: 'Apresentação',
  CAMERA_READY: 'Versão final (camera-ready)',
};

/** Limite alinhado ao domínio (`MAX_FILE_SIZE_BYTES`). */
const MAX_BYTES = 25 * 1024 * 1024;

type Phase =
  | 'idle'
  | 'hashing'
  | 'requesting'
  | 'uploading'
  | 'confirming'
  | 'removing'
  | 'done'
  | 'error';

const PHASE_LABEL: Record<Phase, string> = {
  idle: 'Anexar arquivo',
  hashing: 'Calculando integridade…',
  requesting: 'Preparando envio…',
  uploading: 'Enviando arquivo…',
  confirming: 'Verificando integridade…',
  removing: 'Removendo arquivo…',
  done: 'Anexado',
  error: 'Tentar novamente',
};

function formatFileSizeMb(sizeBytes: number): string {
  return `${Math.max(0.01, sizeBytes / 1024 / 1024).toFixed(2)} MB`;
}

export function SubmissionUploader({
  tenantSlug,
  submissionId,
  kind,
  requestUploadAction,
  confirmUploadAction,
  removeFileAction,
  existing,
  canRemove = false,
  disabled,
}: {
  tenantSlug: string;
  submissionId: string;
  kind: UploadKind;
  requestUploadAction: (prev: ActionState | null, formData: FormData) => Promise<ActionState>;
  confirmUploadAction: (prev: ActionState | null, formData: FormData) => Promise<ActionState>;
  removeFileAction?: (prev: ActionState | null, formData: FormData) => Promise<ActionState>;
  existing: UploadedArtifact | null;
  canRemove?: boolean;
  disabled?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState<UploadedArtifact | null>(existing);
  const [replacing, setReplacing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const isBusy =
    phase === 'hashing' ||
    phase === 'requesting' ||
    phase === 'uploading' ||
    phase === 'confirming' ||
    phase === 'removing';

  useUnsavedChanges(
    isBusy,
    'O envio do arquivo ainda está em andamento. Se sair agora, o upload será interrompido.',
  );

  const showUploadForm = (!uploaded || replacing) && !disabled;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const selected = inputRef.current?.files?.[0] ?? file;
    if (!selected) {
      setPhase('error');
      setMessage('Selecione um arquivo PDF.');
      return;
    }

    if (selected.size > MAX_BYTES) {
      setPhase('error');
      setMessage(`O arquivo excede o limite de ${Math.floor(MAX_BYTES / 1024 / 1024)} MB.`);
      return;
    }

    setMessage(null);

    try {
      setPhase('hashing');
      const checksum = await sha256Hex(selected);
      const magicBytes = await readMagicBytes(selected, 5);

      setPhase('requesting');
      const requestForm = new FormData();
      requestForm.set('tenantSlug', tenantSlug);
      requestForm.set('submissionId', submissionId);
      requestForm.set('kind', kind);
      requestForm.set('fileName', selected.name);
      requestForm.set('mimeType', selected.type || 'application/pdf');
      requestForm.set('sizeBytes', String(selected.size));
      requestForm.set('checksum', checksum);
      requestForm.set('magicBytes', magicBytes.join(','));

      const requestResult = await requestUploadAction(null, requestForm);

      if (!requestResult.ok) {
        setPhase('error');
        setMessage(requestResult.message ?? 'Não foi possível preparar o envio.');
        return;
      }

      const ticket = requestResult.data as {
        uploadUrl: string;
        objectKey: string;
        bucket: string;
        requiredHeaders: Record<string, string>;
        version: number;
      };

      setPhase('uploading');
      const put = await fetch(ticket.uploadUrl, {
        method: 'PUT',
        headers: ticket.requiredHeaders,
        body: selected,
      });

      if (!put.ok) {
        setPhase('error');
        setMessage(
          `O envio ao armazenamento falhou (HTTP ${put.status}). Verifique sua conexão e tente novamente.`,
        );
        return;
      }

      setPhase('confirming');
      const confirmForm = new FormData();
      confirmForm.set('tenantSlug', tenantSlug);
      confirmForm.set('submissionId', submissionId);
      confirmForm.set('kind', kind);
      confirmForm.set('objectKey', ticket.objectKey);
      confirmForm.set('bucket', ticket.bucket);
      confirmForm.set('fileName', selected.name);
      confirmForm.set('mimeType', selected.type || 'application/pdf');
      confirmForm.set('sizeBytes', String(selected.size));
      confirmForm.set('checksum', checksum);
      confirmForm.set('version', String(ticket.version));

      const confirmResult = await confirmUploadAction(null, confirmForm);

      if (!confirmResult.ok) {
        setPhase('error');
        setMessage(confirmResult.message ?? 'A verificação do arquivo falhou.');
        return;
      }

      setUploaded({
        kind,
        fileName: selected.name,
        sizeBytes: selected.size,
        checksum,
        version: ticket.version,
      });
      setFile(null);
      setReplacing(false);
      if (inputRef.current) inputRef.current.value = '';
      setPhase('done');
      setMessage('Arquivo anexado e verificado.');
      router.refresh();
    } catch (error) {
      setPhase('error');
      setMessage(
        error instanceof Error
          ? `Falha no envio: ${error.message}`
          : 'Falha inesperada no envio.',
      );
    }
  }

  async function handleRemove() {
    if (!removeFileAction || isBusy) return;
    setPhase('removing');
    setMessage(null);

    try {
      const formData = new FormData();
      formData.set('tenantSlug', tenantSlug);
      formData.set('submissionId', submissionId);
      formData.set('kind', kind);

      const result = await removeFileAction(null, formData);
      if (!result.ok) {
        setPhase('error');
        setMessage(result.message ?? 'Não foi possível remover o arquivo.');
        return;
      }

      setUploaded(null);
      setFile(null);
      setReplacing(false);
      setPhase('idle');
      setMessage(result.message ?? 'Arquivo removido do rascunho.');
      router.refresh();
    } catch (error) {
      setPhase('error');
      setMessage(
        error instanceof Error
          ? `Falha ao remover: ${error.message}`
          : 'Falha inesperada ao remover arquivo.',
      );
    }
  }

  const handleDrop = (event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    if (isBusy) return;
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) {
      setFile(dropped);
      setMessage(null);
      if (phase === 'error') setPhase('idle');
    }
  };

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium text-foreground">{KIND_LABELS[kind]}</p>

          {uploaded ? (
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-xs text-foreground">
                <CheckCircle2 className="size-3.5 shrink-0 text-success-strong" aria-hidden />
                <span className="truncate font-medium">{uploaded.fileName}</span>
                <span className="shrink-0 text-muted-foreground">
                  · {formatFileSizeMb(uploaded.sizeBytes)} · v{uploaded.version}
                </span>
              </p>
              <p
                className="flex items-center gap-1 text-xs text-muted-foreground"
                title={`SHA-256: ${uploaded.checksum}`}
              >
                <ShieldCheck className="size-3 text-success-strong" aria-hidden />
                Integridade verificada
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              PDF de até {Math.floor(MAX_BYTES / 1024 / 1024)} MB
            </p>
          )}
        </div>

        {uploaded && !disabled && !replacing ? (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setReplacing(true);
                setFile(null);
                setMessage(null);
                setPhase('idle');
              }}
              data-testid={`replace-file-${kind}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted disabled:opacity-60"
            >
              <RefreshCw className="size-3.5" aria-hidden />
              Substituir PDF
            </button>

            {canRemove && removeFileAction ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={handleRemove}
                data-testid={`remove-file-${kind}`}
                className="inline-flex items-center gap-1.5 rounded-md border border-destructive/40 bg-background px-3 py-1.5 text-xs font-medium text-destructive transition hover:bg-destructive/10 disabled:opacity-60"
              >
                {phase === 'removing' ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <Trash2 className="size-3.5" aria-hidden />
                )}
                Remover
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {showUploadForm ? (
        <form onSubmit={handleSubmit} className="space-y-3" data-testid={`upload-form-${kind}`}>
          <label
            onDragOver={(event) => {
              event.preventDefault();
              if (!isBusy) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed px-4 py-5 text-center transition ${
              dragging
                ? 'border-primary bg-primary/5'
                : file
                  ? 'border-success/50 bg-success-soft/30'
                  : 'border-border bg-surface-low/50 hover:border-primary/60 hover:bg-muted/40'
            } ${isBusy ? 'pointer-events-none opacity-60' : ''}`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              disabled={isBusy}
              onChange={(event) => {
                const picked = event.target.files?.[0] ?? null;
                setFile(picked);
                setMessage(null);
                if (phase === 'error') setPhase('idle');
              }}
              className="sr-only"
              aria-label={KIND_LABELS[kind]}
            />

            {file ? (
              <>
                <FileText className="size-5 text-success-strong" aria-hidden />
                <span className="max-w-full truncate text-sm font-medium text-foreground">
                  {file.name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatFileSizeMb(file.size)} · Clique aqui se quiser escolher outro PDF
                </span>
              </>
            ) : (
              <>
                <UploadCloud className="size-5 text-primary" aria-hidden />
                <span className="text-sm font-medium text-foreground">
                  {replacing ? 'Escolha o novo PDF para substituir' : 'Clique para escolher o PDF ou arraste aqui'}
                </span>
                <span className="text-xs text-muted-foreground">
                  Formato PDF · até {Math.floor(MAX_BYTES / 1024 / 1024)} MB
                </span>
              </>
            )}
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {file
                ? 'Passo 2 de 2: clique em "Anexar arquivo" para enviar e verificar.'
                : 'Passo 1 de 2: selecione o arquivo PDF acima.'}
            </span>

            <div className="flex items-center gap-2">
              {replacing ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setReplacing(false);
                    setFile(null);
                    setMessage(null);
                    setPhase('idle');
                  }}
                  className="rounded-md border border-border bg-background px-3 py-2 text-xs font-medium text-foreground transition hover:bg-muted"
                >
                  Cancelar
                </button>
              ) : null}

              <button
                type="submit"
                disabled={isBusy || !file}
                className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed ${
                  file || isBusy
                    ? 'bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-60'
                    : 'border border-border bg-muted text-muted-foreground opacity-70'
                }`}
              >
                {isBusy ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <FileUp className="size-4" aria-hidden />
                )}
                {isBusy ? PHASE_LABEL[phase] : 'Anexar arquivo'}
              </button>
            </div>
          </div>
        </form>
      ) : null}

      {message ? (
        <p
          role={phase === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-1.5 text-xs ${
            phase === 'error' ? 'text-destructive' : 'text-success-strong'
          }`}
          data-testid={`upload-status-${kind}`}
        >
          {phase === 'error' ? (
            <XCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          ) : (
            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          )}
          {message}
        </p>
      ) : null}

      {disabled ? (
        <p className="text-xs text-muted-foreground">
          A submissão já foi enviada; alterações só são liberadas se o comitê solicitar revisão.
        </p>
      ) : null}
    </div>
  );
}
