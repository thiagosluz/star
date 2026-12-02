'use client';

import { useCallback, useEffect, useMemo, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Plus,
  Presentation,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';

import {
  improveMediaKitBioAction,
  type MediaKitActionState,
} from '@/app/actions/media-kit-actions';
import type { EventMediaKitEditorData } from '@/lib/sponsors/media-kit-service';
import {
  MEDIA_KIT_BIO_TONES,
  MEDIA_KIT_BIO_TONE_LABELS,
  type MediaKitBioTone,
} from '@/domain/sponsors/media-kit-assist-rules';
import {
  evaluateMediaKitSaveState,
  type MediaKitEditorSnapshot,
} from '@/domain/sponsors/media-kit-editor-rules';
import {
  MEDIA_KIT_COLOR_PRESETS,
  MEDIA_KIT_LAYOUTS,
  MEDIA_KIT_LAYOUT_META,
  MEDIA_KIT_SOCIAL_LABELS,
  MEDIA_KIT_SOCIAL_PLATFORMS,
  type MediaKitContent,
  type MediaKitDemographicItem,
  type MediaKitLayout,
  type MediaKitSocialPlatform,
} from '@/domain/sponsors/media-kit-rules';
import {
  AppLink,
  Badge,
  Button,
  CopyButton,
  Field,
  Input,
  Select,
  Textarea,
} from '@/components/ui';
import { MediaKitPreview } from '@/components/sponsors/media-kit-preview';
import { MediaKitInquiriesPanel } from '@/components/sponsors/media-kit-inquiries-panel';

type EditorTab =
  | 'profile'
  | 'metrics'
  | 'demographics'
  | 'portfolio'
  | 'commercial'
  | 'contact'
  | 'inquiries';

const TABS: { id: EditorTab; label: string }[] = [
  { id: 'profile', label: '1. Identidade' },
  { id: 'metrics', label: '2. Métricas' },
  { id: 'demographics', label: '3. Público' },
  { id: 'portfolio', label: '4. Portfólio' },
  { id: 'commercial', label: '5. Comercial' },
  { id: 'contact', label: '6. Contato' },
  { id: 'inquiries', label: '7. Propostas' },
];

function SaveMediaKitButton({
  pending,
  label,
  highlight,
}: {
  pending: boolean;
  label: string;
  highlight: boolean;
}) {
  return (
    <Button
      type="submit"
      size="sm"
      variant={highlight ? 'primary' : 'outline'}
      disabled={pending}
      data-testid="mediakit-save"
    >
      {pending ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
      ) : (
        <Save className="size-3.5" aria-hidden />
      )}
      {pending ? 'Salvando…' : label}
    </Button>
  );
}

/**
 * Editor Split-Screen do Mídia Kit de Patrocínio (FASE 151 · ADR-550).
 *
 * Esquerda: 6 abas estruturadas com importação 1-clique de cotas (`SponsorTier`)
 * e marcas parceiras (`Sponsor`) do evento.
 * Direita: `<MediaKitPreview />` atualizado ao vivo a cada edição.
 */
export function MediaKitEditor({
  tenantSlug,
  publicUrl,
  publicPath,
  data,
  action,
}: {
  tenantSlug: string;
  publicUrl: string;
  publicPath: string;
  data: EventMediaKitEditorData;
  action: (
    prev: MediaKitActionState | null,
    formData: FormData,
  ) => Promise<MediaKitActionState>;
}) {
  const router = useRouter();
  const [state, setState] = useState<MediaKitActionState | null>(null);
  const [isSaving, startSaving] = useTransition();
  const [activeTab, setActiveTab] = useState<EditorTab>('profile');

  const initialSnapshot: MediaKitEditorSnapshot = {
    layout: data.kit.layout,
    primaryColor: data.kit.primaryColor,
    secondaryColor: data.kit.secondaryColor,
    coverImageUrl: data.kit.coverImageUrl ?? '',
    avatarImageUrl: data.kit.avatarImageUrl ?? '',
    isPublished: data.kit.isPublished,
    content: data.kit.content,
  };

  const [savedSnapshot, setSavedSnapshot] = useState<MediaKitEditorSnapshot>(initialSnapshot);
  const [layout, setLayout] = useState<MediaKitLayout>(initialSnapshot.layout);
  const [primaryColor, setPrimaryColor] = useState<string>(initialSnapshot.primaryColor);
  const [secondaryColor, setSecondaryColor] = useState<string>(initialSnapshot.secondaryColor);
  const [coverImageUrl, setCoverImageUrl] = useState<string>(initialSnapshot.coverImageUrl);
  const [avatarImageUrl, setAvatarImageUrl] = useState<string>(initialSnapshot.avatarImageUrl);
  const [isPublished, setIsPublished] = useState<boolean>(initialSnapshot.isPublished);
  const [content, setContent] = useState<MediaKitContent>(initialSnapshot.content);

  const [bioTone, setBioTone] = useState<MediaKitBioTone>('EXECUTIVE');
  const [bioAssistFeedback, setBioAssistFeedback] = useState<string | null>(null);
  const [isImprovingBio, startImproveBio] = useTransition();

  const pdfA4Href = `${publicPath}/imprimir?formato=a4&auto=1`;
  const pdfDeckHref = `${publicPath}/imprimir?formato=presentation&auto=1`;

  const draftSnapshot: MediaKitEditorSnapshot = useMemo(
    () => ({
      layout,
      primaryColor,
      secondaryColor,
      coverImageUrl,
      avatarImageUrl,
      isPublished,
      content,
    }),
    [layout, primaryColor, secondaryColor, coverImageUrl, avatarImageUrl, isPublished, content],
  );

  const saveState = useMemo(
    () => evaluateMediaKitSaveState({ saved: savedSnapshot, draft: draftSnapshot }),
    [savedSnapshot, draftSnapshot],
  );

  /**
   * Envio controlado sem `form.reset()` automático do React 19:
   * monta o `FormData` diretamente a partir do estado vivo do editor para que
   * `isPublished`, layout, cores e blocos nunca voltem ao valor inicial do DOM.
   */
  const performSave = useCallback(() => {
    const snapshotBeingSaved: MediaKitEditorSnapshot = {
      layout,
      primaryColor,
      secondaryColor,
      coverImageUrl,
      avatarImageUrl,
      isPublished,
      content,
    };
    const formData = new FormData();
    formData.set('tenantSlug', tenantSlug);
    formData.set('eventId', data.event.id);
    formData.set('layout', snapshotBeingSaved.layout);
    formData.set('primaryColor', snapshotBeingSaved.primaryColor);
    formData.set('secondaryColor', snapshotBeingSaved.secondaryColor);
    formData.set('coverImageUrl', snapshotBeingSaved.coverImageUrl);
    formData.set('avatarImageUrl', snapshotBeingSaved.avatarImageUrl);
    formData.set('isPublished', String(snapshotBeingSaved.isPublished));
    formData.set('contentJson', JSON.stringify(snapshotBeingSaved.content));

    startSaving(async () => {
      const nextState = await action(state, formData);
      setState(nextState);
      if (nextState.ok) {
        setSavedSnapshot(snapshotBeingSaved);
        router.refresh();
      }
    });
  }, [
    action,
    avatarImageUrl,
    content,
    coverImageUrl,
    data.event.id,
    isPublished,
    layout,
    primaryColor,
    router,
    secondaryColor,
    state,
    tenantSlug,
  ]);

  function handleSaveSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    performSave();
  }

  function handleDiscardChanges() {
    setLayout(savedSnapshot.layout);
    setPrimaryColor(savedSnapshot.primaryColor);
    setSecondaryColor(savedSnapshot.secondaryColor);
    setCoverImageUrl(savedSnapshot.coverImageUrl);
    setAvatarImageUrl(savedSnapshot.avatarImageUrl);
    setIsPublished(savedSnapshot.isPublished);
    setContent(savedSnapshot.content);
    setState(null);
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (!isSaving) {
          performSave();
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSaving, performSave]);

  useEffect(() => {
    if (!saveState.isDirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [saveState.isDirty]);

  function handleImproveBio() {
    setBioAssistFeedback(null);
    startImproveBio(async () => {
      const res = await improveMediaKitBioAction({
        tenantSlug,
        eventId: data.event.id,
        brandName: content.profile.brandName,
        niche: content.profile.niche,
        location: content.profile.location,
        eventPeriodLabel: content.profile.eventPeriodLabel,
        currentBio: content.profile.bio,
        expectedAudience: content.metrics.expectedAudience,
        averageReach: content.metrics.averageReach,
        engagementRate: content.metrics.engagementRate,
        contentHours: content.metrics.contentHours,
        pastEditions: content.metrics.pastEditions,
        tone: bioTone,
      });

      if (res.ok) {
        updateProfile('bio', res.bio);
        setBioAssistFeedback(
          res.source === 'ai'
            ? 'Texto refinado com IA! Revise e clique em "Salvar Mídia Kit".'
            : 'Texto aprimorado com base nos indicadores do evento! Revise e salve.',
        );
      } else {
        setBioAssistFeedback(res.message);
      }
    });
  }

  function updateProfile<K extends keyof MediaKitContent['profile']>(
    key: K,
    value: MediaKitContent['profile'][K],
  ) {
    setContent((prev) => ({ ...prev, profile: { ...prev.profile, [key]: value } }));
  }

  function updateMetrics<K extends keyof MediaKitContent['metrics']>(
    key: K,
    value: MediaKitContent['metrics'][K],
  ) {
    setContent((prev) => ({ ...prev, metrics: { ...prev.metrics, [key]: value } }));
  }

  function updateDemographic(
    group: keyof MediaKitContent['demographics'],
    nextList: MediaKitDemographicItem[],
  ) {
    setContent((prev) => ({
      ...prev,
      demographics: { ...prev.demographics, [group]: nextList },
    }));
  }

  function importEventPackages() {
    if (data.importablePackages.length === 0) return;
    setContent((prev) => ({
      ...prev,
      commercial: { ...prev.commercial, packages: data.importablePackages },
    }));
  }

  function importEventPartners() {
    if (data.importablePartners.length === 0) return;
    setContent((prev) => ({
      ...prev,
      portfolio: { ...prev.portfolio, partnerLogos: data.importablePartners },
    }));
  }

  return (
    <form onSubmit={handleSaveSubmit} className="space-y-6" data-testid="mediakit-editor-form">

      {/* ── Barra superior: status REAL salvo no servidor + compartilhar/exportar ── */}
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
            <Badge
              tone="warning"
              size="sm"
              withDot
              data-testid="mediakit-dirty-badge"
            >
              {saveState.pendingBadgeLabel}
            </Badge>
          ) : null}

          <span
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
            data-testid="mediakit-view-count"
            data-views={String(data.kit.viewCount)}
          >
            <Eye className="size-3.5" aria-hidden />
            <strong className="text-foreground tabular-nums">{data.kit.viewCount}</strong>{' '}
            visualização(ões)
          </span>
          <span className="text-xs text-muted-foreground">
            <strong className="text-foreground tabular-nums">{data.inquiriesCount}</strong>{' '}
            proposta(s) recebida(s)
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
              savedSnapshot.isPublished
                ? 'Abre a página pública do Mídia Kit em nova aba'
                : 'O link público ainda está em rascunho — publique e salve para liberar a visitantes'
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
          >
            <ExternalLink className="size-3.5" aria-hidden />
            {savedSnapshot.isPublished ? 'Abrir página' : 'Abrir página (rascunho)'}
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

      {state ? (
        <div
          role={state.ok ? 'status' : 'alert'}
          data-testid="mediakit-save-feedback"
          className={`flex items-start gap-2 rounded-lg border border-border bg-card p-3 text-sm ${
            state.ok ? 'text-success-strong' : 'text-destructive'
          }`}
        >
          {state.ok ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          ) : (
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          )}
          <p className="font-medium">{state.message}</p>
        </div>
      ) : null}

      {/* ── Split-Screen: Esquerda (Editor) · Direita (Prévia ao Vivo) ─────── */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        {/* Coluna Esquerda: Formulário em 6 abas */}
        <section className="space-y-4 rounded-xl border border-border bg-card p-4 xl:col-span-5">
          <div className="flex flex-wrap gap-1.5 border-b border-border pb-3" role="tablist">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                data-testid={`mediakit-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                  activeTab === tab.id
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {tab.id === 'inquiries' ? `${tab.label} (${data.inquiriesCount})` : tab.label}
              </button>
            ))}
          </div>

          {/* Aba 1: Identidade & Visual */}
          {activeTab === 'profile' ? (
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
                      onClick={() => setLayout(option)}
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
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      aria-label="Cor primária"
                      className="size-9 cursor-pointer rounded border border-border bg-transparent"
                    />
                    <Input
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="h-9"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {MEDIA_KIT_COLOR_PRESETS.primary.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.label}
                        onClick={() => setPrimaryColor(preset.value)}
                        className="size-5 rounded-full border border-border"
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
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      aria-label="Cor secundária"
                      className="size-9 cursor-pointer rounded border border-border bg-transparent"
                    />
                    <Input
                      value={secondaryColor}
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      className="h-9"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {MEDIA_KIT_COLOR_PRESETS.secondary.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.label}
                        onClick={() => setSecondaryColor(preset.value)}
                        className="size-5 rounded-full border border-border"
                        style={{ backgroundColor: preset.value }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <Field name="mk-brandName" label="Nome do evento / marca">
                <Input
                  value={content.profile.brandName}
                  onChange={(e) => updateProfile('brandName', e.target.value)}
                  data-testid="mediakit-brand-name"
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field name="mk-niche" label="Nicho / Área de atuação">
                  <Input
                    value={content.profile.niche}
                    onChange={(e) => updateProfile('niche', e.target.value)}
                  />
                </Field>
                <Field name="mk-location" label="Localização">
                  <Input
                    value={content.profile.location}
                    onChange={(e) => updateProfile('location', e.target.value)}
                  />
                </Field>
              </div>

              <Field name="mk-period" label="Período / Datas">
                <Input
                  value={content.profile.eventPeriodLabel}
                  onChange={(e) => updateProfile('eventPeriodLabel', e.target.value)}
                />
              </Field>

              <div className="space-y-2">
                <Field name="mk-bio" label="Apresentação / Bio curta">
                  <Textarea
                    rows={4}
                    value={content.profile.bio}
                    onChange={(e) => updateProfile('bio', e.target.value)}
                    data-testid="mediakit-bio"
                  />
                </Field>
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    aria-label="Tom do assistente de texto"
                    value={bioTone}
                    onChange={(e) => setBioTone(e.target.value as MediaKitBioTone)}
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
                    onClick={handleImproveBio}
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
                  <Input
                    value={coverImageUrl}
                    onChange={(e) => setCoverImageUrl(e.target.value)}
                    placeholder="https://… ou selecione do acervo"
                  />
                </Field>
                <Field name="mk-avatar" label="URL do logotipo / avatar (1:1)">
                  <Input
                    value={avatarImageUrl}
                    onChange={(e) => setAvatarImageUrl(e.target.value)}
                    placeholder="https://… ou selecione do acervo"
                  />
                </Field>
              </div>

              {data.libraryImages.length > 0 ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Select
                    aria-label="Escolher capa do acervo"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) setCoverImageUrl(e.target.value);
                    }}
                  >
                    <option value="">Usar imagem do acervo na capa…</option>
                    {data.libraryImages.map((img) => (
                      <option key={`cov-${img.url}`} value={img.url}>
                        {img.fileName}
                      </option>
                    ))}
                  </Select>
                  <Select
                    aria-label="Escolher logotipo do acervo"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) setAvatarImageUrl(e.target.value);
                    }}
                  >
                    <option value="">Usar imagem do acervo no logo…</option>
                    {data.libraryImages.map((img) => (
                      <option key={`av-${img.url}`} value={img.url}>
                        {img.fileName}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Aba 2: Métricas & Redes Sociais */}
          {activeTab === 'metrics' ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field name="mk-audience" label="Público esperado">
                  <Input
                    type="number"
                    min={0}
                    value={content.metrics.expectedAudience}
                    onChange={(e) => updateMetrics('expectedAudience', Number(e.target.value) || 0)}
                    data-testid="mediakit-expected-audience"
                  />
                </Field>
                <Field name="mk-reach" label="Alcance médio (impressões)">
                  <Input
                    type="number"
                    min={0}
                    value={content.metrics.averageReach}
                    onChange={(e) => updateMetrics('averageReach', Number(e.target.value) || 0)}
                  />
                </Field>
                <Field name="mk-engagement" label="Taxa de engajamento (%)">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step={0.1}
                    value={content.metrics.engagementRate}
                    onChange={(e) => updateMetrics('engagementRate', Number(e.target.value) || 0)}
                  />
                </Field>
                <Field name="mk-hours" label="Horas de conteúdo">
                  <Input
                    type="number"
                    min={0}
                    value={content.metrics.contentHours}
                    onChange={(e) => updateMetrics('contentHours', Number(e.target.value) || 0)}
                  />
                </Field>
                <Field name="mk-editions" label="Edição nº">
                  <Input
                    type="number"
                    min={1}
                    value={content.metrics.pastEditions}
                    onChange={(e) => updateMetrics('pastEditions', Number(e.target.value) || 1)}
                  />
                </Field>
              </div>

              <Field name="mk-highlight" label="Destaque adicional (opcional)">
                <Input
                  value={content.metrics.customHighlight}
                  onChange={(e) => updateMetrics('customHighlight', e.target.value)}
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
                      setContent((prev) => ({
                        ...prev,
                        socials: [
                          ...prev.socials,
                          { platform: 'instagram', handle: '', url: '', followers: 0 },
                        ],
                      }))
                    }
                  >
                    <Plus className="size-3.5" aria-hidden />
                    Adicionar rede
                  </Button>
                </div>

                {content.socials.map((social, idx) => (
                  <div key={idx} className="grid gap-2 rounded-lg border border-border p-2.5 sm:grid-cols-2">
                    <Select
                      value={social.platform}
                      onChange={(e) => {
                        const next = [...content.socials];
                        next[idx] = { ...social, platform: e.target.value as MediaKitSocialPlatform };
                        setContent((prev) => ({ ...prev, socials: next }));
                      }}
                    >
                      {MEDIA_KIT_SOCIAL_PLATFORMS.map((p) => (
                        <option key={p} value={p}>
                          {MEDIA_KIT_SOCIAL_LABELS[p]}
                        </option>
                      ))}
                    </Select>
                    <Input
                      placeholder="@perfil"
                      value={social.handle}
                      onChange={(e) => {
                        const next = [...content.socials];
                        next[idx] = { ...social, handle: e.target.value };
                        setContent((prev) => ({ ...prev, socials: next }));
                      }}
                    />
                    <Input
                      placeholder="https://…"
                      value={social.url}
                      onChange={(e) => {
                        const next = [...content.socials];
                        next[idx] = { ...social, url: e.target.value };
                        setContent((prev) => ({ ...prev, socials: next }));
                      }}
                    />
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="number"
                        min={0}
                        placeholder="Seguidores"
                        value={social.followers}
                        onChange={(e) => {
                          const next = [...content.socials];
                          next[idx] = { ...social, followers: Number(e.target.value) || 0 };
                          setContent((prev) => ({ ...prev, socials: next }));
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label="Remover rede"
                        onClick={() =>
                          setContent((prev) => ({
                            ...prev,
                            socials: prev.socials.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Aba 3: Dados Demográficos */}
          {activeTab === 'demographics' ? (
            <div className="space-y-4">
              <DemographicEditorGroup
                title="Faixa etária"
                items={content.demographics.ageGroups}
                onChange={(next) => updateDemographic('ageGroups', next)}
              />
              <DemographicEditorGroup
                title="Perfil / Gênero do público"
                items={content.demographics.audienceSegments}
                onChange={(next) => updateDemographic('audienceSegments', next)}
              />
              <DemographicEditorGroup
                title="Principais cidades / regiões"
                items={content.demographics.topLocations}
                onChange={(next) => updateDemographic('topLocations', next)}
              />
            </div>
          ) : null}

          {/* Aba 4: Portfólio & Marcas Parceiras */}
          {activeTab === 'portfolio' ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Cases e edições anteriores
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setContent((prev) => ({
                        ...prev,
                        portfolio: {
                          ...prev.portfolio,
                          cases: [
                            ...prev.portfolio.cases,
                            { title: 'Edição anterior', subtitle: '', imageUrl: '' },
                          ],
                        },
                      }))
                    }
                  >
                    <Plus className="size-3.5" aria-hidden />
                    Adicionar case
                  </Button>
                </div>

                {content.portfolio.cases.map((item, idx) => (
                  <div key={idx} className="space-y-2 rounded-lg border border-border p-2.5">
                    <div className="flex gap-2">
                      <Input
                        placeholder="Título do case"
                        value={item.title}
                        onChange={(e) => {
                          const next = [...content.portfolio.cases];
                          next[idx] = { ...item, title: e.target.value };
                          setContent((prev) => ({
                            ...prev,
                            portfolio: { ...prev.portfolio, cases: next },
                          }));
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label="Remover case"
                        onClick={() =>
                          setContent((prev) => ({
                            ...prev,
                            portfolio: {
                              ...prev.portfolio,
                              cases: prev.portfolio.cases.filter((_, i) => i !== idx),
                            },
                          }))
                        }
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </Button>
                    </div>
                    <Input
                      placeholder="Resumo rápido (ex.: 1.200 participantes em 2025)"
                      value={item.subtitle}
                      onChange={(e) => {
                        const next = [...content.portfolio.cases];
                        next[idx] = { ...item, subtitle: e.target.value };
                        setContent((prev) => ({
                          ...prev,
                          portfolio: { ...prev.portfolio, cases: next },
                        }));
                      }}
                    />
                    <Input
                      placeholder="URL da imagem"
                      value={item.imageUrl}
                      onChange={(e) => {
                        const next = [...content.portfolio.cases];
                        next[idx] = { ...item, imageUrl: e.target.value };
                        setContent((prev) => ({
                          ...prev,
                          portfolio: { ...prev.portfolio, cases: next },
                        }));
                      }}
                    />
                  </div>
                ))}
              </div>

              <div className="space-y-2 border-t border-border pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Marcas parceiras
                  </p>
                  <div className="flex gap-1.5">
                    {data.importablePartners.length > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={importEventPartners}
                      >
                        <Download className="size-3.5" aria-hidden />
                        Importar ({data.importablePartners.length})
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setContent((prev) => ({
                          ...prev,
                          portfolio: {
                            ...prev.portfolio,
                            partnerLogos: [
                              ...prev.portfolio.partnerLogos,
                              { name: 'Marca parceira', logoUrl: '' },
                            ],
                          },
                        }))
                      }
                    >
                      <Plus className="size-3.5" aria-hidden />
                      Adicionar
                    </Button>
                  </div>
                </div>

                {content.portfolio.partnerLogos.map((partner, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <Input
                      placeholder="Nome da marca"
                      value={partner.name}
                      onChange={(e) => {
                        const next = [...content.portfolio.partnerLogos];
                        next[idx] = { ...partner, name: e.target.value };
                        setContent((prev) => ({
                          ...prev,
                          portfolio: { ...prev.portfolio, partnerLogos: next },
                        }));
                      }}
                    />
                    <Input
                      placeholder="URL da logo (opcional)"
                      value={partner.logoUrl}
                      onChange={(e) => {
                        const next = [...content.portfolio.partnerLogos];
                        next[idx] = { ...partner, logoUrl: e.target.value };
                        setContent((prev) => ({
                          ...prev,
                          portfolio: { ...prev.portfolio, partnerLogos: next },
                        }));
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label="Remover parceiro"
                      onClick={() =>
                        setContent((prev) => ({
                          ...prev,
                          portfolio: {
                            ...prev.portfolio,
                            partnerLogos: prev.portfolio.partnerLogos.filter((_, i) => i !== idx),
                          },
                        }))
                      }
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Aba 5: Tabela Comercial / Cotas */}
          {activeTab === 'commercial' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={content.commercial.showPrices}
                    onChange={(e) =>
                      setContent((prev) => ({
                        ...prev,
                        commercial: { ...prev.commercial, showPrices: e.target.checked },
                      }))
                    }
                    className="accent-brand"
                  />
                  Exibir valores na tabela (desmarque para &ldquo;Sob consulta&rdquo;)
                </label>

                <div className="flex gap-1.5">
                  {data.importablePackages.length > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={importEventPackages}
                      data-testid="mediakit-import-tiers"
                    >
                      <Sparkles className="size-3.5" aria-hidden />
                      Importar cotas ({data.importablePackages.length})
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setContent((prev) => ({
                        ...prev,
                        commercial: {
                          ...prev.commercial,
                          packages: [
                            ...prev.commercial.packages,
                            {
                              name: 'Novo pacote',
                              badgeColor: primaryColor,
                              priceLabel: 'Sob consulta',
                              slotsLabel: '2 vagas',
                              deliverables: ['Exposição da marca na página oficial'],
                              highlighted: false,
                            },
                          ],
                        },
                      }))
                    }
                  >
                    <Plus className="size-3.5" aria-hidden />
                    Adicionar
                  </Button>
                </div>
              </div>

              {content.commercial.packages.map((pkg, idx) => (
                <div key={idx} className="space-y-2 rounded-lg border border-border p-3">
                  <div className="flex items-center gap-2">
                    <Input
                      placeholder="Nome da cota / formato"
                      value={pkg.name}
                      onChange={(e) => {
                        const next = [...content.commercial.packages];
                        next[idx] = { ...pkg, name: e.target.value };
                        setContent((prev) => ({
                          ...prev,
                          commercial: { ...prev.commercial, packages: next },
                        }));
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label="Remover cota"
                      onClick={() =>
                        setContent((prev) => ({
                          ...prev,
                          commercial: {
                            ...prev.commercial,
                            packages: prev.commercial.packages.filter((_, i) => i !== idx),
                          },
                        }))
                      }
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      placeholder="Valor (ex.: R$ 10.000)"
                      value={pkg.priceLabel}
                      onChange={(e) => {
                        const next = [...content.commercial.packages];
                        next[idx] = { ...pkg, priceLabel: e.target.value };
                        setContent((prev) => ({
                          ...prev,
                          commercial: { ...prev.commercial, packages: next },
                        }));
                      }}
                    />
                    <Input
                      placeholder="Vagas (ex.: 2 vagas)"
                      value={pkg.slotsLabel}
                      onChange={(e) => {
                        const next = [...content.commercial.packages];
                        next[idx] = { ...pkg, slotsLabel: e.target.value };
                        setContent((prev) => ({
                          ...prev,
                          commercial: { ...prev.commercial, packages: next },
                        }));
                      }}
                    />
                  </div>
                  <Textarea
                    rows={3}
                    placeholder="Uma entrega por linha"
                    value={pkg.deliverables.join('\n')}
                    onChange={(e) => {
                      const next = [...content.commercial.packages];
                      next[idx] = {
                        ...pkg,
                        deliverables: e.target.value
                          .split('\n')
                          .map((l) => l.trim())
                          .filter(Boolean),
                      };
                      setContent((prev) => ({
                        ...prev,
                        commercial: { ...prev.commercial, packages: next },
                      }));
                    }}
                  />
                </div>
              ))}

              <Field name="mk-currency-note" label="Observação comercial">
                <Input
                  value={content.commercial.currencyNote}
                  onChange={(e) =>
                    setContent((prev) => ({
                      ...prev,
                      commercial: { ...prev.commercial, currencyNote: e.target.value },
                    }))
                  }
                />
              </Field>
            </div>
          ) : null}

          {/* Aba 6: Contato & CTA */}
          {activeTab === 'contact' ? (
            <div className="space-y-3">
              <Field name="mk-contact-name" label="Responsável pelo patrocínio">
                <Input
                  value={content.contact.contactName}
                  onChange={(e) =>
                    setContent((prev) => ({
                      ...prev,
                      contact: { ...prev.contact, contactName: e.target.value },
                    }))
                  }
                />
              </Field>
              <Field name="mk-contact-email" label="E-mail de contato">
                <Input
                  type="email"
                  value={content.contact.email}
                  onChange={(e) =>
                    setContent((prev) => ({
                      ...prev,
                      contact: { ...prev.contact, email: e.target.value },
                    }))
                  }
                  placeholder="patrocinio@instituicao.edu.br"
                  data-testid="mediakit-contact-email"
                />
              </Field>
              <Field
                name="mk-contact-whatsapp"
                label="WhatsApp comercial (com DDD)"
                hint="Gera um botão direto para WhatsApp com mensagem pré-preenchida."
              >
                <Input
                  value={content.contact.whatsapp}
                  onChange={(e) =>
                    setContent((prev) => ({
                      ...prev,
                      contact: { ...prev.contact, whatsapp: e.target.value },
                    }))
                  }
                  placeholder="(71) 99999-0000"
                  data-testid="mediakit-contact-whatsapp"
                />
              </Field>
              <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={content.contact.enableInquiryForm}
                  onChange={(e) =>
                    setContent((prev) => ({
                      ...prev,
                      contact: { ...prev.contact, enableInquiryForm: e.target.checked },
                    }))
                  }
                  className="accent-brand"
                />
                Exibir formulário rápido de proposta no link público
              </label>
            </div>
          ) : null}

          {/* Aba 7: Propostas recebidas */}
          {activeTab === 'inquiries' ? (
            <MediaKitInquiriesPanel
              tenantSlug={tenantSlug}
              eventId={data.event.id}
              initialInquiries={data.inquiries}
            />
          ) : null}

          {/* ── Rodapé fixo de publicação e salvamento (acompanha a rolagem) ── */}
          {activeTab !== 'inquiries' || saveState.isDirty ? (
            <div
              data-testid="mediakit-sticky-save-bar"
              data-dirty={saveState.isDirty ? 'true' : 'false'}
              className={`sticky bottom-3 z-20 mt-4 rounded-xl border p-3 shadow-md backdrop-blur-sm transition ${
                saveState.isDirty
                  ? 'border-warning/60 bg-card/95 ring-1 ring-warning/20'
                  : 'border-border bg-card/95'
              }`}
            >
              <div className="flex flex-col gap-2.5">
                <p
                  data-testid="mediakit-save-hint"
                  className={`text-xs font-medium ${
                    saveState.isDirty ? 'text-warning-strong' : 'text-muted-foreground'
                  }`}
                >
                  {saveState.statusHint}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground">
                    <input
                      type="checkbox"
                      checked={isPublished}
                      onChange={(event) => setIsPublished(event.target.checked)}
                      className="accent-brand"
                      data-testid="mediakit-publish-toggle"
                    />
                    Publicar link público
                  </label>

                  <div className="flex items-center gap-2">
                    {saveState.isDirty ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isSaving}
                        onClick={handleDiscardChanges}
                        data-testid="mediakit-discard"
                      >
                        <RotateCcw className="size-3.5" aria-hidden />
                        Descartar
                      </Button>
                    ) : null}

                    <SaveMediaKitButton
                      pending={isSaving}
                      label={saveState.saveButtonLabel}
                      highlight={saveState.isDirty}
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </section>

        {/* Coluna Direita: Prévia ao Vivo */}
        <div className="space-y-2 xl:col-span-7 xl:sticky xl:top-6">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Prévia ao vivo — layout {MEDIA_KIT_LAYOUT_META[layout].label}
            </p>
            <span className="text-xs text-muted-foreground">
              Atualiza em tempo real conforme você edita
            </span>
          </div>

          <MediaKitPreview
            tenantSlug={tenantSlug}
            layout={layout}
            primaryColor={primaryColor}
            secondaryColor={secondaryColor}
            coverImageUrl={coverImageUrl || null}
            avatarImageUrl={avatarImageUrl || null}
            tenantName={data.tenantName}
            content={content}
            compact
          />
        </div>
      </div>
    </form>
  );
}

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
            value={item.label}
            onChange={(e) => {
              const next = [...items];
              next[idx] = { ...item, label: e.target.value };
              onChange(next);
            }}
          />
          <Input
            type="number"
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
