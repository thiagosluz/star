'use client';

import { useCallback, useEffect, useMemo, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

import {
  improveMediaKitBioAction,
  type MediaKitActionState,
} from '@/app/actions/media-kit-actions';
import type { EventMediaKitEditorData } from '@/lib/sponsors/media-kit-service';
import type { MediaKitBioTone } from '@/domain/sponsors/media-kit-assist-rules';
import {
  evaluateMediaKitSaveState,
  type MediaKitEditorSnapshot,
} from '@/domain/sponsors/media-kit-editor-rules';
import {
  MEDIA_KIT_LAYOUT_META,
  type MediaKitContent,
  type MediaKitDemographicItem,
  type MediaKitLayout,
} from '@/domain/sponsors/media-kit-rules';
import { MediaKitPreview } from '@/components/sponsors/media-kit-preview';
import { MediaKitInquiriesPanel } from '@/components/sponsors/media-kit-inquiries-panel';
import { MediaKitTopBar } from '@/components/sponsors/media-kit/media-kit-top-bar';
import { MediaKitStickyBar } from '@/components/sponsors/media-kit/media-kit-sticky-bar';
import { MediaKitTabProfile } from '@/components/sponsors/media-kit/media-kit-tab-profile';
import { MediaKitTabMetrics } from '@/components/sponsors/media-kit/media-kit-tab-metrics';
import { MediaKitTabDemographics } from '@/components/sponsors/media-kit/media-kit-tab-demographics';
import { MediaKitTabPortfolio } from '@/components/sponsors/media-kit/media-kit-tab-portfolio';
import { MediaKitTabCommercial } from '@/components/sponsors/media-kit/media-kit-tab-commercial';
import { MediaKitTabContact } from '@/components/sponsors/media-kit/media-kit-tab-contact';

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

/**
 * Editor Split-Screen do Mídia Kit de Patrocínio (FASE 151 · FASE 156 · FASE 157).
 *
 * Orquestra estado salvo × rascunho, atalhos de teclado e delega cada aba a
 * subcomponentes SRP em `src/components/sponsors/media-kit/` (`<= 300` linhas).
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
        if (!isSaving) performSave();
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
            ? 'Texto refinado com IA! Revise e salve no rodapé do editor.'
            : 'Texto aprimorado com base nos indicadores do evento! Revise e salve.',
        );
      } else {
        setBioAssistFeedback(res.message);
      }
    });
  }

  return (
    <form onSubmit={handleSaveSubmit} className="space-y-6" data-testid="mediakit-editor-form">
      <MediaKitTopBar
        saveState={saveState}
        savedIsPublished={savedSnapshot.isPublished}
        viewCount={data.kit.viewCount}
        inquiriesCount={data.inquiriesCount}
        publicUrl={publicUrl}
        publicPath={publicPath}
        pdfA4Href={pdfA4Href}
        pdfDeckHref={pdfDeckHref}
      />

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

      <div className="grid items-start gap-6 xl:grid-cols-12">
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
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  activeTab === tab.id
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted/60 text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.id === 'inquiries' ? `${tab.label} (${data.inquiriesCount})` : tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'profile' ? (
            <MediaKitTabProfile
              layout={layout}
              primaryColor={primaryColor}
              secondaryColor={secondaryColor}
              coverImageUrl={coverImageUrl}
              avatarImageUrl={avatarImageUrl}
              profile={content.profile}
              eventPeriodLabel={data.event.periodLabel}
              libraryImages={data.libraryImages}
              bioTone={bioTone}
              bioAssistFeedback={bioAssistFeedback}
              isImprovingBio={isImprovingBio}
              onLayoutChange={setLayout}
              onPrimaryColorChange={setPrimaryColor}
              onSecondaryColorChange={setSecondaryColor}
              onCoverImageUrlChange={setCoverImageUrl}
              onAvatarImageUrlChange={setAvatarImageUrl}
              onUpdateProfile={updateProfile}
              onBioToneChange={setBioTone}
              onImproveBio={handleImproveBio}
            />
          ) : null}

          {activeTab === 'metrics' ? (
            <MediaKitTabMetrics
              metrics={content.metrics}
              socials={content.socials}
              onUpdateMetrics={updateMetrics}
              onSocialsChange={(next) => setContent((prev) => ({ ...prev, socials: next }))}
            />
          ) : null}

          {activeTab === 'demographics' ? (
            <MediaKitTabDemographics
              demographics={content.demographics}
              onUpdateGroup={updateDemographic}
            />
          ) : null}

          {activeTab === 'portfolio' ? (
            <MediaKitTabPortfolio
              portfolio={content.portfolio}
              importablePartnersCount={data.importablePartners.length}
              onImportPartners={() => {
                if (data.importablePartners.length === 0) return;
                setContent((prev) => ({
                  ...prev,
                  portfolio: { ...prev.portfolio, partnerLogos: data.importablePartners },
                }));
              }}
              onPortfolioChange={(next) => setContent((prev) => ({ ...prev, portfolio: next }))}
            />
          ) : null}

          {activeTab === 'commercial' ? (
            <MediaKitTabCommercial
              commercial={content.commercial}
              primaryColor={primaryColor}
              importablePackagesCount={data.importablePackages.length}
              onImportPackages={() => {
                if (data.importablePackages.length === 0) return;
                setContent((prev) => ({
                  ...prev,
                  commercial: { ...prev.commercial, packages: data.importablePackages },
                }));
              }}
              onCommercialChange={(next) => setContent((prev) => ({ ...prev, commercial: next }))}
            />
          ) : null}

          {activeTab === 'contact' ? (
            <MediaKitTabContact
              contact={content.contact}
              onContactChange={(next) => setContent((prev) => ({ ...prev, contact: next }))}
            />
          ) : null}

          {activeTab === 'inquiries' ? (
            <MediaKitInquiriesPanel
              tenantSlug={tenantSlug}
              eventId={data.event.id}
              initialInquiries={data.inquiries}
            />
          ) : null}

          {activeTab !== 'inquiries' || saveState.isDirty ? (
            <MediaKitStickyBar
              saveState={saveState}
              isPublished={isPublished}
              isSaving={isSaving}
              onTogglePublish={setIsPublished}
              onDiscard={handleDiscardChanges}
            />
          ) : null}
        </section>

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
            headingLevel={2}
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
