'use client';

import { ExternalLink, Eye, FileText, Presentation } from 'lucide-react';

import type { MediaKitSaveState } from '@/domain/sponsors/media-kit-editor-rules';
import { AppLink, Badge, CopyButton } from '@/components/ui';
import { pluralWordPt } from '@/domain/shared/text-rules';

export function MediaKitTopBar({
  saveState,
  savedIsPublished,
  viewCount,
  inquiriesCount,
  publicUrl,
  publicPath,
  pdfA4Href,
  pdfDeckHref,
}: {
  saveState: MediaKitSaveState;
  savedIsPublished: boolean;
  viewCount: number;
  inquiriesCount: number;
  publicUrl: string;
  publicPath: string;
  pdfA4Href: string;
  pdfDeckHref: string;
}) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4"
      data-testid="mediakit-top-bar"
    >
      <div className="flex flex-wrap items-center gap-3">
        <Badge
          tone={saveState.savedStatusTone}
          size="sm"
          withDot
          data-testid="mediakit-saved-status"
        >
          {saveState.savedStatusLabel}
        </Badge>

        {saveState.pendingBadgeLabel ? (
          <Badge tone="warning" size="sm" withDot data-testid="mediakit-dirty-badge">
            {saveState.pendingBadgeLabel}
          </Badge>
        ) : null}

        <span
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
          data-testid="mediakit-view-count"
          data-views={String(viewCount)}
        >
          <Eye className="size-3.5" aria-hidden />
          <strong className="text-foreground tabular-nums">{viewCount}</strong>{' '}
          {pluralWordPt(viewCount, 'visualização', 'visualizações')}
        </span>
        <span className="text-xs text-muted-foreground">
          <strong className="text-foreground tabular-nums">{inquiriesCount}</strong>{' '}
          {pluralWordPt(inquiriesCount, 'proposta recebida', 'propostas recebidas')}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <CopyButton value={publicUrl} label="Copiar link" />

        <AppLink
          href={publicPath}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="mediakit-open-public"
          title={
            savedIsPublished
              ? 'Abre a página pública do Mídia Kit em nova aba'
              : 'O link público ainda está em rascunho — publique e salve para liberar a visitantes'
          }
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
        >
          <ExternalLink className="size-3.5" aria-hidden />
          {savedIsPublished ? 'Abrir página' : 'Abrir página (rascunho)'}
        </AppLink>

        <span className="hidden h-4 w-px bg-border sm:inline-block" aria-hidden />

        <AppLink
          href={pdfA4Href}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="mediakit-export-pdf-a4"
          title="Abre a visão fiel da prévia em A4 retrato pronta para Salvar como PDF"
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
        >
          <FileText className="size-3.5" aria-hidden />
          PDF (A4)
        </AppLink>

        <AppLink
          href={pdfDeckHref}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="mediakit-export-pdf-deck"
          title="Abre a visão fiel da prévia em Apresentação 16:9 pronta para Salvar como PDF"
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
        >
          <Presentation className="size-3.5" aria-hidden />
          PDF (16:9)
        </AppLink>
      </div>
    </div>
  );
}
