'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Crop, RotateCcw, X, ZoomIn } from 'lucide-react';

import type { RecommendedImageSpec } from '@/domain/events/image-rules';
import { Button } from '@/components/ui';

/**
 * Ferramenta leve de recorte e zoom pré-upload (100% HTML5 Canvas, zero
 * dependências externas).
 *
 * Permite arrastar a imagem dentro da moldura na proporção recomendada
 * (`16:9` para capa, `1:1` para logotipo, `2:1` para patrocinador), ajustar o
 * zoom (`100%`–`300%`) e gerar um arquivo já enquadrado nas dimensões ideais
 * antes de enviar ao storage (onde o servidor converte para WebP).
 */
export function ImageCropDialog({
  file,
  title,
  spec,
  onApply,
  onClose,
}: {
  file: File;
  title: string;
  spec: RecommendedImageSpec;
  onApply: (croppedFile: File, previewUrl: string) => void;
  onClose: () => void;
}) {
  const objectUrl = useMemo(() => URL.createObjectURL(file), [file]);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [fitMode, setFitMode] = useState<'cover' | 'contain'>('cover');
  const [processing, setProcessing] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{
    pointerId: number;
    clientX: number;
    clientY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    return () => URL.revokeObjectURL(objectUrl);
  }, [objectUrl]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function resetFraming() {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragStartRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setOffset({
      x: drag.originX + (event.clientX - drag.clientX),
      y: drag.originY + (event.clientY - drag.clientY),
    });
  }

  function handlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (dragStartRef.current?.pointerId === event.pointerId) {
      dragStartRef.current = null;
    }
  }

  async function handleApplyCrop() {
    if (!objectUrl || !naturalSize || !stageRef.current) return;
    setProcessing(true);

    try {
      const img = new Image();
      img.src = objectUrl;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Falha ao carregar a imagem para recorte.'));
      });

      const stageRect = stageRef.current.getBoundingClientRect();
      const stageW = Math.max(1, stageRect.width);
      const stageH = Math.max(1, stageRect.height);

      const scaleX = spec.width / stageW;
      const scaleY = spec.height / stageH;

      const baseScale =
        fitMode === 'cover'
          ? Math.max(stageW / naturalSize.w, stageH / naturalSize.h)
          : Math.min(stageW / naturalSize.w, stageH / naturalSize.h);

      const drawW = naturalSize.w * baseScale * zoom * scaleX;
      const drawH = naturalSize.h * baseScale * zoom * scaleY;
      const drawX = (spec.width - drawW) / 2 + offset.x * scaleX;
      const drawY = (spec.height - drawH) / 2 + offset.y * scaleY;

      const canvas = document.createElement('canvas');
      canvas.width = spec.width;
      canvas.height = spec.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Mantém transparência em PNG quando o usuário escolhe "Encaixar" em logotipos.
      const outputMime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
      if (outputMime === 'image/jpeg') {
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, spec.width, spec.height);
      }

      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, outputMime, outputMime === 'image/jpeg' ? 0.92 : undefined),
      );
      if (!blob) return;

      const ext = outputMime === 'image/jpeg' ? 'jpg' : 'png';
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'imagem';
      const croppedFile = new File([blob], `${baseName}-recortada.${ext}`, {
        type: outputMime,
      });
      const previewUrl = URL.createObjectURL(blob);
      onApply(croppedFile, previewUrl);
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="crop-dialog-title"
      data-testid="image-crop-dialog"
    >
      <div className="w-full max-w-xl space-y-4 rounded-xl border border-border bg-card p-5 shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h3 id="crop-dialog-title" className="flex items-center gap-2 text-base font-semibold">
              <Crop className="size-4 text-brand" aria-hidden />
              Recortar e ajustar — {title}
            </h3>
            <p className="text-xs text-muted-foreground">
              Arraste a imagem para enquadrar · saída em{' '}
              <strong className="text-foreground">
                {spec.width} × {spec.height} px ({spec.ratioLabel})
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar recorte"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          // A largura sai da altura máxima (18rem): com `w-full` + `max-h`, o quadro de 1:1 ou
          // 3:4 ficava mais largo que a proporção, e o recorte saía ESTICADO.
          style={{ aspectRatio: String(spec.aspectRatio), width: `min(100%, ${18 * spec.aspectRatio}rem)` }}
          className="relative mx-auto cursor-grab overflow-hidden rounded-lg border-2 border-brand/60 bg-surface-low select-none touch-none active:cursor-grabbing"
          data-testid="image-crop-stage"
        >
          {objectUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={objectUrl}
              alt="Prévia do recorte"
              draggable={false}
              onLoad={(event) => {
                setNaturalSize({
                  w: event.currentTarget.naturalWidth,
                  h: event.currentTarget.naturalHeight,
                });
              }}
              className={`pointer-events-none size-full ${
                fitMode === 'cover' ? 'object-cover' : 'object-contain'
              }`}
              style={{
                transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
                transformOrigin: 'center center',
              }}
            />
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex flex-1 items-center gap-2 text-xs text-muted-foreground">
            <ZoomIn className="size-3.5 shrink-0" aria-hidden />
            <span>Zoom</span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
              className="w-full accent-brand"
              data-testid="image-crop-zoom"
            />
            <span className="w-10 text-right tabular-nums text-foreground">
              {Math.round(zoom * 100)}%
            </span>
          </label>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={fitMode === 'cover' ? 'primary' : 'outline'}
              onClick={() => {
                setFitMode('cover');
                resetFraming();
              }}
            >
              Preencher
            </Button>
            <Button
              type="button"
              size="sm"
              variant={fitMode === 'contain' ? 'primary' : 'outline'}
              onClick={() => {
                setFitMode('contain');
                resetFraming();
              }}
            >
              Encaixar
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={resetFraming}
              title="Resetar enquadramento"
            >
              <RotateCcw className="size-3.5" aria-hidden />
            </Button>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" size="sm" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={processing || !naturalSize}
            onClick={handleApplyCrop}
            data-testid="image-crop-apply"
          >
            <Crop className="size-3.5" aria-hidden />
            {processing ? 'Aplicando…' : 'Aplicar recorte'}
          </Button>
        </div>
      </div>
    </div>
  );
}
