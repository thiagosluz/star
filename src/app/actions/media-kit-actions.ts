'use server';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Server Actions — Mídia Kit de Patrocínio (FASE 151 · ADR-550)
 *
 *  • `saveEventMediaKitAction`: salva layout, cores, imagens, publicação e os 6
 *    blocos estruturados (`PERMISSIONS.SPONSOR_MANAGE`, escopos `TENANT` | `EVENT`).
 *  • `submitMediaKitInquiryAction`: porta pública do formulário rápido de
 *    interesse em patrocínio (com honeypot anti-bot e IP mascarado LGPD).
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { z } from 'zod';

import { guardAction, type ActionGuardState } from '@/lib/auth/guard-action';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import {
  MEDIA_KIT_DEFAULT_COLORS,
  MEDIA_KIT_INQUIRY_STATUSES,
  MEDIA_KIT_LAYOUTS,
  readMediaKitContent,
  sanitizeMediaKitColor,
  sanitizeMediaKitUrl,
  type MediaKitInquiryStatus,
  type MediaKitLayout,
} from '@/domain/sponsors/media-kit-rules';
import {
  MEDIA_KIT_BIO_TONES,
  improveMediaKitBioLocal,
  type MediaKitBioTone,
} from '@/domain/sponsors/media-kit-assist-rules';
import { getTenantContext } from '@/lib/events/event-repository';
import { PUBLIC_FORM_LIMIT_MESSAGE } from '@/domain/platform/public-form-limit-rules';
import { consumePublicFormLimit } from '@/lib/http/public-form-limit';
import { readRequestMeta } from '@/lib/http/request-meta';
import {
  convertMediaKitInquiryToSponsor,
  saveEventMediaKit,
  submitMediaKitInquiry,
  updateMediaKitInquiryStatus,
} from '@/lib/sponsors/media-kit-service';

export type MediaKitActionState = ActionGuardState;

const saveMediaKitSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  eventId: z.string().uuid(),
  layout: z.enum(MEDIA_KIT_LAYOUTS).default('CORPORATE'),
  primaryColor: z.string().trim().max(40).optional(),
  secondaryColor: z.string().trim().max(40).optional(),
  coverImageUrl: z.string().trim().max(500).optional(),
  avatarImageUrl: z.string().trim().max(500).optional(),
  isPublished: z.enum(['true', 'false']).default('false'),
  contentJson: z.string().min(2).max(120_000),
});

export async function saveEventMediaKitAction(
  _prev: MediaKitActionState | null,
  formData: FormData,
): Promise<MediaKitActionState> {
  const parsed = saveMediaKitSchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    eventId: formData.get('eventId'),
    layout: formData.get('layout') || 'CORPORATE',
    primaryColor: (formData.get('primaryColor') as string) || undefined,
    secondaryColor: (formData.get('secondaryColor') as string) || undefined,
    coverImageUrl: (formData.get('coverImageUrl') as string) || undefined,
    avatarImageUrl: (formData.get('avatarImageUrl') as string) || undefined,
    isPublished: formData.get('isPublished') === 'true' ? 'true' : 'false',
    contentJson: formData.get('contentJson'),
  });

  if (!parsed.success) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Revise os campos do Mídia Kit antes de salvar.',
    };
  }

  let parsedContentJson: unknown;
  try {
    parsedContentJson = JSON.parse(parsed.data.contentJson);
  } catch {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Os dados estruturados do Mídia Kit estão em formato inválido.',
    };
  }

  const auth = await guardAction<MediaKitActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.SPONSOR_MANAGE,
    eventId: parsed.data.eventId,
    allowedScopes: ['TENANT', 'EVENT'],
  });

  if (!auth.ok) return auth.state;

  const content = readMediaKitContent(parsedContentJson);

  const result = await saveEventMediaKit({
    tenantId: auth.tenantId,
    eventId: parsed.data.eventId,
    actorId: auth.userId,
    layout: parsed.data.layout as MediaKitLayout,
    primaryColor: sanitizeMediaKitColor(parsed.data.primaryColor, MEDIA_KIT_DEFAULT_COLORS.primary),
    secondaryColor: sanitizeMediaKitColor(
      parsed.data.secondaryColor,
      MEDIA_KIT_DEFAULT_COLORS.secondary,
    ),
    coverImageUrl: sanitizeMediaKitUrl(parsed.data.coverImageUrl) || null,
    avatarImageUrl: sanitizeMediaKitUrl(parsed.data.avatarImageUrl) || null,
    isPublished: parsed.data.isPublished === 'true',
    content,
  });

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/midiakit`),
  );
  revalidatePath(
    tenantPath(
      parsed.data.tenantSlug,
      `/administracao/eventos/${parsed.data.eventId}/patrocinadores`,
    ),
  );
  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/eventos/${result.eventSlug}/midiakit`),
  );

  return {
    ok: true,
    message: result.isPublished
      ? 'Mídia Kit salvo e publicado! O link público já reflete as alterações.'
      : 'Rascunho do Mídia Kit salvo. Ative a publicação quando quiser liberar o link público.',
    data: {
      kitId: result.kitId,
      isPublished: result.isPublished,
    },
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  Formulário público de proposta comercial
// ───────────────────────────────────────────────────────────────────────────────
const inquirySchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  eventSlug: z.string().trim().min(1).max(120),
  contactName: z.string().trim().min(2, 'Informe seu nome.').max(160),
  companyName: z.string().trim().min(2, 'Informe a empresa ou organização.').max(160),
  email: z.string().trim().email('Informe um e-mail válido.').max(255),
  phone: z.string().trim().max(40).optional(),
  interestedPackage: z.string().trim().max(120).optional(),
  message: z.string().trim().min(10, 'Descreva brevemente sua proposta (mínimo 10 caracteres).').max(2000),
  websiteHp: z.string().max(100).optional(),
});

export async function submitMediaKitInquiryAction(
  _prev: MediaKitActionState | null,
  formData: FormData,
): Promise<MediaKitActionState> {
  const parsed = inquirySchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    eventSlug: formData.get('eventSlug'),
    contactName: formData.get('contactName'),
    companyName: formData.get('companyName'),
    email: formData.get('email'),
    phone: (formData.get('phone') as string) || undefined,
    interestedPackage: (formData.get('interestedPackage') as string) || undefined,
    message: formData.get('message'),
    websiteHp: (formData.get('websiteHp') as string) || undefined,
  });

  if (!parsed.success) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: parsed.error.issues[0]?.message ?? 'Revise os dados da proposta.',
    };
  }

  // Honeypot anti-bot silencioso: bots que preenchem campo invisível recebem ok sem gravar.
  if (parsed.data.websiteHp && parsed.data.websiteHp.trim().length > 0) {
    return {
      ok: true,
      message: 'Proposta enviada com sucesso! A organização entrará em contato em breve.',
    };
  }

  const tenant = await getTenantContext(parsed.data.tenantSlug);
  if (!tenant) {
    return { ok: false, code: 'NOT_FOUND', message: 'Instituição não encontrada.' };
  }

  const allowed = await consumePublicFormLimit({
    operation: 'MEDIA_KIT_INQUIRY',
    target: `${tenant.tenantId}:${parsed.data.eventSlug}`,
    headers: await headers(),
  });
  if (!allowed) return { ok: false, code: 'RATE_LIMITED', message: PUBLIC_FORM_LIMIT_MESSAGE };

  const meta = await readRequestMeta();
  const result = await submitMediaKitInquiry({
    tenantId: tenant.tenantId,
    eventSlug: parsed.data.eventSlug,
    contactName: parsed.data.contactName,
    companyName: parsed.data.companyName,
    email: parsed.data.email,
    phone: parsed.data.phone,
    interestedPackage: parsed.data.interestedPackage,
    message: parsed.data.message,
    rawIp: meta.ipAddress,
  });

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  return {
    ok: true,
    message: 'Proposta enviada com sucesso! A organização do evento entrará em contato em breve.',
    data: { inquiryId: result.inquiryId },
  };
}

// ───────────────────────────────────────────────────────────────────────────────
//  FASE 152 — Assistente "Melhorar texto" da Bio
// ───────────────────────────────────────────────────────────────────────────────
const improveBioSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  eventId: z.string().uuid(),
  brandName: z.string().trim().max(160),
  niche: z.string().trim().max(120),
  location: z.string().trim().max(120),
  eventPeriodLabel: z.string().trim().max(120),
  currentBio: z.string().max(1200),
  expectedAudience: z.coerce.number().int().min(0).max(10_000_000).default(0),
  averageReach: z.coerce.number().int().min(0).max(100_000_000).default(0),
  engagementRate: z.coerce.number().min(0).max(100).default(0),
  contentHours: z.coerce.number().int().min(0).max(2000).default(0),
  pastEditions: z.coerce.number().int().min(0).max(500).default(0),
  tone: z.enum(MEDIA_KIT_BIO_TONES).default('EXECUTIVE'),
});

export type ImproveBioResult =
  | { ok: true; bio: string; source: 'local' | 'ai' }
  | { ok: false; message: string };

export async function improveMediaKitBioAction(input: {
  tenantSlug: string;
  eventId: string;
  brandName: string;
  niche: string;
  location: string;
  eventPeriodLabel: string;
  currentBio: string;
  expectedAudience: number;
  averageReach: number;
  engagementRate: number;
  contentHours: number;
  pastEditions: number;
  tone: MediaKitBioTone;
}): Promise<ImproveBioResult> {
  const parsed = improveBioSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: 'Dados insuficientes para melhorar o texto agora.' };
  }

  const auth = await guardAction<MediaKitActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.SPONSOR_MANAGE,
    eventId: parsed.data.eventId,
    allowedScopes: ['TENANT', 'EVENT'],
  });
  if (!auth.ok) {
    return { ok: false, message: auth.state.message ?? 'Sem permissão para editar o Mídia Kit.' };
  }

  const localSuggestion = improveMediaKitBioLocal(parsed.data);

  // Integração opcional por provedor de IA quando OPENAI_API_KEY estiver configurada.
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (apiKey) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MEDIA_KIT_MODEL?.trim() || 'gpt-4o-mini',
          temperature: 0.5,
          max_tokens: 260,
          messages: [
            {
              role: 'system',
              content:
                'Você é um redator comercial brasileiro especialista em patrocínio de eventos. Reescreva a bio em 1 parágrafo objetivo, persuasivo e sem exageros (máximo 550 caracteres), em português do Brasil.',
            },
            {
              role: 'user',
              content: `Tom desejado: ${parsed.data.tone}. Rascunho base: ${localSuggestion}`,
            },
          ],
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const json = (await res.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        const aiText = json.choices?.[0]?.message?.content?.trim();
        if (aiText && aiText.length >= 30) {
          return { ok: true, bio: aiText.slice(0, 1150), source: 'ai' };
        }
      }
    } catch {
      // Falha de rede ou timeout cai silenciosamente para o assistente local determinístico.
    }
  }

  return { ok: true, bio: localSuggestion, source: 'local' };
}

// ───────────────────────────────────────────────────────────────────────────────
//  FASE 152 — Gestão de propostas recebidas e conversão em 1 clique para Sponsor
// ───────────────────────────────────────────────────────────────────────────────
const updateInquiryStatusSchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  eventId: z.string().uuid(),
  inquiryId: z.string().uuid(),
  status: z.enum(MEDIA_KIT_INQUIRY_STATUSES),
});

export async function updateMediaKitInquiryStatusAction(input: {
  tenantSlug: string;
  eventId: string;
  inquiryId: string;
  status: MediaKitInquiryStatus;
}): Promise<MediaKitActionState> {
  const parsed = updateInquiryStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Situação de proposta inválida.' };
  }

  const auth = await guardAction<MediaKitActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.SPONSOR_MANAGE,
    eventId: parsed.data.eventId,
    allowedScopes: ['TENANT', 'EVENT'],
  });
  if (!auth.ok) return auth.state;

  const result = await updateMediaKitInquiryStatus({
    tenantId: auth.tenantId,
    eventId: parsed.data.eventId,
    inquiryId: parsed.data.inquiryId,
    actorId: auth.userId,
    status: parsed.data.status,
  });

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/midiakit`),
  );

  return {
    ok: true,
    message: 'Situação da proposta atualizada.',
    data: { inquiryId: result.inquiryId, status: result.status },
  };
}

const convertInquirySchema = z.object({
  tenantSlug: z.string().trim().min(1).max(63),
  eventId: z.string().uuid(),
  inquiryId: z.string().uuid(),
});

export async function convertMediaKitInquiryToSponsorAction(input: {
  tenantSlug: string;
  eventId: string;
  inquiryId: string;
}): Promise<MediaKitActionState> {
  const parsed = convertInquirySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Proposta inválida para conversão.' };
  }

  const auth = await guardAction<MediaKitActionState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.SPONSOR_MANAGE,
    eventId: parsed.data.eventId,
    allowedScopes: ['TENANT', 'EVENT'],
  });
  if (!auth.ok) return auth.state;

  const result = await convertMediaKitInquiryToSponsor({
    tenantId: auth.tenantId,
    eventId: parsed.data.eventId,
    inquiryId: parsed.data.inquiryId,
    actorId: auth.userId,
  });

  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }

  revalidatePath(
    tenantPath(parsed.data.tenantSlug, `/administracao/eventos/${parsed.data.eventId}/midiakit`),
  );
  revalidatePath(
    tenantPath(
      parsed.data.tenantSlug,
      `/administracao/eventos/${parsed.data.eventId}/patrocinadores`,
    ),
  );

  return {
    ok: true,
    message: `"${result.sponsorName}" foi cadastrado como patrocinador do evento.`,
    data: { sponsorId: result.sponsorId, sponsorName: result.sponsorName },
  };
}
