'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Crop, ImageUp, Loader2, XCircle } from 'lucide-react';

import type { LandingActionState } from '@/app/actions/landing-actions';
import { Badge, Button, Input } from '@/components/ui';
import { uploadAssetFile } from '@/components/admin/asset-upload';
import { ImageCropDialog } from '@/components/admin/image-crop-dialog';
import {
  ASSET_RECOMMENDED_DIMENSIONS,
  ASSET_TARGET_LABELS,
  IMAGE_ACCEPT_ATTRIBUTE,
  IMAGE_INPUT_LABEL,
  MAX_IMAGE_BYTES,
  WEBP_STORAGE_NOTICE,
  formatBytes,
  webpSavingsLabel,
  type AssetTarget,
} from '@/domain/events/image-rules';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  UPLOAD DE IMAGEM COM DESTINO EM COLUNA (FASE 17, item E4 · FASE 23)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE ESTE COMPONENTE É, DEPOIS DA FASE 23
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A esteira de três etapas (assina → navegador envia → servidor confere e grava)
 *  saiu daqui para `asset-upload.ts`, porque a galeria de imagens passou a precisar
 *  dela com outro destino (o formulário do bloco, e não uma coluna do evento).
 *
 *  O que fica aqui é o que é DESTE caso: a moldura com pré-visualização e o destino
 *  fixo — capa, logotipo do evento ou logotipo do patrocinador, todos gravados pelo
 *  servidor assim que a imagem é confirmada.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

type Phase = 'idle' | 'uploading' | 'done' | 'error';

export function AssetUploader({
  tenantSlug,
  eventId,
  target,
  sponsorId,
  currentUrl,
  requestUploadAction,
  confirmUploadAction,
  disabled = false,
}: {
  tenantSlug: string;
  eventId: string;
  target: AssetTarget;
  /** Só para `SPONSOR_LOGO`. */
  sponsorId?: string;
  currentUrl: string | null;
  requestUploadAction: (
    prev: LandingActionState | null,
    formData: FormData,
  ) => Promise<LandingActionState>;
  confirmUploadAction: (
    prev: LandingActionState | null,
    formData: FormData,
  ) => Promise<LandingActionState>;
  disabled?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(currentUrl);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [croppedFile, setCroppedFile] = useState<File | null>(null);
  const [cropPreviewUrl, setCropPreviewUrl] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const maxBytes = MAX_IMAGE_BYTES[target];
  const label = ASSET_TARGET_LABELS[target];
  const recommended = ASSET_RECOMMENDED_DIMENSIONS[target];
  const isWidePreview = target === 'COVER' || target === 'TENANT_COVER';

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = event.currentTarget.files?.[0] ?? null;
    setSelectedFile(picked);
    setCroppedFile(null);
    setCropPreviewUrl(null);
    setMessage(null);
    if (phase === 'error') setPhase('idle');
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const file = croppedFile ?? selectedFile ?? inputRef.current?.files?.[0];
    if (!file) {
      setPhase('error');
      setMessage('Selecione uma imagem.');
      return;
    }

    setMessage(null);
    setPhase('uploading');

    const result = await uploadAssetFile({
      file,
      tenantSlug,
      eventId,
      target,
      ...(sponsorId ? { sponsorId } : {}),
      requestUploadAction,
      confirmUploadAction,
    });

    if (!result.ok) {
      setPhase('error');
      setMessage(result.message);
      return;
    }

    setUrl(result.url);
    setSelectedFile(null);
    setCroppedFile(null);
    setCropPreviewUrl(null);
    setPhase('done');

    /**
     * A mensagem diz o que ACONTECEU com o arquivo, e não só que deu certo: o
     * organizador escolheu um PNG de 3 MB e o que ficou guardado é um WebP menor. Sem
     * o número, a conversão seria uma decisão do sistema que ele nunca vê.
     */
    const savings = webpSavingsLabel(result.sourceBytes, result.sizeBytes);
    setMessage(
      `Imagem enviada e guardada em WebP (${formatBytes(result.sizeBytes)}${
        savings ? ` — ${savings}` : ''
      }).`,
    );

    /**
     * O refresh do servidor é necessário porque a imagem aparece em OUTRO ponto da
     * página (o cabeçalho do evento, o cartão do patrocinador na lista): o estado
     * local cobre o preview deste componente, e o refresh cobre o resto. Sem ele, o
     * organizador veria a imagem antiga ao lado da mensagem de sucesso.
     */
    router.refresh();
  }

  const busy = phase === 'uploading';
  const displayedPreviewUrl = cropPreviewUrl ?? url;

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4" data-testid={`asset-uploader-${target}`}>
      <div className="flex flex-wrap items-start gap-4">
        <div
          className={`flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-surface-low ${
            isWidePreview ? 'h-24 w-40' : 'size-24'
          }`}
        >
          {displayedPreviewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={displayedPreviewUrl}
              alt={label}
              className="size-full object-contain"
              data-testid={`asset-preview-${target}`}
            />
          ) : (
            <ImageUp className="size-6 text-muted-foreground" aria-hidden />
          )}
        </div>

        <div className="min-w-0 flex-1 basis-56 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium">{label}</p>
            {url ? (
              <span className="inline-flex items-center gap-1 text-xs font-normal text-success-strong">
                <CheckCircle2 className="size-3" aria-hidden />
                definida
              </span>
            ) : null}
            {croppedFile ? (
              <Badge tone="primary" size="sm">
                Recorte pronto
              </Badge>
            ) : null}
          </div>

          <p
            className="text-xs font-medium text-foreground"
            data-testid={`asset-recommended-${target}`}
          >
            {recommended.hint}
          </p>

          <p className="text-xs text-muted-foreground">
            {IMAGE_INPUT_LABEL} · até {formatBytes(maxBytes)}. SVG não é aceito (pode conter
            script).
          </p>

          <p className="text-xs text-muted-foreground" data-testid={`asset-webp-note-${target}`}>
            {WEBP_STORAGE_NOTICE}
          </p>

          {!disabled ? (
            <form onSubmit={handleSubmit} className="space-y-2">
              <Input
                ref={inputRef}
                type="file"
                accept={IMAGE_ACCEPT_ATTRIBUTE}
                aria-label={label}
                onChange={handleFileChange}
                className="h-auto py-2 text-xs file:mr-2 file:rounded file:border-0 file:bg-surface-high file:px-2 file:py-1 file:text-xs"
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" size="sm" variant="outline" disabled={busy}>
                  {busy ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : (
                    <ImageUp className="size-3.5" aria-hidden />
                  )}
                  {busy ? 'Enviando imagem…' : url ? 'Substituir imagem' : 'Enviar imagem'}
                </Button>

                {selectedFile ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setCropOpen(true)}
                    data-testid={`asset-crop-open-${target}`}
                  >
                    <Crop className="size-3.5" aria-hidden />
                    Recortar e ajustar
                  </Button>
                ) : null}
              </div>
            </form>
          ) : null}
        </div>
      </div>

      {cropOpen && selectedFile ? (
        <ImageCropDialog
          file={selectedFile}
          title={label}
          spec={recommended}
          onClose={() => setCropOpen(false)}
          onApply={(nextFile, preview) => {
            setCroppedFile(nextFile);
            setCropPreviewUrl(preview);
            setCropOpen(false);
          }}
        />
      ) : null}

      {message ? (
        <p
          role={phase === 'error' ? 'alert' : 'status'}
          data-testid={`asset-status-${target}`}
          className={`flex items-start gap-1.5 text-xs ${
            phase === 'error' ? 'text-destructive' : 'text-success-strong'
          }`}
        >
          {phase === 'error' ? (
            <XCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          ) : (
            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          )}
          {message}
        </p>
      ) : null}
    </div>
  );
}
