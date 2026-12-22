'use client';

import { Loader2, Sparkles } from 'lucide-react';

import {
  MEDIA_KIT_BIO_TONES,
  MEDIA_KIT_BIO_TONE_LABELS,
  type MediaKitBioTone,
} from '@/domain/sponsors/media-kit-assist-rules';
import {
  MEDIA_KIT_COLOR_PRESETS,
  MEDIA_KIT_LAYOUTS,
  MEDIA_KIT_LAYOUT_META,
  type MediaKitContent,
  type MediaKitLayout,
} from '@/domain/sponsors/media-kit-rules';
import { MediaKitPeriodNotice } from '@/components/sponsors/media-kit/media-kit-period-notice';
import { Button, Field, fieldAria, Input, Select, Textarea } from '@/components/ui';

export function MediaKitTabProfile({
  layout,
  primaryColor,
  secondaryColor,
  coverImageUrl,
  avatarImageUrl,
  profile,
  eventPeriodLabel,
  libraryImages,
  bioTone,
  bioAssistFeedback,
  isImprovingBio,
  onLayoutChange,
  onPrimaryColorChange,
  onSecondaryColorChange,
  onCoverImageUrlChange,
  onAvatarImageUrlChange,
  onUpdateProfile,
  onBioToneChange,
  onImproveBio,
}: {
  layout: MediaKitLayout;
  primaryColor: string;
  secondaryColor: string;
  coverImageUrl: string;
  avatarImageUrl: string;
  profile: MediaKitContent['profile'];
  /** A data ATUAL do evento, para comparar com a que está escrita no kit. */
  eventPeriodLabel: string;
  libraryImages: { url: string; fileName: string }[];
  bioTone: MediaKitBioTone;
  bioAssistFeedback: string | null;
  isImprovingBio: boolean;
  onLayoutChange: (layout: MediaKitLayout) => void;
  onPrimaryColorChange: (value: string) => void;
  onSecondaryColorChange: (value: string) => void;
  onCoverImageUrlChange: (value: string) => void;
  onAvatarImageUrlChange: (value: string) => void;
  onUpdateProfile: <K extends keyof MediaKitContent['profile']>(
    key: K,
    value: MediaKitContent['profile'][K],
  ) => void;
  onBioToneChange: (tone: MediaKitBioTone) => void;
  onImproveBio: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Template de layout
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          {MEDIA_KIT_LAYOUTS.map((option) => (
            <button
              key={option}
              type="button"
              data-testid={`mediakit-layout-${option.toLowerCase()}`}
              onClick={() => onLayoutChange(option)}
              className={`rounded-lg border p-2.5 text-left transition ${
                layout === option
                  ? 'border-brand bg-primary-soft/40'
                  : 'border-border bg-background hover:bg-muted/40'
              }`}
            >
              <p className="text-xs font-semibold text-foreground">
                {MEDIA_KIT_LAYOUT_META[option].label}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {MEDIA_KIT_LAYOUT_META[option].description}
              </p>
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-foreground">Cor primária</p>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={primaryColor}
              onChange={(e) => onPrimaryColorChange(e.target.value)}
              aria-label="Cor primária"
              className="size-9 cursor-pointer rounded border border-border bg-transparent"
            />
            <Input
              aria-label="Código da cor primária"
              value={primaryColor}
              onChange={(e) => onPrimaryColorChange(e.target.value)}
              className="h-9"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {MEDIA_KIT_COLOR_PRESETS.primary.map((preset) => (
              <button
                key={preset.id}
                type="button"
                title={preset.label}
                aria-label={`Usar ${preset.label} como cor primária`}
                onClick={() => onPrimaryColorChange(preset.value)}
                className="size-6 rounded-full border border-border"
                style={{ backgroundColor: preset.value }}
              />
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-foreground">Cor secundária</p>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={secondaryColor}
              onChange={(e) => onSecondaryColorChange(e.target.value)}
              aria-label="Cor secundária"
              className="size-9 cursor-pointer rounded border border-border bg-transparent"
            />
            <Input
              aria-label="Código da cor secundária"
              value={secondaryColor}
              onChange={(e) => onSecondaryColorChange(e.target.value)}
              className="h-9"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {MEDIA_KIT_COLOR_PRESETS.secondary.map((preset) => (
              <button
                key={preset.id}
                type="button"
                title={preset.label}
                aria-label={`Usar ${preset.label} como cor secundária`}
                onClick={() => onSecondaryColorChange(preset.value)}
                className="size-6 rounded-full border border-border"
                style={{ backgroundColor: preset.value }}
              />
            ))}
          </div>
        </div>
      </div>

      <Field name="mk-brandName" label="Nome do evento / marca">
        <Input {...fieldAria('mk-brandName')}
          value={profile.brandName}
          onChange={(e) => onUpdateProfile('brandName', e.target.value)}
          data-testid="mediakit-brand-name"
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="mk-niche" label="Nicho / Área de atuação">
          <Input {...fieldAria('mk-niche')}
            value={profile.niche}
            onChange={(e) => onUpdateProfile('niche', e.target.value)}
          />
        </Field>
        <Field name="mk-location" label="Localização">
          <Input {...fieldAria('mk-location')}
            value={profile.location}
            onChange={(e) => onUpdateProfile('location', e.target.value)}
          />
        </Field>
      </div>

      <Field name="mk-period" label="Período / Datas">
        <Input {...fieldAria('mk-period')}
          value={profile.eventPeriodLabel}
          onChange={(e) => onUpdateProfile('eventPeriodLabel', e.target.value)}
        />
      </Field>
      <MediaKitPeriodNotice
        written={profile.eventPeriodLabel}
        current={eventPeriodLabel}
        onUseCurrent={(value) => onUpdateProfile('eventPeriodLabel', value)}
      />

      <div className="space-y-2">
        <Field name="mk-bio" label="Apresentação / Bio curta">
          <Textarea {...fieldAria('mk-bio')}
            rows={4}
            value={profile.bio}
            onChange={(e) => onUpdateProfile('bio', e.target.value)}
            data-testid="mediakit-bio"
          />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Tom do assistente de texto"
            value={bioTone}
            onChange={(e) => onBioToneChange(e.target.value as MediaKitBioTone)}
            className="h-8 w-auto text-xs"
          >
            {MEDIA_KIT_BIO_TONES.map((tone) => (
              <option key={tone} value={tone}>
                {MEDIA_KIT_BIO_TONE_LABELS[tone]}
              </option>
            ))}
          </Select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isImprovingBio}
            onClick={onImproveBio}
            data-testid="mediakit-improve-bio"
          >
            {isImprovingBio ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Sparkles className="size-3.5" aria-hidden />
            )}
            {isImprovingBio ? 'Aprimorando…' : 'Melhorar texto'}
          </Button>
        </div>
        {bioAssistFeedback ? (
          <p
            className="text-xs text-muted-foreground"
            role="status"
            data-testid="mediakit-improve-bio-feedback"
          >
            {bioAssistFeedback}
          </p>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="mk-cover" label="URL do banner de capa (16:9)">
          <Input {...fieldAria('mk-cover')}
            value={coverImageUrl}
            onChange={(e) => onCoverImageUrlChange(e.target.value)}
            placeholder="https://… ou selecione do acervo"
          />
        </Field>
        <Field name="mk-avatar" label="URL do logotipo / avatar (1:1)">
          <Input {...fieldAria('mk-avatar')}
            value={avatarImageUrl}
            onChange={(e) => onAvatarImageUrlChange(e.target.value)}
            placeholder="https://… ou selecione do acervo"
          />
        </Field>
      </div>

      {libraryImages.length > 0 ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <Select
            aria-label="Escolher capa do acervo"
            value=""
            onChange={(e) => {
              if (e.target.value) onCoverImageUrlChange(e.target.value);
            }}
          >
            <option value="">Usar imagem do acervo na capa…</option>
            {libraryImages.map((img) => (
              <option key={`cov-${img.url}`} value={img.url}>
                {img.fileName}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Escolher logotipo do acervo"
            value=""
            onChange={(e) => {
              if (e.target.value) onAvatarImageUrlChange(e.target.value);
            }}
          >
            <option value="">Usar imagem do acervo no logo…</option>
            {libraryImages.map((img) => (
              <option key={`av-${img.url}`} value={img.url}>
                {img.fileName}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
    </div>
  );
}
