'use client';

import { useEffect } from 'react';
import { ArrowLeft, FileText, Presentation, Printer } from 'lucide-react';

import type { MediaKitPdfFormat } from '@/domain/sponsors/media-kit-rules';
import { AppLink, Button } from '@/components/ui';

/**
 * Barra flutuante de impressão/PDF fiel à prévia (`.print:hidden`).
 *
 * Permite ao organizador ou patrocinador salvar o `<MediaKitPreview />` exato
 * como PDF pelo motor do navegador com cores, capa, logo, gradientes e QR Code.
 */
export function MediaKitPrintControls({
  format,
  backHref,
  a4Href,
  presentationHref,
  autoPrint,
}: {
  format: MediaKitPdfFormat;
  backHref: string;
  a4Href: string;
  presentationHref: string;
  autoPrint: boolean;
}) {
  useEffect(() => {
    if (!autoPrint) return;
    const timer = window.setTimeout(() => {
      window.print();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [autoPrint]);

  return (
    <div
      className="print:hidden sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur"
      data-testid="mediakit-print-toolbar"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <AppLink
            href={backHref}
            className="inline-flex min-h-6 items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Voltar ao Mídia Kit
          </AppLink>
          <span className="text-xs text-muted-foreground">
            Dica: na janela de impressão, escolha <strong>Salvar como PDF</strong> e ative{' '}
            <strong>Gráficos de segundo plano</strong> para manter cores e capa.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AppLink
            href={a4Href}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
              format === 'a4'
                ? 'border-brand bg-primary-soft/50 text-foreground'
                : 'border-border bg-background text-muted-foreground hover:bg-muted'
            }`}
          >
            <FileText className="size-3.5" aria-hidden />
            A4 Retrato
          </AppLink>

          <AppLink
            href={presentationHref}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
              format === 'presentation'
                ? 'border-brand bg-primary-soft/50 text-foreground'
                : 'border-border bg-background text-muted-foreground hover:bg-muted'
            }`}
          >
            <Presentation className="size-3.5" aria-hidden />
            16:9 Paisagem
          </AppLink>

          <Button
            type="button"
            size="sm"
            onClick={() => window.print()}
            data-testid="mediakit-print-trigger"
          >
            <Printer className="size-3.5" aria-hidden />
            Salvar como PDF / Imprimir
          </Button>
        </div>
      </div>
    </div>
  );
}
