'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { AlertCircle, CheckCircle2, Loader2, RotateCcw, Save } from 'lucide-react';

import type { CertificateTemplateActionState } from '@/app/actions/certificate-actions';
import type { BackgroundUploadNotice } from '@/domain/certificates/background-upload-rules';
import { MAX_LAYOUT_ELEMENTS } from '@/domain/certificates/certificate-layout-rules';
import { useIsInteractive } from '@/hooks/use-is-interactive';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import {
  BACKGROUND_CLEAR_FORM_ID,
  BACKGROUND_UPLOAD_FORM_ID,
  BackgroundAssetPanel,
} from '@/components/admin/certificate-template/background-asset-panel';
import { TemplateElementsFieldset } from '@/components/admin/certificate-template/elements-fieldset';
import { TemplateIdentityBar } from '@/components/admin/certificate-template/template-identity-bar';
import { TemplateWorkbench } from '@/components/admin/certificate-template/template-workbench';
import { useBackgroundUpload } from '@/components/admin/certificate-template/use-background-upload';
import { useTemplateStudio } from '@/components/admin/certificate-template/use-template-studio';
import {
  emptyElement,
  type EditorElement,
  type EditorModel,
} from '@/components/admin/certificate-template/types';

export type { EditorElement, EditorModel };

function SubmitButton({ label, testId }: { label: string; testId: string }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      data-testid={testId}
      className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
    >
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
      {pending ? 'Salvando…' : label}
    </button>
  );
}

export interface TemplateEditorProps {
  tenantSlug: string;
  model: EditorModel;
  eventTitle: string | null;
  kinds: { value: string; label: string }[];
  saveAction: (
    prev: CertificateTemplateActionState | null,
    formData: FormData,
  ) => Promise<CertificateTemplateActionState>;
  previewAction: (
    prev: CertificateTemplateActionState | null,
    formData: FormData,
  ) => Promise<CertificateTemplateActionState>;
  /** Resultado do envio da arte sem JavaScript, trazido pela URL. */
  uploadNotice?: BackgroundUploadNotice | null;
  clearBackgroundAction: (
    prev: CertificateTemplateActionState | null,
    formData: FormData,
  ) => Promise<CertificateTemplateActionState>;
}

/**
 * Orquestrador do estúdio visual do certificado (FASE 148 · ADR-547):
 * botão único de salvar no topo, Arte de fundo logo abaixo da barra de blocos
 * (via `<form>` irmão HTML5) e Atualizar prévia no cabeçalho do Palco ao vivo.
 */
export function CertificateTemplateEditor({
  tenantSlug,
  model,
  eventTitle,
  kinds,
  saveAction,
  previewAction,
  uploadNotice = null,
  clearBackgroundAction,
}: TemplateEditorProps) {
  const interactive = useIsInteractive();
  const studio = useTemplateStudio(model.elements, model.page);
  const { elements, selected, setSelected, update, addElement, removeElement } = studio;

  const [saveState, saveFormAction] = useActionState<CertificateTemplateActionState | null, FormData>(
    saveAction,
    null,
  );
  const isDirty = !saveState?.ok && JSON.stringify(elements) !== JSON.stringify(model.elements);
  useUnsavedChanges(isDirty);

  const [previewState, previewFormAction] = useActionState<CertificateTemplateActionState | null, FormData>(
    previewAction,
    null,
  );
  const upload = useBackgroundUpload({
    tenantSlug,
    templateId: model.templateId,
    eventId: model.eventId,
    notice: uploadNotice,
  });
  const [clearState, clearFormAction] = useActionState<CertificateTemplateActionState | null, FormData>(
    clearBackgroundAction,
    null,
  );

  const serverPreview = typeof previewState?.data?.previewSvg === 'string' ? previewState.data.previewSvg : null;
  const serverPreviewWorst =
    typeof previewState?.data?.previewWorstSvg === 'string' ? previewState.data.previewWorstSvg : null;
  const previewFull = serverPreview ?? model.previewSvg;
  const previewWorst = serverPreviewWorst ?? model.previewWorstSvg;

  const hasCorpoVariable = elements.some(
    (element) => element.kind === 'VARIABLE' && element.variable === 'corpo',
  );

  const rowCount = interactive ? Math.min(Math.max(elements.length + 1, 8), MAX_LAYOUT_ELEMENTS) : MAX_LAYOUT_ELEMENTS;
  const rows = Array.from({ length: rowCount }, (_, index) => elements[index] ?? emptyElement(index));

  return (
    <div className="space-y-6" data-testid="template-editor">
      {model.templateId ? (
        <>
          <form
            id={BACKGROUND_UPLOAD_FORM_ID}
            action={upload.href}
            method="post"
            encType="multipart/form-data"
            onSubmit={upload.onSubmit}
            className="hidden"
          />
          <form id={BACKGROUND_CLEAR_FORM_ID} action={clearFormAction} className="hidden">
            <input type="hidden" name="tenantSlug" value={tenantSlug} />
            <input type="hidden" name="templateId" value={model.templateId} />
            <input type="hidden" name="eventId" value={model.eventId} />
          </form>
        </>
      ) : null}

      {model.backgroundNotice ? (
        <p className="rounded-md border border-warning bg-warning-soft p-3 text-xs text-warning-strong" data-testid="background-notice">
          {model.backgroundNotice}
        </p>
      ) : null}

      {saveState && !saveState.ok ? (
        <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm" data-testid="template-error">
          <p className="flex items-center gap-2 font-medium">
            <AlertCircle className="size-4" aria-hidden /> {saveState.message}
          </p>
          {saveState.details?.length ? (
            <ul className="list-disc space-y-0.5 pl-6 text-xs text-muted-foreground">
              {saveState.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {saveState?.ok ? (
        <p className="flex items-center gap-2 rounded-md border border-success bg-success-soft p-3 text-sm text-success-strong" data-testid="template-saved">
          <CheckCircle2 className="size-4" aria-hidden /> {saveState.message}
        </p>
      ) : null}

      <form id="template-form" action={saveFormAction} className="space-y-6" data-testid="template-form">
        <input type="hidden" name="tenantSlug" value={tenantSlug} />
        {model.templateId ? <input type="hidden" name="templateId" value={model.templateId} /> : null}

        <TemplateIdentityBar
          model={model}
          eventTitle={eventTitle}
          kinds={kinds}
          submitSlot={
            <SubmitButton
              label={model.templateId ? 'Salvar alterações' : 'Criar e salvar modelo'}
              testId="template-submit"
            />
          }
        />

        <TemplateWorkbench
          tenantSlug={tenantSlug}
          model={model}
          elements={elements}
          selected={selected}
          interactive={interactive}
          previewFull={previewFull}
          previewWorst={previewWorst}
          canUndo={studio.canUndo}
          canRedo={studio.canRedo}
          onSelect={setSelected}
          onMove={(index, xMm, yMm) => update(index, { xMm, yMm })}
          onResize={(index, widthMm, heightMm) => update(index, { widthMm, heightMm })}
          onUpdate={update}
          onAddQuickBlock={studio.addQuickBlock}
          onAlignSelected={studio.alignSelected}
          onDuplicateSelected={studio.duplicateSelected}
          onRemoveSelected={() => selected !== null && removeElement(selected)}
          onUndo={studio.undo}
          onRedo={studio.redo}
          backgroundSlot={
            <BackgroundAssetPanel
              model={model}
              uploadState={upload.state}
              isUploading={upload.isUploading}
              clearState={clearState}
            />
          }
          refreshPreviewSlot={
            <button
              type="submit"
              form="template-form"
              formAction={previewFormAction}
              data-testid="template-preview-submit"
              className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-border bg-card px-2.5 text-xs font-medium text-foreground transition hover:bg-surface-low"
            >
              <RotateCcw className="size-3.5" aria-hidden /> Atualizar prévia
            </button>
          }
        />

        <TemplateElementsFieldset
          rows={rows}
          elementsCount={elements.length}
          selected={selected}
          page={model.page}
          interactive={interactive}
          hasCorpoVariable={hasCorpoVariable}
          onSelect={setSelected}
          onUpdate={update}
          onAddElement={addElement}
          onRemoveSelected={() => selected !== null && removeElement(selected)}
        />
      </form>
    </div>
  );
}
