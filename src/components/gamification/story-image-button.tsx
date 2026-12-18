'use client';

import { useState } from 'react';
import { Download, ImageIcon } from 'lucide-react';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  IMAGEM PARA STORY (Cartas · Fase 4)
 *
 *  A carta compartilhada vira uma imagem 9:16 (`…/carta/[token]/story`). No celular,
 *  o botão abre a folha de compartilhar do sistema COM o arquivo — dali vai direto
 *  para o story do Instagram ou para o WhatsApp. No computador, onde a folha não
 *  aceita arquivo, a imagem é baixada.
 *
 *  A imagem sai do LINK, não do álbum: o que ela mostra é exatamente o que o link
 *  mostra (nome pela régua pública), e revogar o link apaga a imagem também.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

export function storyImageUrl(shareUrl: string): string {
  return `${shareUrl.replace(/\/+$/, '')}/story`;
}

type Status = 'idle' | 'working' | 'shared' | 'downloaded' | 'failed';

export function StoryImageButton({ shareUrl, text }: { shareUrl: string; text: string }) {
  const [status, setStatus] = useState<Status>('idle');

  async function onClick() {
    setStatus('working');
    try {
      const response = await fetch(storyImageUrl(shareUrl));
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      const file = new File([blob], 'carta-koveno.png', { type: 'image/png' });

      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text });
          setStatus('shared');
        } catch (error) {
          // Fechar a folha de compartilhar não é erro.
          setStatus(error instanceof DOMException && error.name === 'AbortError' ? 'idle' : 'failed');
        }
        return;
      }

      const href = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.download = 'carta-koveno.png';
      anchor.click();
      URL.revokeObjectURL(href);
      setStatus('downloaded');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => void onClick()}
        disabled={status === 'working'}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium disabled:opacity-60"
        data-testid="share-story"
      >
        {status === 'downloaded' ? (
          <Download className="size-3.5" aria-hidden />
        ) : (
          <ImageIcon className="size-3.5" aria-hidden />
        )}
        {status === 'working' ? 'Preparando a imagem…' : 'Imagem para story'}
      </button>
      <span className="text-xs text-muted-foreground" aria-live="polite" data-testid="share-story-status">
        {status === 'downloaded'
          ? 'Imagem baixada (9:16) — publique no story.'
          : status === 'shared'
            ? 'Imagem enviada.'
            : status === 'failed'
              ? 'Não foi possível gerar a imagem. Tente de novo.'
              : 'A carta em formato de story, com o seu nome como no link.'}
      </span>
    </div>
  );
}
