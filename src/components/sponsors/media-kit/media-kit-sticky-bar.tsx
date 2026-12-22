'use client';

import { Loader2, RotateCcw, Save } from 'lucide-react';

import type { MediaKitSaveState } from '@/domain/sponsors/media-kit-editor-rules';
import { Button } from '@/components/ui';

export function MediaKitStickyBar({
  saveState,
  isPublished,
  isSaving,
  onTogglePublish,
  onDiscard,
}: {
  saveState: MediaKitSaveState;
  isPublished: boolean;
  isSaving: boolean;
  onTogglePublish: (checked: boolean) => void;
  onDiscard: () => void;
}) {
  return (
    <div
      data-testid="mediakit-sticky-save-bar"
      data-sticky-submit
      data-dirty={saveState.isDirty ? 'true' : 'false'}
      className={`sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 lg:bottom-3 mt-4 rounded-xl border p-3 shadow-md backdrop-blur-sm transition ${
        saveState.isDirty
          ? 'border-warning/60 bg-card/95 ring-1 ring-warning/20'
          : 'border-border bg-card/95'
      }`}
    >
      <div className="flex flex-col gap-2.5">
        <p
          data-testid="mediakit-save-hint"
          className={`text-xs font-medium ${
            saveState.isDirty ? 'text-warning-strong' : 'text-muted-foreground'
          }`}
        >
          {saveState.statusHint}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(event) => onTogglePublish(event.target.checked)}
              className="accent-brand"
              data-testid="mediakit-publish-toggle"
            />
            Publicar link público
          </label>

          <div className="flex items-center gap-2">
            {saveState.isDirty ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isSaving}
                onClick={onDiscard}
                data-testid="mediakit-discard"
              >
                <RotateCcw className="size-3.5" aria-hidden />
                Descartar
              </Button>
            ) : null}

            <Button
              type="submit"
              size="sm"
              variant={saveState.isDirty ? 'primary' : 'outline'}
              disabled={isSaving}
              data-testid="mediakit-save"
            >
              {isSaving ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <Save className="size-3.5" aria-hidden />
              )}
              {isSaving ? 'Salvando…' : saveState.saveButtonLabel}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
