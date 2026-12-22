'use client';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  ADMIN — Campo de Upload + Recorte (Crop) para Imagens do Verso do Crachá
 *
 *  Reutiliza integralmente a esteira oficial `uploadAssetFile` (presigned URL →
 *  MinIO → WebP + quota) e `<ImageCropDialog />` com dimensões recomendadas por
 *  finalidade, mantendo opção discreta de informar URL manualmente.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { useRef, useState } from 'react';
import { Crop, ImageUp, Loader2, Trash2 } from 'lucide-react';

import type { LandingActionState } from '@/app/actions/landing-actions';
import { uploadAssetFile } from '@/components/admin/asset-upload';
import { ImageCropDialog } from '@/components/admin/image-crop-dialog';
import { Button, Input, MediaImage, toast } from '@/components/ui';
import {
  IMAGE_ACCEPT_ATTRIBUTE,
  MAX_IMAGE_BYTES,
  formatBytes,
  webpSavingsLabel,
  type RecommendedImageSpec,
} from '@/domain/events/image-rules';

export function BadgeBackImageField({
  label,
  spec,
  value,
  tenantSlug,
  eventId,
  requestUploadAction,
  confirmUploadAction,
  onChange,
  urlTestId,
  uploadTestId,
  previewAspectClass = 'h-20 w-32',
}: {
  label: string;
  spec: RecommendedImageSpec;
  value: string | null;
  tenantSlug: string;
  eventId: string;
  requestUploadAction: (
    prev: LandingActionState | null,
    formData: FormData,
  ) => Promise<LandingActionState>;
  confirmUploadAction: (
    prev: LandingActionState | null,
    formData: FormData,
  ) => Promise<LandingActionState>;
  onChange: (nextUrl: string | null) => void;
  urlTestId: string;
  uploadTestId: string;
  previewAspectClass?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [croppedFile, setCroppedFile] = useState<File | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileToSend = croppedFile ?? selectedFile;

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = event.currentTarget.files?.[0] ?? null;
    setSelectedFile(picked);
    setCroppedFile(null);
    setError(null);
  }

  async function handleUpload() {
    if (!fileToSend) return;
    setUploading(true);
    setError(null);

    const result = await uploadAssetFile({
      file: fileToSend,
      tenantSlug,
      eventId,
      target: 'GALLERY',
      requestUploadAction,
      confirmUploadAction,
    });

    setUploading(false);

    if (!result.ok) {
      setError(result.message);
      toast.error(result.message);
      return;
    }

    onChange(result.url);
    setSelectedFile(null);
    setCroppedFile(null);
    if (inputRef.current) inputRef.current.value = '';

    const savings = webpSavingsLabel(result.sourceBytes, result.sizeBytes);
    toast.success(
      savings ? `Imagem enviada e otimizada em WebP (${savings}).` : 'Imagem enviada com sucesso.',
    );
  }

  return (
    <div className="space-y-2.5 rounded-lg border border-border bg-surface-low/50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-foreground">{label}</span>
        <span className="text-xs text-muted-foreground">
          {spec.hint} · máx. {formatBytes(MAX_IMAGE_BYTES.GALLERY)}
        </span>
      </div>

      {value ? (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-card p-2.5">
          <MediaImage
            src={value}
            alt={label}
            className={`${previewAspectClass} rounded border border-border bg-surface-low object-contain`}
          />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="truncate text-xs text-muted-foreground">{value}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onChange(null)}
            >
              <Trash2 className="size-3.5" aria-hidden />
              Remover imagem
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept={IMAGE_ACCEPT_ATTRIBUTE}
          onChange={handleFileChange}
          aria-label={`Selecionar arquivo para ${label}`}
          data-testid={uploadTestId}
          className="block w-full max-w-xs text-xs text-muted-foreground file:mr-2.5 file:rounded-md file:border file:border-border file:bg-card file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-foreground hover:file:bg-muted"
        />

        {selectedFile ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCropOpen(true)}
              disabled={uploading}
            >
              <Crop className="size-3.5" aria-hidden />
              {croppedFile ? 'Reajustar recorte' : 'Recortar / Enquadrar'}
            </Button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => void handleUpload()}
              disabled={uploading}
            >
              {uploading ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <ImageUp className="size-3.5" aria-hidden />
              )}
              {uploading ? 'Enviando…' : 'Enviar imagem'}
            </Button>
          </>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}

      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none hover:text-foreground">
          Ou informar URL manualmente
        </summary>
        <div className="pt-2">
          <Input
            aria-label="Endereço da imagem"
            value={value ?? ''}
            onChange={(e) => onChange(e.target.value || null)}
            placeholder="/api/media/... ou https://..."
            data-testid={urlTestId}
          />
        </div>
      </details>

      {cropOpen && selectedFile ? (
        <ImageCropDialog
          file={selectedFile}
          title={`Recortar — ${label}`}
          spec={spec}
          onApply={(file) => {
            setCroppedFile(file);
            setCropOpen(false);
          }}
          onClose={() => setCropOpen(false)}
        />
      ) : null}
    </div>
  );
}
