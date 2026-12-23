'use client';

import { Image as ImageIcon, Loader2, Trash2, Upload } from 'lucide-react';

import type { CertificateTemplateActionState } from '@/app/actions/certificate-actions';
import type { EditorModel } from '@/components/admin/certificate-template/types';

export const BACKGROUND_UPLOAD_FORM_ID = 'template-background-upload-form';
export const BACKGROUND_CLEAR_FORM_ID = 'template-background-clear-form';

/**
 * Faixa de envio e remoção da arte de fundo (JPEG/PNG/WebP), posicionada entre
 * a barra de blocos e o palco ao vivo (FASE 148 · ADR-547).
 *
 * Os controles associam-se aos `<form>` irmãos via atributo HTML5 `form="..."`,
 * evitando `<form>` aninhado dentro do formulário de layout e mantendo
 * compatibilidade total sem JavaScript.
 */
export function BackgroundAssetPanel({
  model,
  uploadState,
  isUploading,
  clearState,
}: {
  model: EditorModel;
  uploadState: CertificateTemplateActionState | null;
  isUploading: boolean;
  clearState: CertificateTemplateActionState | null;
}) {
  return (
    <section
      className="space-y-2.5 rounded-lg border border-border bg-card p-4"
      data-testid="template-background"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <ImageIcon className="size-4 text-brand" aria-hidden />
          Arte de fundo
        </h2>
        {model.backgroundBytes > 0 ? (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">
              Arte atual: {Math.round(model.backgroundBytes / 1024)} KB
            </span>
            <button
              type="submit"
              form={BACKGROUND_CLEAR_FORM_ID}
              data-testid="background-clear"
              className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 font-medium text-destructive transition hover:bg-destructive/10"
            >
              <Trash2 className="size-3.5" aria-hidden />
              Remover arte
            </button>
          </div>
        ) : null}
      </div>

      {model.templateId ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="file"
              name="background"
              form={BACKGROUND_UPLOAD_FORM_ID}
              accept="image/jpeg,image/png,image/webp"
              required
              aria-label="Arquivo da arte de fundo (JPEG, PNG ou WebP)"
              data-testid="background-file"
              className="block max-w-md flex-1 text-xs file:mr-2 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-primary-foreground"
            />
            <button
              type="submit"
              form={BACKGROUND_UPLOAD_FORM_ID}
              disabled={isUploading}
              data-testid="background-submit"
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-accent disabled:opacity-60"
            >
              {isUploading ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <Upload className="size-3.5" aria-hidden />
              )}
              {isUploading ? 'Enviando…' : 'Aplicar arte'}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Aceita <strong>PNG, WebP ou JPEG em RGB</strong> (mínimo 150 dpi; recomendado 3508 × 2480 px para A4
            paisagem). Arquivos PNG/WebP (como exportados do Canva) são convertidos automaticamente para JPEG RGB;
            CMYK e JPEG progressivo são recusados. Até 20 MB.
          </p>

          {[
            { id: 'envio', feedback: uploadState },
            { id: 'remocao', feedback: clearState },
          ].map(({ id, feedback }) =>
            feedback ? (
              <p
                key={id}
                role={feedback.ok ? 'status' : 'alert'}
                data-testid={feedback.ok ? 'background-ok' : 'background-error'}
                className={`text-xs ${feedback.ok ? 'text-success-strong' : 'text-destructive'}`}
              >
                {feedback.message}
                {feedback.details?.length ? ` ${feedback.details.join(' ')}` : ''}
              </p>
            ) : null,
          )}
        </div>
      ) : (
        <p
          className="rounded-md border border-border bg-surface-low p-3 text-xs text-muted-foreground"
          data-testid="background-needs-save"
        >
          Salve o modelo primeiro para enviar a arte de fundo.
        </p>
      )}
    </section>
  );
}
