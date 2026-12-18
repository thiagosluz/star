'use server';

import { z } from 'zod';

import { guardAction, type ActionGuardState } from '@/lib/auth/guard-action';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import {
  confirmTenantPageAssetUpload,
  isCardImageTarget,
  requestTenantPageAssetUpload,
} from '@/lib/tenancy/tenant-page-asset-service';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  ENVIO DA ARTE DA CARTA (frente 1:1 e verso 3:4)
 *
 *  A mesma esteira da capa da instituição (allowlist de tipo, magic bytes, checksum,
 *  conversão para WebP, acervo de mídia), com a permissão de quem CADASTRA cartas.
 *  A ação só devolve a URL: quem grava na carta é o "Salvar" do formulário — enviar
 *  uma imagem e desistir da edição não muda a carta.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
const tenantSlugSchema = z.string().trim().min(1).max(63);

const requestSchema = z.object({
  tenantSlug: tenantSlugSchema,
  target: z.string().trim().min(1).max(32),
  fileName: z.string().trim().min(1).max(300),
  mimeType: z.string().trim().max(120),
  sizeBytes: z.coerce.number().int().positive(),
  checksum: z.string().regex(/^[a-f0-9]{64}$/i, 'Checksum SHA-256 inválido.').optional(),
  magicBytes: z.array(z.coerce.number().int().min(0).max(255)).max(16).optional(),
});

export async function requestCardImageUploadAction(
  _prev: ActionGuardState | null,
  formData: FormData,
): Promise<ActionGuardState> {
  const magicRaw = formData.get('magicBytes');
  const parsed = requestSchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    target: formData.get('target'),
    fileName: formData.get('fileName'),
    mimeType: formData.get('mimeType') ?? '',
    sizeBytes: Number(formData.get('sizeBytes')),
    checksum: formData.get('checksum') ?? undefined,
    ...(typeof magicRaw === 'string' && magicRaw.length > 0 ? { magicBytes: magicRaw.split(',').map(Number) } : {}),
  });
  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message ?? 'Dados do envio inválidos.' };
  }
  if (!isCardImageTarget(parsed.data.target)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Destino de imagem desconhecido.' };
  }

  const context = await guardAction<ActionGuardState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.CARD_TEMPLATE_MANAGE,
  });
  if (!context.ok) return context.state;

  const result = await requestTenantPageAssetUpload({
    tenantId: context.tenantId,
    target: parsed.data.target,
    fileName: parsed.data.fileName,
    mimeType: parsed.data.mimeType,
    sizeBytes: parsed.data.sizeBytes,
    magicBytes: parsed.data.magicBytes ?? null,
    checksumSha256: parsed.data.checksum ?? null,
  });
  if (!result.ok) return result;

  return {
    ok: true,
    data: {
      uploadUrl: result.uploadUrl,
      objectKey: result.objectKey,
      bucket: result.bucket,
      requiredHeaders: result.requiredHeaders,
      mimeType: result.mimeType,
      maxBytes: result.maxBytes,
    },
  };
}

const confirmSchema = z.object({
  tenantSlug: tenantSlugSchema,
  target: z.string().trim().min(1).max(32),
  objectKey: z.string().trim().min(1).max(1024),
  bucket: z.string().trim().min(1).max(120),
  fileName: z.string().trim().min(1).max(300),
  mimeType: z.string().trim().max(120),
  sizeBytes: z.coerce.number().int().positive(),
  checksum: z.string().regex(/^[a-f0-9]{64}$/i, 'Checksum SHA-256 inválido.'),
});

export async function confirmCardImageUploadAction(
  _prev: ActionGuardState | null,
  formData: FormData,
): Promise<ActionGuardState> {
  const parsed = confirmSchema.safeParse({
    tenantSlug: formData.get('tenantSlug'),
    target: formData.get('target'),
    objectKey: formData.get('objectKey'),
    bucket: formData.get('bucket'),
    fileName: formData.get('fileName'),
    mimeType: formData.get('mimeType') ?? '',
    sizeBytes: Number(formData.get('sizeBytes')),
    checksum: formData.get('checksum'),
  });
  if (!parsed.success) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Dados da confirmação inválidos.' };
  }
  if (!isCardImageTarget(parsed.data.target)) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Destino de imagem desconhecido.' };
  }

  const context = await guardAction<ActionGuardState>({
    tenantSlug: parsed.data.tenantSlug,
    permission: PERMISSIONS.CARD_TEMPLATE_MANAGE,
  });
  if (!context.ok) return context.state;

  const result = await confirmTenantPageAssetUpload({
    tenantId: context.tenantId,
    actorId: context.userId,
    target: parsed.data.target,
    objectKey: parsed.data.objectKey,
    bucket: parsed.data.bucket,
    fileName: parsed.data.fileName,
    mimeType: parsed.data.mimeType,
    sizeBytes: parsed.data.sizeBytes,
    checksum: parsed.data.checksum,
  });
  if (!result.ok) return result;

  return {
    ok: true,
    message: 'Imagem enviada e guardada em WebP.',
    data: {
      url: result.url,
      objectKey: result.objectKey,
      sizeBytes: result.sizeBytes,
      sourceBytes: result.sourceBytes,
      sourceMime: result.sourceMime,
    },
  };
}
