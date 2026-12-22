'use client';

import { Plus, Trash2 } from 'lucide-react';

import type {
  MediaKitContent,
  MediaKitDemographicItem,
} from '@/domain/sponsors/media-kit-rules';
import { Button, Input } from '@/components/ui';

function DemographicEditorGroup({
  title,
  items,
  onChange,
}: {
  title: string;
  items: MediaKitDemographicItem[];
  onChange: (next: MediaKitDemographicItem[]) => void;
}) {
  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => onChange([...items, { label: 'Novo segmento', percent: 10 }])}
        >
          <Plus className="size-3" aria-hidden />
          Item
        </Button>
      </div>

      {items.map((item, idx) => (
        <div key={idx} className="flex items-center gap-2">
          <Input
            aria-label={`${title}: segmento ${idx + 1}`}
            value={item.label}
            onChange={(e) => {
              const next = [...items];
              next[idx] = { ...item, label: e.target.value };
              onChange(next);
            }}
          />
          <Input
            type="number"
            aria-label={`${title}: percentual do segmento ${idx + 1}`}
            min={0}
            max={100}
            step={1}
            className="w-20"
            value={item.percent}
            onChange={(e) => {
              const next = [...items];
              next[idx] = { ...item, percent: Number(e.target.value) || 0 };
              onChange(next);
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label="Remover item"
            onClick={() => onChange(items.filter((_, i) => i !== idx))}
          >
            <Trash2 className="size-3.5" aria-hidden />
          </Button>
        </div>
      ))}
    </div>
  );
}

export function MediaKitTabDemographics({
  demographics,
  onUpdateGroup,
}: {
  demographics: MediaKitContent['demographics'];
  onUpdateGroup: (
    group: keyof MediaKitContent['demographics'],
    nextList: MediaKitDemographicItem[],
  ) => void;
}) {
  return (
    <div className="space-y-4">
      <DemographicEditorGroup
        title="Faixa etária"
        items={demographics.ageGroups}
        onChange={(next) => onUpdateGroup('ageGroups', next)}
      />
      <DemographicEditorGroup
        title="Perfil / Gênero do público"
        items={demographics.audienceSegments}
        onChange={(next) => onUpdateGroup('audienceSegments', next)}
      />
      <DemographicEditorGroup
        title="Principais cidades / regiões"
        items={demographics.topLocations}
        onChange={(next) => onUpdateGroup('topLocations', next)}
      />
    </div>
  );
}
