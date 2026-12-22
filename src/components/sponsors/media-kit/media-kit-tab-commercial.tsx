'use client';

import { Plus, Sparkles, Trash2 } from 'lucide-react';

import type { MediaKitContent } from '@/domain/sponsors/media-kit-rules';
import { Button, Field, fieldAria, Input, Textarea } from '@/components/ui';

export function MediaKitTabCommercial({
  commercial,
  primaryColor,
  importablePackagesCount,
  onImportPackages,
  onCommercialChange,
}: {
  commercial: MediaKitContent['commercial'];
  primaryColor: string;
  importablePackagesCount: number;
  onImportPackages: () => void;
  onCommercialChange: (next: MediaKitContent['commercial']) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
          <input
            type="checkbox"
            checked={commercial.showPrices}
            onChange={(e) => onCommercialChange({ ...commercial, showPrices: e.target.checked })}
            className="accent-brand"
          />
          Exibir valores na tabela (desmarque para &ldquo;Sob consulta&rdquo;)
        </label>

        <div className="flex gap-1.5">
          {importablePackagesCount > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onImportPackages}
              data-testid="mediakit-import-tiers"
            >
              <Sparkles className="size-3.5" aria-hidden />
              Importar cotas ({importablePackagesCount})
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              onCommercialChange({
                ...commercial,
                packages: [
                  ...commercial.packages,
                  {
                    name: 'Novo pacote',
                    badgeColor: primaryColor,
                    priceLabel: 'Sob consulta',
                    slotsLabel: '2 vagas',
                    deliverables: ['Exposição da marca na página oficial'],
                    highlighted: false,
                  },
                ],
              })
            }
          >
            <Plus className="size-3.5" aria-hidden />
            Adicionar
          </Button>
        </div>
      </div>

      {commercial.packages.map((pkg, idx) => (
        <div key={idx} className="space-y-2 rounded-lg border border-border p-3">
          <div className="flex items-center gap-2">
            <Input
              aria-label={`Nome da cota ${idx + 1}`}
              placeholder="Nome da cota / formato"
              value={pkg.name}
              onChange={(e) => {
                const next = [...commercial.packages];
                next[idx] = { ...pkg, name: e.target.value };
                onCommercialChange({ ...commercial, packages: next });
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label="Remover cota"
              onClick={() =>
                onCommercialChange({
                  ...commercial,
                  packages: commercial.packages.filter((_, i) => i !== idx),
                })
              }
            >
              <Trash2 className="size-3.5" aria-hidden />
            </Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              aria-label={`Valor da cota ${idx + 1}`}
              placeholder="Valor (ex.: R$ 10.000)"
              value={pkg.priceLabel}
              onChange={(e) => {
                const next = [...commercial.packages];
                next[idx] = { ...pkg, priceLabel: e.target.value };
                onCommercialChange({ ...commercial, packages: next });
              }}
            />
            <Input
              aria-label={`Vagas da cota ${idx + 1}`}
              placeholder="Vagas (ex.: 2 vagas)"
              value={pkg.slotsLabel}
              onChange={(e) => {
                const next = [...commercial.packages];
                next[idx] = { ...pkg, slotsLabel: e.target.value };
                onCommercialChange({ ...commercial, packages: next });
              }}
            />
          </div>
          <Textarea
            rows={3}
            aria-label={`Entregas da cota ${idx + 1}`}
              placeholder="Uma entrega por linha"
            value={pkg.deliverables.join('\n')}
            onChange={(e) => {
              const next = [...commercial.packages];
              next[idx] = {
                ...pkg,
                deliverables: e.target.value
                  .split('\n')
                  .map((l) => l.trim())
                  .filter(Boolean),
              };
              onCommercialChange({ ...commercial, packages: next });
            }}
          />
        </div>
      ))}

      <Field name="mk-currency-note" label="Observação comercial">
        <Input {...fieldAria('mk-currency-note')}
          value={commercial.currencyNote}
          onChange={(e) => onCommercialChange({ ...commercial, currencyNote: e.target.value })}
        />
      </Field>
    </div>
  );
}
