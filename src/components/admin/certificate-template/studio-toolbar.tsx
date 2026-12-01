'use client';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  UI — Controle compacto "+ Adicionar bloco ▾" + Desfazer/Refazer (FASE 148)
 *
 *  Acoplado ao cabeçalho do Palco ao vivo para eliminar o card avulso acima do
 *  palco e reduzir a carga cognitiva, mantendo os 6 atalhos pré-formatados a
 *  1 clique dentro do menu suspenso.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus, Redo2, Undo2 } from 'lucide-react';

import { MAX_LAYOUT_ELEMENTS } from '@/domain/certificates/certificate-layout-rules';
import {
  STUDIO_QUICK_BLOCKS,
  type StudioQuickBlockId,
} from '@/domain/certificates/certificate-studio-rules';
import { Button } from '@/components/ui';

export function StudioToolbar({
  elementsCount,
  canUndo,
  canRedo,
  onAddQuickBlock,
  onUndo,
  onRedo,
}: {
  elementsCount: number;
  canUndo: boolean;
  canRedo: boolean;
  onAddQuickBlock: (blockId: StudioQuickBlockId) => void;
  onUndo: () => void;
  onRedo: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const limitReached = elementsCount >= MAX_LAYOUT_ELEMENTS;

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="studio-toolbar">
      <div className="relative" ref={menuRef}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={limitReached}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
          data-testid="studio-add-menu-trigger"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          Adicionar bloco
          <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
        </Button>

        {menuOpen ? (
          <div
            role="menu"
            aria-label="Escolher tipo de bloco"
            data-testid="studio-add-menu"
            className="absolute left-0 top-full z-30 mt-1.5 w-64 rounded-md border border-border bg-card p-1.5 shadow-lg"
          >
            {STUDIO_QUICK_BLOCKS.map((block) => (
              <button
                key={block.id}
                type="button"
                role="menuitem"
                disabled={limitReached}
                onClick={() => {
                  onAddQuickBlock(block.id);
                  setMenuOpen(false);
                }}
                data-testid={`studio-add-${block.id}`}
                className="flex w-full flex-col items-start rounded-sm px-2.5 py-2 text-left transition hover:bg-surface-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                  <Plus className="size-3 text-brand" aria-hidden="true" />
                  {block.label}
                </span>
                <span className="text-xs text-muted-foreground">{block.description}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={!canUndo}
        onClick={onUndo}
        title="Desfazer (Ctrl+Z)"
        aria-label="Desfazer"
        data-testid="studio-undo"
      >
        <Undo2 className="size-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Desfazer</span>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={!canRedo}
        onClick={onRedo}
        title="Refazer (Ctrl+Y)"
        aria-label="Refazer"
        data-testid="studio-redo"
      >
        <Redo2 className="size-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Refazer</span>
      </Button>
    </div>
  );
}
