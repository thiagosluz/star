'use client';

import { Plus, Trash2 } from 'lucide-react';

import {
  MEDIA_KIT_SOCIAL_LABELS,
  MEDIA_KIT_SOCIAL_PLATFORMS,
  type MediaKitContent,
  type MediaKitSocialItem,
  type MediaKitSocialPlatform,
} from '@/domain/sponsors/media-kit-rules';
import { Button, Field, fieldAria, Input, Select } from '@/components/ui';

export function MediaKitTabMetrics({
  metrics,
  socials,
  onUpdateMetrics,
  onSocialsChange,
}: {
  metrics: MediaKitContent['metrics'];
  socials: MediaKitSocialItem[];
  onUpdateMetrics: <K extends keyof MediaKitContent['metrics']>(
    key: K,
    value: MediaKitContent['metrics'][K],
  ) => void;
  onSocialsChange: (next: MediaKitSocialItem[]) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="mk-audience" label="Público esperado">
          <Input {...fieldAria('mk-audience')}
            type="number"
            min={0}
            value={metrics.expectedAudience}
            onChange={(e) => onUpdateMetrics('expectedAudience', Number(e.target.value) || 0)}
            data-testid="mediakit-expected-audience"
          />
        </Field>
        <Field name="mk-reach" label="Alcance médio (impressões)">
          <Input {...fieldAria('mk-reach')}
            type="number"
            min={0}
            value={metrics.averageReach}
            onChange={(e) => onUpdateMetrics('averageReach', Number(e.target.value) || 0)}
          />
        </Field>
        <Field name="mk-engagement" label="Taxa de engajamento (%)">
          <Input {...fieldAria('mk-engagement')}
            type="number"
            min={0}
            max={100}
            step={0.1}
            value={metrics.engagementRate}
            onChange={(e) => onUpdateMetrics('engagementRate', Number(e.target.value) || 0)}
          />
        </Field>
        <Field name="mk-hours" label="Horas de conteúdo">
          <Input {...fieldAria('mk-hours')}
            type="number"
            min={0}
            value={metrics.contentHours}
            onChange={(e) => onUpdateMetrics('contentHours', Number(e.target.value) || 0)}
          />
        </Field>
        <Field name="mk-editions" label="Edição nº">
          <Input {...fieldAria('mk-editions')}
            type="number"
            min={1}
            value={metrics.pastEditions}
            onChange={(e) => onUpdateMetrics('pastEditions', Number(e.target.value) || 1)}
          />
        </Field>
      </div>

      <Field name="mk-highlight" label="Destaque adicional (opcional)">
        <Input {...fieldAria('mk-highlight')}
          value={metrics.customHighlight}
          onChange={(e) => onUpdateMetrics('customHighlight', e.target.value)}
          placeholder="Ex.: 92% de satisfação nas últimas 3 edições"
        />
      </Field>

      <div className="space-y-2 border-t border-border pt-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Redes sociais
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              onSocialsChange([
                ...socials,
                { platform: 'instagram', handle: '', url: '', followers: 0 },
              ])
            }
          >
            <Plus className="size-3.5" aria-hidden />
            Adicionar rede
          </Button>
        </div>

        {socials.map((social, idx) => (
          <div key={idx} className="grid gap-2 rounded-lg border border-border p-2.5 sm:grid-cols-2">
            <Select
              aria-label={`Rede social ${idx + 1}`}
              value={social.platform}
              onChange={(e) => {
                const next = [...socials];
                next[idx] = { ...social, platform: e.target.value as MediaKitSocialPlatform };
                onSocialsChange(next);
              }}
            >
              {MEDIA_KIT_SOCIAL_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {MEDIA_KIT_SOCIAL_LABELS[p]}
                </option>
              ))}
            </Select>
            <Input
              aria-label={`Perfil da rede ${idx + 1}`}
              placeholder="@perfil"
              value={social.handle}
              onChange={(e) => {
                const next = [...socials];
                next[idx] = { ...social, handle: e.target.value };
                onSocialsChange(next);
              }}
            />
            <Input
              aria-label={`Endereço da rede ${idx + 1}`}
              placeholder="https://…"
              value={social.url}
              onChange={(e) => {
                const next = [...socials];
                next[idx] = { ...social, url: e.target.value };
                onSocialsChange(next);
              }}
            />
            <div className="flex items-center gap-1.5">
              <Input
                type="number"
                min={0}
                aria-label={`Seguidores da rede ${idx + 1}`}
              placeholder="Seguidores"
                value={social.followers}
                onChange={(e) => {
                  const next = [...socials];
                  next[idx] = { ...social, followers: Number(e.target.value) || 0 };
                  onSocialsChange(next);
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label="Remover rede"
                onClick={() => onSocialsChange(socials.filter((_, i) => i !== idx))}
              >
                <Trash2 className="size-3.5" aria-hidden />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
