/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  APLICAÇÃO — Mídia Kit de Patrocínio do Evento (FASE 151 · ADR-550)
 *
 *  • `getEventMediaKitForEdit`: lê em 1 transação `withTenant` o Mídia Kit do
 *    evento (ou gera o rascunho pré-preenchido com os dados reais do evento),
 *    cotas de patrocínio importáveis (`SponsorTier`), marcas parceiras
 *    (`Sponsor`) e acervo de mídia;
 *  • `saveEventMediaKit`: grava layout, paleta, imagens, publicação e conteúdo
 *    validado com trilha de auditoria (`recordAudit`);
 *  • `getPublicEventMediaKit`: lê o Mídia Kit publicado para o link público e
 *    incrementa o contador de visualizações (`viewCount` + `lastViewedAt`);
 *  • `submitMediaKitInquiry`: grava proposta comercial recebida no link público
 *    com IP mascarado (LGPD).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { randomUUID } from 'node:crypto';

import { withTenant } from '@/lib/db/tenant-client';
import { recordAudit } from '@/lib/admin/audit';
import { errorMessage } from '@/lib/db/prisma-errors';
import { logger } from '@/lib/observability/logger';
import { formatEventPeriod } from '@/domain/events/event-rules';
import { maskIpAddress } from '@/domain/privacy/ip-privacy-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import { publicBaseUrl } from '@/lib/public-url';
import { renderMediaKitPdf } from '@/lib/sponsors/media-kit-pdf';
import {
  MEDIA_KIT_DEFAULT_COLORS,
  buildSponsorSlugFromCompany,
  defaultMediaKitContent,
  isMediaKitInquiryStatus,
  isMediaKitLayout,
  readMediaKitContent,
  sanitizeMediaKitColor,
  sanitizeMediaKitUrl,
  type MediaKitCommercialPackage,
  type MediaKitContent,
  type MediaKitInquiryStatus,
  type MediaKitLayout,
  type MediaKitPartnerLogo,
  type MediaKitPdfFormat,
} from '@/domain/sponsors/media-kit-rules';
import { concordarPt } from '@/domain/shared/text-rules';

export interface MediaKitInquiryItem {
  id: string;
  contactName: string;
  companyName: string;
  email: string;
  phone: string | null;
  interestedPackage: string | null;
  message: string;
  status: MediaKitInquiryStatus;
  createdAtIso: string;
}

export interface EventMediaKitRecord {
  id: string | null;
  isPersisted: boolean;
  isPublished: boolean;
  publishedAtIso: string | null;
  layout: MediaKitLayout;
  primaryColor: string;
  secondaryColor: string;
  coverImageUrl: string | null;
  avatarImageUrl: string | null;
  content: MediaKitContent;
  viewCount: number;
  lastViewedAtIso: string | null;
}

export interface EventMediaKitEditorData {
  event: {
    id: string;
    slug: string;
    title: string;
    periodLabel: string;
    location: string;
  };
  tenantName: string;
  kit: EventMediaKitRecord;
  /** Cotas de patrocínio reais do evento prontas para importação em 1 clique. */
  importablePackages: MediaKitCommercialPackage[];
  /** Marcas parceiras já cadastradas na instituição prontas para importação. */
  importablePartners: MediaKitPartnerLogo[];
  /** Imagens recentes do acervo de mídia da instituição para cases/portfólio. */
  libraryImages: { url: string; fileName: string }[];
  inquiriesCount: number;
  /** Propostas comerciais recebidas no link público (até 50 mais recentes). */
  inquiries: MediaKitInquiryItem[];
}

function formatCentsBrl(cents: number): string {
  if (!cents || cents <= 0) return 'Sob consulta';
  return (cents / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  });
}

function extractDeliverablesFromTier(benefits: unknown, description: string | null): string[] {
  const list: string[] = [];
  if (Array.isArray(benefits)) {
    for (const item of benefits) {
      if (typeof item === 'string' && item.trim()) list.push(item.trim().slice(0, 220));
    }
  }
  if (list.length === 0 && description?.trim()) {
    list.push(description.trim().slice(0, 220));
  }
  return list;
}

export async function getEventMediaKitForEdit(
  tenantId: string,
  eventId: string,
): Promise<EventMediaKitEditorData | null> {
  return withTenant(tenantId, async (tx) => {
    const [
      event,
      tenant,
      existingKit,
      tiers,
      sponsors,
      mediaAssets,
      inquiriesCount,
      inquiryRows,
      regCount,
      activities,
    ] = await Promise.all([
        tx.event.findFirst({
          where: { id: eventId, tenantId, deletedAt: null },
          select: {
            id: true,
            slug: true,
            title: true,
            summary: true,
            description: true,
            startsAt: true,
            endsAt: true,
            timezone: true,
            venueName: true,
            city: true,
            state: true,
            coverImageUrl: true,
            logoUrl: true,
          },
        }),
        tx.tenant.findUnique({
          where: { id: tenantId },
          select: { name: true },
        }),
        tx.eventMediaKit.findFirst({
          where: { tenantId, eventId },
        }),
        tx.sponsorTier.findMany({
          where: { tenantId, eventId },
          orderBy: [{ rank: 'asc' }, { priceCents: 'desc' }],
          select: {
            name: true,
            description: true,
            color: true,
            priceCents: true,
            maxSponsors: true,
            benefits: true,
          },
        }),
        tx.sponsor.findMany({
          where: { tenantId, isActive: true },
          orderBy: [{ createdAt: 'desc' }],
          take: 24,
          select: { name: true, logoUrl: true },
        }),
        tx.mediaAsset.findMany({
          where: { tenantId, deletedAt: null, mimeType: { startsWith: 'image/' } },
          orderBy: { createdAt: 'desc' },
          take: 30,
          select: { url: true, fileName: true },
        }),
        tx.mediaKitInquiry.count({
          where: { tenantId, eventId },
        }),
        tx.mediaKitInquiry.findMany({
          where: { tenantId, eventId },
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            contactName: true,
            companyName: true,
            email: true,
            phone: true,
            interestedPackage: true,
            message: true,
            status: true,
            createdAt: true,
          },
        }),
        tx.registration.count({
          where: { tenantId, eventId, activityId: null, deletedAt: null },
        }),
        tx.activity.findMany({
          where: { tenantId, eventId, deletedAt: null },
          select: { workloadMinutes: true },
        }),
      ]);

    if (!event) return null;

    const periodLabel = formatEventPeriod(
      { startsAt: event.startsAt, endsAt: event.endsAt ?? event.startsAt },
      event.timezone || 'America/Bahia',
    );
    const totalHours = Math.max(
      1,
      Math.round(activities.reduce((sum, a) => sum + (a.workloadMinutes ?? 0), 0) / 60),
    );

    const locationLabel = [event.venueName, event.city, event.state]
      .map((part) => part?.trim())
      .filter((part): part is string => Boolean(part))
      .join(', ');

    const seed = {
      brandName: event.title,
      location: locationLabel || tenant?.name || 'Brasil',
      eventPeriodLabel: periodLabel,
      bio: event.summary?.trim() || event.description?.trim().slice(0, 600) || undefined,
    };

    const importablePackages: MediaKitCommercialPackage[] = tiers.map((tier, index) => ({
      name: tier.name,
      badgeColor: sanitizeMediaKitColor(tier.color, MEDIA_KIT_DEFAULT_COLORS.primary),
      priceLabel: formatCentsBrl(tier.priceCents),
      slotsLabel: tier.maxSponsors ? concordarPt(`${tier.maxSponsors} vaga(s)`) : 'Vagas sob consulta',
      deliverables: extractDeliverablesFromTier(tier.benefits, tier.description),
      highlighted: index === 0,
    }));

    const seenPartners = new Set<string>();
    const importablePartners: MediaKitPartnerLogo[] = [];
    for (const s of sponsors) {
      const key = s.name.trim().toLowerCase();
      if (!key || seenPartners.has(key)) continue;
      seenPartners.add(key);
      importablePartners.push({
        name: s.name.trim(),
        logoUrl: sanitizeMediaKitUrl(s.logoUrl),
      });
    }

    const baseContent = existingKit
      ? readMediaKitContent(existingKit.content, seed)
      : (() => {
          const defaults = defaultMediaKitContent(seed);
          defaults.metrics.expectedAudience = Math.max(regCount, defaults.metrics.expectedAudience);
          defaults.metrics.contentHours = totalHours;
          if (importablePackages.length > 0) {
            defaults.commercial.packages = importablePackages;
          }
          if (importablePartners.length > 0) {
            defaults.portfolio.partnerLogos = importablePartners.slice(0, 12);
          }
          return defaults;
        })();

    const kit: EventMediaKitRecord = {
      id: existingKit?.id ?? null,
      isPersisted: Boolean(existingKit),
      isPublished: existingKit?.isPublished ?? false,
      publishedAtIso: existingKit?.publishedAt?.toISOString() ?? null,
      layout: isMediaKitLayout(existingKit?.layout) ? existingKit.layout : 'CORPORATE',
      primaryColor: sanitizeMediaKitColor(
        existingKit?.primaryColor,
        MEDIA_KIT_DEFAULT_COLORS.primary,
      ),
      secondaryColor: sanitizeMediaKitColor(
        existingKit?.secondaryColor,
        MEDIA_KIT_DEFAULT_COLORS.secondary,
      ),
      coverImageUrl: existingKit?.coverImageUrl ?? event.coverImageUrl ?? null,
      avatarImageUrl: existingKit?.avatarImageUrl ?? event.logoUrl ?? null,
      content: baseContent,
      viewCount: existingKit?.viewCount ?? 0,
      lastViewedAtIso: existingKit?.lastViewedAt?.toISOString() ?? null,
    };

    return {
      event: {
        id: event.id,
        slug: event.slug,
        title: event.title,
        periodLabel,
        location: locationLabel,
      },
      tenantName: tenant?.name ?? 'Instituição',
      kit,
      importablePackages,
      importablePartners,
      libraryImages: mediaAssets.map((a) => ({ url: a.url, fileName: a.fileName })),
      inquiriesCount,
      inquiries: inquiryRows.map((row) => ({
        id: row.id,
        contactName: row.contactName,
        companyName: row.companyName,
        email: row.email,
        phone: row.phone,
        interestedPackage: row.interestedPackage,
        message: row.message,
        status: isMediaKitInquiryStatus(row.status) ? row.status : 'NEW',
        createdAtIso: row.createdAt.toISOString(),
      })),
    };
  });
}

export type SaveMediaKitResult =
  | { ok: true; kitId: string; eventSlug: string; isPublished: boolean }
  | { ok: false; code: 'NOT_FOUND' | 'INTERNAL'; message: string };

export async function saveEventMediaKit(input: {
  tenantId: string;
  eventId: string;
  actorId: string;
  layout: MediaKitLayout;
  primaryColor: string;
  secondaryColor: string;
  coverImageUrl: string | null;
  avatarImageUrl: string | null;
  isPublished: boolean;
  content: MediaKitContent;
}): Promise<SaveMediaKitResult> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const event = await tx.event.findFirst({
        where: { id: input.eventId, tenantId: input.tenantId, deletedAt: null },
        select: { id: true, slug: true },
      });

      if (!event) {
        return { ok: false as const, code: 'NOT_FOUND' as const, message: 'Evento não encontrado.' };
      }

      const existing = await tx.eventMediaKit.findFirst({
        where: { tenantId: input.tenantId, eventId: input.eventId },
        select: { id: true, isPublished: true, publishedAt: true },
      });

      const now = new Date();
      const publishedAt = input.isPublished ? (existing?.publishedAt ?? now) : existing?.publishedAt ?? null;
      const sanitizedContent = readMediaKitContent(input.content);
      const safePrimary = sanitizeMediaKitColor(input.primaryColor, MEDIA_KIT_DEFAULT_COLORS.primary);
      const safeSecondary = sanitizeMediaKitColor(
        input.secondaryColor,
        MEDIA_KIT_DEFAULT_COLORS.secondary,
      );
      const safeCover = sanitizeMediaKitUrl(input.coverImageUrl) || null;
      const safeAvatar = sanitizeMediaKitUrl(input.avatarImageUrl) || null;

      let kitId: string;
      if (existing) {
        await tx.eventMediaKit.update({
          where: { id: existing.id },
          data: {
            layout: input.layout,
            primaryColor: safePrimary,
            secondaryColor: safeSecondary,
            coverImageUrl: safeCover,
            avatarImageUrl: safeAvatar,
            isPublished: input.isPublished,
            publishedAt,
            content: sanitizedContent as unknown as object,
          },
        });
        kitId = existing.id;
      } else {
        kitId = randomUUID();
        await tx.eventMediaKit.create({
          data: {
            id: kitId,
            tenantId: input.tenantId,
            eventId: input.eventId,
            layout: input.layout,
            primaryColor: safePrimary,
            secondaryColor: safeSecondary,
            coverImageUrl: safeCover,
            avatarImageUrl: safeAvatar,
            isPublished: input.isPublished,
            publishedAt,
            content: sanitizedContent as unknown as object,
          },
        });
      }

      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorId,
          action: existing ? 'UPDATE' : 'CREATE',
          entityType: 'event_media_kit',
          entityId: kitId,
          changes: {
            layout: { from: null, to: input.layout },
            isPublished: { from: existing?.isPublished ?? false, to: input.isPublished },
          },
        },
        tx,
      );

      return { ok: true as const, kitId, eventSlug: event.slug, isPublished: input.isPublished };
    });
  } catch (error) {
    logger.error(`[media-kit] falha ao salvar mídia kit: ${errorMessage(error)}`);
    return {
      ok: false as const,
      code: 'INTERNAL' as const,
      message: 'Não foi possível salvar o Mídia Kit agora.',
    };
  }
}

export interface PublicEventMediaKitView {
  tenantName: string;
  eventId: string;
  eventSlug: string;
  eventTitle: string;
  kit: EventMediaKitRecord;
}

export async function getPublicEventMediaKit(input: {
  tenantId: string;
  eventSlug: string;
  allowDraft?: boolean;
  recordView?: boolean;
}): Promise<PublicEventMediaKitView | null> {
  return withTenant(input.tenantId, async (tx) => {
    const [event, tenant] = await Promise.all([
      tx.event.findFirst({
        where: { tenantId: input.tenantId, slug: input.eventSlug, deletedAt: null },
        select: { id: true, slug: true, title: true, coverImageUrl: true, logoUrl: true },
      }),
      tx.tenant.findUnique({
        where: { id: input.tenantId },
        select: { name: true },
      }),
    ]);

    if (!event) return null;

    const kitRow = await tx.eventMediaKit.findFirst({
      where: { tenantId: input.tenantId, eventId: event.id },
    });

    if (!kitRow) return null;
    if (!kitRow.isPublished && !input.allowDraft) return null;

    let viewCount = kitRow.viewCount;
    let lastViewedAt = kitRow.lastViewedAt;

    if (input.recordView && kitRow.isPublished) {
      const updated = await tx.eventMediaKit.update({
        where: { id: kitRow.id },
        data: {
          viewCount: { increment: 1 },
          lastViewedAt: new Date(),
        },
        select: { viewCount: true, lastViewedAt: true },
      });
      viewCount = updated.viewCount;
      lastViewedAt = updated.lastViewedAt;
    }

    return {
      tenantName: tenant?.name ?? 'Instituição',
      eventId: event.id,
      eventSlug: event.slug,
      eventTitle: event.title,
      kit: {
        id: kitRow.id,
        isPersisted: true,
        isPublished: kitRow.isPublished,
        publishedAtIso: kitRow.publishedAt?.toISOString() ?? null,
        layout: isMediaKitLayout(kitRow.layout) ? kitRow.layout : 'CORPORATE',
        primaryColor: sanitizeMediaKitColor(kitRow.primaryColor, MEDIA_KIT_DEFAULT_COLORS.primary),
        secondaryColor: sanitizeMediaKitColor(
          kitRow.secondaryColor,
          MEDIA_KIT_DEFAULT_COLORS.secondary,
        ),
        coverImageUrl: kitRow.coverImageUrl ?? event.coverImageUrl ?? null,
        avatarImageUrl: kitRow.avatarImageUrl ?? event.logoUrl ?? null,
        content: readMediaKitContent(kitRow.content, { brandName: event.title }),
        viewCount,
        lastViewedAtIso: lastViewedAt?.toISOString() ?? null,
      },
    };
  });
}

export type SubmitMediaKitInquiryResult =
  | { ok: true; inquiryId: string }
  | { ok: false; code: 'NOT_FOUND' | 'DISABLED' | 'INTERNAL'; message: string };

export async function submitMediaKitInquiry(input: {
  tenantId: string;
  eventSlug: string;
  contactName: string;
  companyName: string;
  email: string;
  phone?: string;
  interestedPackage?: string;
  message: string;
  rawIp?: string | null;
}): Promise<SubmitMediaKitInquiryResult> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const event = await tx.event.findFirst({
        where: { tenantId: input.tenantId, slug: input.eventSlug, deletedAt: null },
        select: { id: true },
      });

      if (!event) {
        return { ok: false as const, code: 'NOT_FOUND' as const, message: 'Evento não encontrado.' };
      }

      const kit = await tx.eventMediaKit.findFirst({
        where: { tenantId: input.tenantId, eventId: event.id, isPublished: true },
        select: { id: true, content: true },
      });

      if (!kit) {
        return {
          ok: false as const,
          code: 'NOT_FOUND' as const,
          message: 'Mídia Kit não encontrado ou não publicado.',
        };
      }

      const parsedContent = readMediaKitContent(kit.content);
      if (!parsedContent.contact.enableInquiryForm) {
        return {
          ok: false as const,
          code: 'DISABLED' as const,
          message: 'O envio de propostas por formulário está desativado neste Mídia Kit.',
        };
      }

      const inquiryId = randomUUID();
      await tx.mediaKitInquiry.create({
        data: {
          id: inquiryId,
          tenantId: input.tenantId,
          eventId: event.id,
          mediaKitId: kit.id,
          contactName: input.contactName.trim().slice(0, 160),
          companyName: input.companyName.trim().slice(0, 160),
          email: input.email.trim().toLowerCase().slice(0, 255),
          phone: input.phone?.trim().slice(0, 40) || null,
          interestedPackage: input.interestedPackage?.trim().slice(0, 120) || null,
          message: input.message.trim().slice(0, 2000),
          status: 'NEW',
          ipAddress: maskIpAddress(input.rawIp ?? null),
        },
      });

      return { ok: true as const, inquiryId };
    });
  } catch (error) {
    logger.error(`[media-kit] falha ao registrar proposta comercial: ${errorMessage(error)}`);
    return {
      ok: false as const,
      code: 'INTERNAL' as const,
      message: 'Não foi possível enviar sua proposta agora. Tente novamente em instantes.',
    };
  }
}

// ───────────────────────────────────────────────────────────────────────────────
//  FASE 152 — Exportação PDF, gestão de propostas e conversão em Patrocinador
// ───────────────────────────────────────────────────────────────────────────────

export type ExportMediaKitPdfResult =
  | { ok: true; pdf: Buffer; filename: string }
  | { ok: false; code: 'NOT_FOUND' | 'INTERNAL'; message: string };

export async function exportEventMediaKitPdf(input: {
  tenantId: string;
  tenantSlug: string;
  eventId: string;
  actorId: string;
  format: MediaKitPdfFormat;
}): Promise<ExportMediaKitPdfResult> {
  try {
    const data = await getEventMediaKitForEdit(input.tenantId, input.eventId);
    if (!data) {
      return { ok: false, code: 'NOT_FOUND', message: 'Evento não encontrado.' };
    }

    const publicPath = tenantPath(input.tenantSlug, `/eventos/${data.event.slug}/midiakit`);
    const publicUrl = `${publicBaseUrl()}${publicPath}`;

    const pdf = renderMediaKitPdf({
      format: input.format,
      layout: data.kit.layout,
      primaryColor: data.kit.primaryColor,
      secondaryColor: data.kit.secondaryColor,
      tenantName: data.tenantName,
      publicUrl,
      content: data.kit.content,
    });

    await withTenant(input.tenantId, async (tx) => {
      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorId,
          action: 'EXPORT',
          entityType: 'event_media_kit',
          entityId: data.kit.id ?? data.event.id,
          changes: {
            format: { from: null, to: input.format },
            layout: { from: null, to: data.kit.layout },
          },
        },
        tx,
      );
    });

    const suffix = input.format === 'presentation' ? 'apresentacao-16x9' : 'a4';
    return {
      ok: true,
      pdf,
      filename: `midiakit-${data.event.slug}-${suffix}.pdf`,
    };
  } catch (error) {
    logger.error(`[media-kit] falha ao exportar PDF: ${errorMessage(error)}`);
    return {
      ok: false,
      code: 'INTERNAL',
      message: 'Não foi possível gerar o PDF do Mídia Kit agora.',
    };
  }
}

export type UpdateMediaKitInquiryStatusResult =
  | { ok: true; inquiryId: string; status: MediaKitInquiryStatus }
  | { ok: false; code: 'NOT_FOUND' | 'INTERNAL'; message: string };

export async function updateMediaKitInquiryStatus(input: {
  tenantId: string;
  eventId: string;
  inquiryId: string;
  actorId: string;
  status: MediaKitInquiryStatus;
}): Promise<UpdateMediaKitInquiryStatusResult> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const existing = await tx.mediaKitInquiry.findFirst({
        where: { id: input.inquiryId, tenantId: input.tenantId, eventId: input.eventId },
        select: { id: true, status: true, companyName: true },
      });

      if (!existing) {
        return { ok: false as const, code: 'NOT_FOUND' as const, message: 'Proposta não encontrada.' };
      }

      await tx.mediaKitInquiry.update({
        where: { id: existing.id },
        data: { status: input.status },
      });

      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorId,
          action: 'UPDATE',
          entityType: 'media_kit_inquiry',
          entityId: existing.id,
          changes: {
            status: { from: existing.status, to: input.status },
          },
        },
        tx,
      );

      return { ok: true as const, inquiryId: existing.id, status: input.status };
    });
  } catch (error) {
    logger.error(`[media-kit] falha ao atualizar status da proposta: ${errorMessage(error)}`);
    return {
      ok: false as const,
      code: 'INTERNAL' as const,
      message: 'Não foi possível atualizar a situação da proposta agora.',
    };
  }
}

export type ConvertMediaKitInquiryResult =
  | { ok: true; sponsorId: string; sponsorName: string }
  | { ok: false; code: 'NOT_FOUND' | 'ALREADY_CONVERTED' | 'INTERNAL'; message: string };

export async function convertMediaKitInquiryToSponsor(input: {
  tenantId: string;
  eventId: string;
  inquiryId: string;
  actorId: string;
}): Promise<ConvertMediaKitInquiryResult> {
  try {
    return await withTenant(input.tenantId, async (tx) => {
      const inquiry = await tx.mediaKitInquiry.findFirst({
        where: { id: input.inquiryId, tenantId: input.tenantId, eventId: input.eventId },
      });

      if (!inquiry) {
        return { ok: false as const, code: 'NOT_FOUND' as const, message: 'Proposta não encontrada.' };
      }

      if (inquiry.status === 'CONVERTED') {
        return {
          ok: false as const,
          code: 'ALREADY_CONVERTED' as const,
          message: 'Esta proposta já foi convertida em patrocinador.',
        };
      }

      let matchedTierId: string | null = null;
      if (inquiry.interestedPackage?.trim()) {
        const tiers = await tx.sponsorTier.findMany({
          where: { tenantId: input.tenantId, eventId: input.eventId },
          select: { id: true, name: true },
        });
        const target = inquiry.interestedPackage.trim().toLowerCase();
        const found = tiers.find((t) => t.name.trim().toLowerCase() === target);
        matchedTierId = found?.id ?? null;
      }

      const sponsorId = randomUUID();
      const slug = buildSponsorSlugFromCompany(inquiry.companyName, sponsorId.slice(0, 6));

      await tx.sponsor.create({
        data: {
          id: sponsorId,
          tenantId: input.tenantId,
          eventId: input.eventId,
          tierId: matchedTierId,
          name: inquiry.companyName.trim().slice(0, 160),
          slug,
          description: `Convertido do Mídia Kit (${inquiry.interestedPackage || 'Cota sob consulta'}): ${inquiry.message.slice(0, 500)}`,
          contactName: inquiry.contactName.trim().slice(0, 160),
          contactEmail: inquiry.email.trim().toLowerCase().slice(0, 255),
          contactPhone: inquiry.phone?.trim().slice(0, 40) || null,
          isActive: true,
        },
      });

      await tx.mediaKitInquiry.update({
        where: { id: inquiry.id },
        data: { status: 'CONVERTED' },
      });

      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorId,
          action: 'CREATE',
          entityType: 'sponsor',
          entityId: sponsorId,
          changes: {
            name: { from: null, to: inquiry.companyName },
            sourceInquiryId: { from: null, to: inquiry.id },
          },
        },
        tx,
      );

      await recordAudit(
        {
          tenantId: input.tenantId,
          userId: input.actorId,
          action: 'UPDATE',
          entityType: 'media_kit_inquiry',
          entityId: inquiry.id,
          changes: {
            status: { from: inquiry.status, to: 'CONVERTED' },
            sponsorId: { from: null, to: sponsorId },
          },
        },
        tx,
      );

      return {
        ok: true as const,
        sponsorId,
        sponsorName: inquiry.companyName.trim(),
      };
    });
  } catch (error) {
    logger.error(`[media-kit] falha ao converter proposta em patrocinador: ${errorMessage(error)}`);
    return {
      ok: false as const,
      code: 'INTERNAL' as const,
      message: 'Não foi possível converter esta proposta em patrocinador agora.',
    };
  }
}
