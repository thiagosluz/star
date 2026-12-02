'use client';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  ADMIN — Painel de Personalização do Verso do Crachá Virtual (FASE 163 · ADR-573)
 *
 *  Layout 2 colunas: formulário à esquerda (estilo, arte, foil, Wi-Fi, recado e
 *  patrocinador) e prévia fiel ao vivo à direita usando o mesmo `<BadgeBackFace />`
 *  exibido ao participante em `/meu-cracha`.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, Loader2, Save, Sparkles } from 'lucide-react';

import type { EventBadgeBackActionState } from '@/app/actions/badge-back-actions';
import type { LandingActionState } from '@/app/actions/landing-actions';
import {
  BADGE_BACK_STYLE_OPTIONS,
  type BadgeBackConfig,
  type BadgeBackStyle,
} from '@/domain/events/badge-back-rules';
import {
  ASSET_RECOMMENDED_DIMENSIONS,
  type RecommendedImageSpec,
} from '@/domain/events/image-rules';
import { BadgeBackFace } from '@/components/credentials/badge-back-face';
import { BadgeBackImageField } from '@/components/admin/badge-back-image-field';
import { Button, Input, Select, Textarea, toast } from '@/components/ui';

export interface BadgeBackSponsorOption {
  id: string;
  name: string;
  logoUrl: string | null;
  tierName: string | null;
}

const BADGE_BACK_ART_SPEC: RecommendedImageSpec = {
  width: 720,
  height: 1080,
  aspectRatio: 2 / 3,
  ratioLabel: '2:3',
  hint: 'Recomendado: 720 × 1080 px (proporção 2:3, retrato do crachá)',
};

export function EventBadgeBackPanel({
  tenantSlug,
  eventId,
  eventTitle,
  tenantName,
  initialConfig,
  sponsors,
  action,
  requestUploadAction,
  confirmUploadAction,
}: {
  tenantSlug: string;
  eventId: string;
  eventTitle: string;
  tenantName: string;
  initialConfig: BadgeBackConfig;
  sponsors: readonly BadgeBackSponsorOption[];
  action: (
    prev: EventBadgeBackActionState | null,
    formData: FormData,
  ) => Promise<EventBadgeBackActionState>;
  requestUploadAction: (
    prev: LandingActionState | null,
    formData: FormData,
  ) => Promise<LandingActionState>;
  confirmUploadAction: (
    prev: LandingActionState | null,
    formData: FormData,
  ) => Promise<LandingActionState>;
}) {
  const router = useRouter();
  const [config, setConfig] = useState<BadgeBackConfig>(initialConfig);
  const [selectedSponsorId, setSelectedSponsorId] = useState<string>('');
  const [state, setState] = useState<EventBadgeBackActionState | null>(null);
  const [isPending, startTransition] = useTransition();

  function updateField<K extends keyof BadgeBackConfig>(key: K, value: BadgeBackConfig[K]) {
    setConfig((prev) => ({ ...prev, [key]: value }));
  }

  function applyRegisteredSponsor(sponsorId: string) {
    setSelectedSponsorId(sponsorId);
    if (!sponsorId) return;
    const found = sponsors.find((item) => item.id === sponsorId);
    if (!found) return;
    setConfig((prev) => ({
      ...prev,
      sponsorLabel: `Oferecimento: ${found.name}`,
      sponsorLogoUrl: found.logoUrl,
    }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    formData.set('tenantSlug', tenantSlug);
    formData.set('eventId', eventId);
    formData.set('enabled', String(config.enabled));
    formData.set('style', config.style);
    formData.set('foilEffect', String(config.foilEffect));
    formData.set('backgroundImageUrl', config.backgroundImageUrl ?? '');
    formData.set('headline', config.headline ?? '');
    formData.set('wifiNetwork', config.wifiNetwork ?? '');
    formData.set('wifiPassword', config.wifiPassword ?? '');
    formData.set('infoNote', config.infoNote ?? '');
    formData.set('sponsorLabel', config.sponsorLabel ?? '');
    formData.set('sponsorLogoUrl', config.sponsorLogoUrl ?? '');

    startTransition(async () => {
      const next = await action(state, formData);
      setState(next);
      if (next.ok) {
        setConfig(next.badgeBack);
        toast.success(next.message);
        router.refresh();
      } else {
        toast.error(next.message);
      }
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]"
      data-testid="event-badge-back-form"
    >
      <div className="space-y-4">
        {/* Interruptor principal */}
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-surface-low/60 p-3.5">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => updateField('enabled', e.target.checked)}
            data-testid="badge-back-enabled"
            className="mt-0.5 accent-brand"
          />
          <span className="space-y-0.5">
            <span className="block text-sm font-medium text-foreground">
              Ativar verso giratório no crachá virtual
            </span>
            <span className="block text-xs text-muted-foreground">
              A frente continua sempre visível ao abrir (QR Code pronto para a portaria). O
              participante toca em &ldquo;Ver verso do crachá&rdquo; para girar.
            </span>
          </span>
        </label>

        {/* Estilo visual */}
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Estilo visual do verso
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            {BADGE_BACK_STYLE_OPTIONS.map((opt) => {
              const selected = config.style === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateField('style', opt.value as BadgeBackStyle)}
                  data-testid={`badge-back-style-${opt.value.toLowerCase()}`}
                  className={`rounded-lg border p-3 text-left transition ${
                    selected
                      ? 'border-brand bg-primary-soft/40'
                      : 'border-border bg-background hover:bg-muted/40'
                  }`}
                >
                  <p className="text-xs font-semibold text-foreground">{opt.label}</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Efeito foil */}
        <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-foreground">
          <input
            type="checkbox"
            checked={config.foilEffect}
            onChange={(e) => updateField('foilEffect', e.target.checked)}
            data-testid="badge-back-foil"
            className="accent-brand"
          />
          <Sparkles className="size-3.5 text-primary" aria-hidden />
          Aplicar brilho metálico sutil (efeito foil das cartas colecionáveis)
        </label>

        {config.style === 'CUSTOM_ART' ? (
          <BadgeBackImageField
            label="Arte de fundo do verso"
            spec={BADGE_BACK_ART_SPEC}
            value={config.backgroundImageUrl}
            tenantSlug={tenantSlug}
            eventId={eventId}
            requestUploadAction={requestUploadAction}
            confirmUploadAction={confirmUploadAction}
            onChange={(url) => updateField('backgroundImageUrl', url)}
            urlTestId="badge-back-bg-url"
            uploadTestId="badge-back-bg-upload"
            previewAspectClass="h-24 w-16"
          />
        ) : null}

        <label className="block space-y-1 text-xs font-medium">
          Título / mensagem de destaque (opcional)
          <Input
            value={config.headline ?? ''}
            maxLength={80}
            onChange={(e) => updateField('headline', e.target.value || null)}
            placeholder="Ex.: Bem-vindo ao Congresso 2026"
            data-testid="badge-back-headline"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1 text-xs font-medium">
            Rede Wi-Fi do evento (opcional)
            <Input
              value={config.wifiNetwork ?? ''}
              maxLength={64}
              onChange={(e) => updateField('wifiNetwork', e.target.value || null)}
              placeholder="Ex.: Koveno-Congresso-5G"
              data-testid="badge-back-wifi-network"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            Senha do Wi-Fi (opcional)
            <Input
              value={config.wifiPassword ?? ''}
              maxLength={64}
              onChange={(e) => updateField('wifiPassword', e.target.value || null)}
              placeholder="Ex.: evento2026"
              data-testid="badge-back-wifi-password"
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs font-medium">
          Informações rápidas (local, secretaria, contato de apoio)
          <Textarea
            rows={2}
            maxLength={240}
            value={config.infoNote ?? ''}
            onChange={(e) => updateField('infoNote', e.target.value || null)}
            placeholder="Ex.: Auditório Principal no Bloco B · Secretaria aberta das 8h às 18h."
            data-testid="badge-back-info-note"
          />
        </label>

        <div className="space-y-3 rounded-lg border border-border/80 bg-background p-3.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Patrocinador / Oferecimento (opcional)
          </p>

          {sponsors.length > 0 ? (
            <label className="block space-y-1 text-xs font-medium">
              Escolher patrocinador já cadastrado no evento
              <Select
                value={selectedSponsorId}
                onChange={(e) => applyRegisteredSponsor(e.target.value)}
                data-testid="badge-back-sponsor-select"
              >
                <option value="">Preencher manualmente ou manter atual…</option>
                {sponsors.map((sponsor) => (
                  <option key={sponsor.id} value={sponsor.id}>
                    {sponsor.name}
                    {sponsor.tierName ? ` (${sponsor.tierName})` : ''}
                    {sponsor.logoUrl ? ' · com logo' : ''}
                  </option>
                ))}
              </Select>
            </label>
          ) : null}

          <label className="block space-y-1 text-xs font-medium">
            Texto de oferecimento
            <Input
              value={config.sponsorLabel ?? ''}
              maxLength={80}
              onChange={(e) => {
                setSelectedSponsorId('');
                updateField('sponsorLabel', e.target.value || null);
              }}
              placeholder="Ex.: Oferecimento: FAPEG"
              data-testid="badge-back-sponsor-label"
            />
          </label>

          <BadgeBackImageField
            label="Logo do patrocinador"
            spec={ASSET_RECOMMENDED_DIMENSIONS.SPONSOR_LOGO}
            value={config.sponsorLogoUrl}
            tenantSlug={tenantSlug}
            eventId={eventId}
            requestUploadAction={requestUploadAction}
            confirmUploadAction={confirmUploadAction}
            onChange={(url) => updateField('sponsorLogoUrl', url)}
            urlTestId="badge-back-sponsor-logo"
            uploadTestId="badge-back-sponsor-logo-upload"
            previewAspectClass="h-12 w-24"
          />
        </div>

        {state ? (
          <div
            role={state.ok ? 'status' : 'alert'}
            data-testid="badge-back-feedback"
            className={`flex items-start gap-2 rounded-lg border border-border bg-background p-3 text-xs ${
              state.ok ? 'text-success-strong' : 'text-destructive'
            }`}
          >
            {state.ok ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
            ) : (
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            )}
            <span className="font-medium">{state.message}</span>
          </div>
        ) : null}

        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={isPending} data-testid="badge-back-save">
            {isPending ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Save className="size-3.5" aria-hidden />
            )}
            {isPending ? 'Salvando verso…' : 'Salvar verso do crachá'}
          </Button>
        </div>
      </div>

      {/* Coluna direita: prévia fiel ao vivo */}
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Prévia ao vivo do verso
        </p>
        <BadgeBackFace
          preview
          config={config}
          eventTitle={eventTitle}
          tenantName={tenantName}
          categoryLabel="Participante"
          categoryTone="primary"
          code="CR-EXEM-PLO1"
        />
      </div>
    </form>
  );
}
