import type { CSSProperties, ReactNode } from 'react';
import {
  BarChart3,
  Building2,
  Calendar,
  Check,
  Clock,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';

import {
  MEDIA_KIT_SOCIAL_LABELS,
  buildWhatsAppUrl,
  formatCompactNumber,
  normalizeDemographicBars,
  type MediaKitContent,
  type MediaKitLayout,
} from '@/domain/sponsors/media-kit-rules';

/**
 * Renderizador canônico do Mídia Kit de Patrocínio (FASE 151 · ADR-550).
 *
 * Usado simultaneamente na prévia ao vivo do editor Split-Screen e na página
 * pública `/t/[slug]/eventos/[eventSlug]/midiakit`, garantindo fidelidade 100%
 * entre o que o organizador vê ao montar e o que o patrocinador recebe.
 *
 * Suporta 3 layouts reais (`CORPORATE`, `MINIMAL`, `CREATIVE`) consumindo as
 * custom properties `--mk-primary` e `--mk-secondary`.
 */
function resolveMediaKitImageSrc(url: string | null | undefined, tenantSlug?: string): string | null {
  if (!url || !url.trim()) return null;
  const trimmed = url.trim();
  if (tenantSlug && trimmed.includes('/eventflow-assets/tenants/')) {
    return `/api/t/${encodeURIComponent(tenantSlug)}/midiakit/imagem?src=${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

export function MediaKitPreview({
  tenantSlug,
  layout,
  primaryColor,
  secondaryColor,
  coverImageUrl,
  avatarImageUrl,
  tenantName,
  content,
  inquirySlot,
  compact = false,
  headingLevel = 1,
}: {
  tenantSlug?: string;
  layout: MediaKitLayout;
  primaryColor: string;
  secondaryColor: string;
  coverImageUrl: string | null;
  avatarImageUrl: string | null;
  tenantName: string;
  content: MediaKitContent;
  /** Slot opcional para o formulário real na página pública (ou indicador na prévia). */
  inquirySlot?: ReactNode;
  compact?: boolean;
  /** 2 na prévia do editor: o `<h1>` de lá é o da tela. */
  headingLevel?: 1 | 2;
}) {
  const Titulo = headingLevel === 2 ? 'h2' : 'h1';
  const isCreative = layout === 'CREATIVE';
  const isMinimal = layout === 'MINIMAL';
  const resolvedCover = resolveMediaKitImageSrc(coverImageUrl, tenantSlug);
  const resolvedAvatar = resolveMediaKitImageSrc(avatarImageUrl, tenantSlug);

  const themeStyle = {
    '--mk-primary': primaryColor,
    '--mk-secondary': secondaryColor,
    ...(isMinimal ? { borderTopColor: 'var(--mk-primary)' } : {}),
  } as CSSProperties;

  const whatsappUrl = buildWhatsAppUrl(content.contact.whatsapp, content.profile.brandName);
  const ageBars = normalizeDemographicBars(content.demographics.ageGroups);
  const segmentBars = normalizeDemographicBars(content.demographics.audienceSegments);
  const locationBars = normalizeDemographicBars(content.demographics.topLocations);
  const activeSocials = content.socials.filter((s) => s.handle.trim() || s.url.trim() || s.followers > 0);

  const pad = compact ? 'p-4 sm:p-5' : 'p-6 sm:p-8';

  return (
    <article
      style={themeStyle}
      data-testid="mediakit-preview"
      data-layout={layout}
      className={`overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-sm ${
        isMinimal ? 'border-t-4' : ''
      }`}
    >
      {/* ── 1. Cabeçalho / Perfil ──────────────────────────────────────────── */}
      <header
        className="relative overflow-hidden"
        style={
          isCreative
            ? {
                backgroundImage:
                  'linear-gradient(135deg, var(--mk-primary) 0%, var(--mk-secondary) 100%)',
              }
            : layout === 'CORPORATE'
              ? {
                  backgroundColor:
                    'color-mix(in oklab, var(--mk-primary) 10%, var(--card))',
                }
              : undefined
        }
      >
        {resolvedCover ? (
          <div className="relative h-40 w-full overflow-hidden sm:h-52">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={resolvedCover}
              alt={`Capa de ${content.profile.brandName}`}
              className="size-full object-cover"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(to top, color-mix(in oklab, var(--mk-primary) 55%, transparent), transparent 65%)',
              }}
            />
          </div>
        ) : null}

        <div className={`${pad} ${isCreative ? 'text-primary-foreground' : 'text-foreground'}`}>
          <div className="flex flex-wrap items-start gap-4">
            <div
              className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-card shadow-xs sm:size-20"
              style={{ borderColor: 'color-mix(in oklab, var(--mk-primary) 35%, transparent)' }}
            >
              {resolvedAvatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={resolvedAvatar}
                  alt={content.profile.brandName}
                  className="size-full object-contain p-1"
                />
              ) : (
                <Building2 className="size-7 text-muted-foreground" aria-hidden />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  style={
                    isCreative
                      ? {
                          backgroundColor: 'color-mix(in oklab, var(--card) 22%, transparent)',
                          color: 'inherit',
                        }
                      : {
                          backgroundColor: 'color-mix(in oklab, var(--mk-primary) 14%, transparent)',
                          color: 'var(--mk-primary)',
                        }
                  }
                >
                  <Sparkles className="size-3" aria-hidden />
                  Mídia Kit Oficial · {tenantName}
                </span>
                {content.profile.niche ? (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                      isCreative ? 'border-primary-foreground/30' : 'border-border text-muted-foreground'
                    }`}
                  >
                    {content.profile.niche}
                  </span>
                ) : null}
              </div>

              <Titulo className="text-xl font-bold tracking-tight sm:text-2xl">
                {content.profile.brandName}
              </Titulo>

              <div
                className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-xs ${
                  isCreative ? 'text-primary-foreground/90' : 'text-muted-foreground'
                }`}
              >
                {content.profile.location ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="size-3.5" aria-hidden />
                    {content.profile.location}
                  </span>
                ) : null}
                {content.profile.eventPeriodLabel ? (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="size-3.5" aria-hidden />
                    {content.profile.eventPeriodLabel}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {content.profile.bio ? (
            <p
              className={`mt-4 text-sm leading-relaxed ${
                isCreative ? 'text-primary-foreground/95' : 'text-muted-foreground'
              }`}
            >
              {content.profile.bio}
            </p>
          ) : null}
        </div>
      </header>

      <div className={`space-y-8 ${pad}`}>
        {/* ── 2. Métricas e Redes Sociais ─────────────────────────────────── */}
        <section className="space-y-4">
          <SectionTitle title="Números e alcance" icon={<TrendingUp className="size-4" aria-hidden />} />

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MetricBox
              label="Público esperado"
              value={formatCompactNumber(content.metrics.expectedAudience)}
              icon={<Users className="size-4" aria-hidden />}
            />
            <MetricBox
              label="Alcance médio"
              value={formatCompactNumber(content.metrics.averageReach)}
              icon={<BarChart3 className="size-4" aria-hidden />}
            />
            <MetricBox
              label="Engajamento"
              value={`${content.metrics.engagementRate}%`}
              icon={<Sparkles className="size-4" aria-hidden />}
            />
            <MetricBox
              label="Conteúdo / Edições"
              value={`${content.metrics.contentHours}h · ${content.metrics.pastEditions}ª ed.`}
              icon={<Clock className="size-4" aria-hidden />}
            />
          </div>

          {content.metrics.customHighlight ? (
            <p
              className="rounded-lg border px-3.5 py-2.5 text-xs font-medium"
              style={{
                borderColor: 'color-mix(in oklab, var(--mk-secondary) 35%, transparent)',
                backgroundColor: 'color-mix(in oklab, var(--mk-secondary) 8%, transparent)',
              }}
            >
              {content.metrics.customHighlight}
            </p>
          ) : null}

          {activeSocials.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {activeSocials.map((social, idx) => {
                const body = (
                  <>
                    <Globe className="size-3.5 shrink-0" style={{ color: 'var(--mk-primary)' }} aria-hidden />
                    <span className="font-medium text-foreground">
                      {MEDIA_KIT_SOCIAL_LABELS[social.platform]}
                    </span>
                    {social.handle ? (
                      <span className="text-muted-foreground">{social.handle}</span>
                    ) : null}
                    {social.followers > 0 ? (
                      <span
                        className="rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums"
                        style={{
                          backgroundColor: 'color-mix(in oklab, var(--mk-primary) 12%, transparent)',
                          color: 'var(--mk-primary)',
                        }}
                      >
                        {formatCompactNumber(social.followers)}
                      </span>
                    ) : null}
                  </>
                );

                return social.url ? (
                  <a
                    key={`${social.platform}-${idx}`}
                    href={social.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/60 px-3 py-1.5 text-xs transition hover:bg-muted"
                  >
                    {body}
                  </a>
                ) : (
                  <span
                    key={`${social.platform}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/60 px-3 py-1.5 text-xs"
                  >
                    {body}
                  </span>
                );
              })}
            </div>
          ) : null}
        </section>

        {/* ── 3. Dados Demográficos do Público ────────────────────────────── */}
        <section className="space-y-4">
          <SectionTitle title="Perfil do público" icon={<BarChart3 className="size-4" aria-hidden />} />

          <div className="grid gap-4 md:grid-cols-3">
            <DemographicChartCard title="Faixa etária" bars={ageBars} colorVar="--mk-primary" />
            <DemographicChartCard
              title="Perfil / Segmento"
              bars={segmentBars}
              colorVar="--mk-secondary"
            />
            <DemographicChartCard
              title="Principais regiões"
              bars={locationBars}
              colorVar="--mk-primary"
            />
          </div>
        </section>

        {/* ── 4. Portfólio, Cases e Marcas Parceiras ─────────────────────── */}
        {content.portfolio.cases.length > 0 || content.portfolio.partnerLogos.length > 0 ? (
          <section className="space-y-4">
            <SectionTitle title="Portfólio e marcas parceiras" />

            {content.portfolio.cases.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {content.portfolio.cases.map((item, idx) => (
                  <div
                    key={`${item.title}-${idx}`}
                    className="overflow-hidden rounded-lg border border-border bg-background/50"
                  >
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={resolveMediaKitImageSrc(item.imageUrl, tenantSlug) ?? item.imageUrl}
                        alt={item.title || 'Case anterior'}
                        className="h-36 w-full object-cover"
                      />
                    ) : null}
                    <div className="p-3">
                      {item.title ? (
                        <p className="text-sm font-semibold text-foreground">{item.title}</p>
                      ) : null}
                      {item.subtitle ? (
                        <p className="mt-0.5 text-xs text-muted-foreground">{item.subtitle}</p>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {content.portfolio.partnerLogos.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Marcas que já apoiaram
                </p>
                <div className="flex flex-wrap gap-2">
                  {content.portfolio.partnerLogos.map((partner, idx) => (
                    <div
                      key={`${partner.name}-${idx}`}
                      className="flex items-center gap-2 rounded-lg border border-border bg-background/60 px-3 py-2 text-xs font-medium"
                    >
                      {partner.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={resolveMediaKitImageSrc(partner.logoUrl, tenantSlug) ?? partner.logoUrl}
                          alt={partner.name}
                          className="h-6 max-w-20 object-contain"
                        />
                      ) : null}
                      <span>{partner.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* ── 5. Tabela Comercial / Cotas e Formatos ─────────────────────── */}
        {content.commercial.packages.length > 0 ? (
          <section className="space-y-4">
            <SectionTitle title="Cotas e formatos comerciais" />

            <div className="grid gap-4 md:grid-cols-2">
              {content.commercial.packages.map((pkg, idx) => (
                <div
                  key={`${pkg.name}-${idx}`}
                  className="flex flex-col justify-between gap-3 rounded-xl border p-4"
                  style={
                    pkg.highlighted
                      ? {
                          borderColor: 'var(--mk-primary)',
                          backgroundColor:
                            'color-mix(in oklab, var(--mk-primary) 5%, var(--card))',
                        }
                      : { borderColor: 'var(--border)' }
                  }
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-sm font-bold text-foreground">
                        <span
                          className="size-2.5 rounded-full"
                          style={{ backgroundColor: pkg.badgeColor }}
                          aria-hidden
                        />
                        {pkg.name}
                      </span>
                      {pkg.slotsLabel ? (
                        <span className="rounded-full border border-border bg-background px-2 py-0.5 text-xs text-muted-foreground">
                          {pkg.slotsLabel}
                        </span>
                      ) : null}
                    </div>

                    <p
                      className="text-lg font-bold tabular-nums"
                      style={{ color: 'var(--mk-primary)' }}
                    >
                      {content.commercial.showPrices
                        ? pkg.priceLabel || 'Sob consulta'
                        : 'Sob consulta'}
                    </p>

                    {pkg.deliverables.length > 0 ? (
                      <ul className="space-y-1.5 pt-1 text-xs text-muted-foreground">
                        {pkg.deliverables.map((line, lineIdx) => (
                          <li key={lineIdx} className="flex items-start gap-2">
                            <Check
                              className="mt-0.5 size-3.5 shrink-0"
                              style={{ color: 'var(--mk-secondary)' }}
                              aria-hidden
                            />
                            <span className="text-foreground">{line}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            {content.commercial.currencyNote ? (
              <p className="text-xs text-muted-foreground">{content.commercial.currencyNote}</p>
            ) : null}
          </section>
        ) : null}

        {/* ── 6. Contato e CTA ────────────────────────────────────────────── */}
        <section className="space-y-4 border-t border-border pt-6">
          <SectionTitle title="Vamos fechar parceria?" />

          <div className="flex flex-wrap items-center gap-3">
            {whatsappUrl ? (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
                style={{ backgroundColor: 'var(--mk-primary)' }}
                data-testid="mediakit-whatsapp-cta"
              >
                <MessageCircle className="size-4" aria-hidden />
                Conversar no WhatsApp
              </a>
            ) : null}

            {content.contact.email ? (
              <a
                href={`mailto:${content.contact.email}?subject=${encodeURIComponent(
                  `Patrocínio — ${content.profile.brandName}`,
                )}`}
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
                data-testid="mediakit-email-cta"
              >
                <Mail className="size-4" aria-hidden />
                {content.contact.email}
              </a>
            ) : null}

            {content.contact.contactName ? (
              <span className="text-xs text-muted-foreground">
                Responsável: <strong className="text-foreground">{content.contact.contactName}</strong>
              </span>
            ) : null}
          </div>

          {content.contact.enableInquiryForm ? (
            inquirySlot ? (
              <div className="pt-2">{inquirySlot}</div>
            ) : (
              <div className="rounded-lg border border-dashed border-border bg-background/40 p-3 text-xs text-muted-foreground">
                Formulário rápido de proposta comercial ativo no link público.
              </div>
            )
          ) : null}
        </section>
      </div>
    </article>
  );
}

function SectionTitle({ title, icon }: { title: string; icon?: ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-foreground">
      {icon ? <span style={{ color: 'var(--mk-primary)' }}>{icon}</span> : null}
      {title}
    </h2>
  );
}

function MetricBox({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-background/60 p-3">
      <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
        <span>{label}</span>
        <span style={{ color: 'var(--mk-secondary)' }}>{icon}</span>
      </div>
      <p className="mt-1 text-lg font-bold tabular-nums text-foreground">{value}</p>
    </div>
  );
}

function DemographicChartCard({
  title,
  bars,
  colorVar,
}: {
  title: string;
  bars: { label: string; percent: number; widthPct: number }[];
  colorVar: '--mk-primary' | '--mk-secondary';
}) {
  return (
    <div className="space-y-2.5 rounded-lg border border-border bg-background/50 p-3.5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      <div className="space-y-2">
        {bars.map((bar, idx) => (
          <div key={`${bar.label}-${idx}`} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate text-foreground">{bar.label}</span>
              <span className="font-semibold tabular-nums text-foreground">{bar.percent}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-high">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${bar.widthPct}%`,
                  backgroundColor: `var(${colorVar})`,
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
