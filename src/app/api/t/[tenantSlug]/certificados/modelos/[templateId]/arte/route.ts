import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';

import {
  BACKGROUND_TOO_LARGE_MESSAGE,
  backgroundUploadBodyVerdict,
  certificateTemplatesPath,
} from '@/domain/certificates/background-upload-rules';
import { buildTemplateEditHref } from '@/domain/certificates/certificate-studio-rules';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { isUuid } from '@/domain/validation/id-rules';
import { tenantApiError } from '@/lib/api/tenant-api-error';
import { guardEventAction } from '@/lib/auth/guard-action';
import {
  getCertificateTemplate,
  readTemplateBackground,
  setTemplateBackground,
  templateBackgroundVersion,
} from '@/lib/certificates/certificate-template-service';
import { assertSameOriginPost, redirectSeeOther } from '@/lib/http/native-form-post';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * ─── ARTE DE FUNDO DO CERTIFICADO (FASE 198 · ADR-712) ───────────────────────
 *  `POST /api/t/<slug>/certificados/modelos/<templateId>/arte` (multipart)
 *
 *  Os BYTES passam pela aplicação porque a validação precisa deles (assinatura do
 *  arquivo, medidas, RGB). A ordem é a proteção: origem, sessão e tamanho declarado são
 *  conferidos ANTES de ler o corpo.
 *
 *  Com JavaScript a tela pede JSON; o formulário comum recebe 303 de volta ao modelo.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ tenantSlug: string; templateId: string }> },
): Promise<Response> {
  const originError = assertSameOriginPost(request);
  if (originError) return originError;

  const { tenantSlug, templateId } = await context.params;
  if (!isUuid(templateId)) {
    return tenantApiError(404, 'NOT_FOUND', 'Modelo não encontrado.');
  }

  /** O evento vai na URL para o retorno saber a tela mesmo quando o corpo é recusado. */
  const evento = new URL(request.url).searchParams.get('evento');
  if (evento) {
    if (!isUuid(evento)) {
      return tenantApiError(404, 'NOT_FOUND', 'Evento não encontrado.');
    }
  }
  /** `null` = modelo padrão da instituição. */
  const eventId = evento || null;

  const auth = await guardEventAction({
    tenantSlug,
    permission: PERMISSIONS.EVENT_MANAGE,
    refs: { certificateTemplate: templateId },
  });
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, code: auth.state.code, message: auth.state.message },
      { status: auth.state.code === 'NOT_AUTHENTICATED' ? 401 : 403 },
    );
  }

  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json');
  const editHref = buildTemplateEditHref(certificateTemplatesPath(tenantSlug, eventId), templateId);

  const respond = (
    status: number,
    body: { ok: boolean; code?: string; message: string; details?: readonly string[] },
  ): Response =>
    wantsJson
      ? NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
      : redirectSeeOther(`${editHref}?arte=${body.ok ? 'ok' : (body.code ?? 'INTERNAL')}`);

  const size = backgroundUploadBodyVerdict(request.headers.get('content-length'));
  if (size !== 'OK') {
    return respond(size === 'TOO_LARGE' ? 413 : 411, {
      ok: false,
      code: size === 'TOO_LARGE' ? 'PAYLOAD_TOO_LARGE' : 'LENGTH_REQUIRED',
      message: size === 'TOO_LARGE' ? BACKGROUND_TOO_LARGE_MESSAGE : 'O envio não informou o tamanho do arquivo.',
    });
  }

  let file: FormDataEntryValue | null = null;
  try {
    file = (await request.formData()).get('background');
  } catch {
    file = null;
  }

  if (!(file instanceof File) || file.size === 0) {
    return respond(400, {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Escolha o arquivo da arte de fundo.',
    });
  }

  const result = await setTemplateBackground({
    tenantId: auth.tenantId,
    templateId,
    bytes: new Uint8Array(await file.arrayBuffer()),
    eventId,
  });

  if (!result.ok) {
    return respond(result.code === 'NOT_FOUND' ? 404 : 422, {
      ok: false,
      code: result.code,
      message: result.message,
      details: result.details,
    });
  }

  revalidatePath(certificateTemplatesPath(tenantSlug, eventId));
  revalidatePath(editHref);

  return respond(200, { ok: true, message: 'Arte de fundo aplicada ao modelo.' });
}

/**
 * ─── A ARTE PARA O EDITOR (FASE 202 · ADR-735) ───────────────────────────────
 *  `GET /api/t/<slug>/certificados/modelos/<templateId>/arte?v=<versão>`
 *
 *  O editor a embutia três vezes no HTML. Servida aqui, ela passa pela mesma permissão de
 *  quem edita e fica no navegador da pessoa: `private`, nunca em cache compartilhado.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ tenantSlug: string; templateId: string }> },
): Promise<Response> {
  const { tenantSlug, templateId } = await context.params;
  if (!isUuid(templateId)) return tenantApiError(404, 'NOT_FOUND', 'Modelo não encontrado.');

  const auth = await guardEventAction({
    tenantSlug,
    permission: PERMISSIONS.EVENT_MANAGE,
    refs: { certificateTemplate: templateId },
  });
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, code: auth.state.code, message: auth.state.message },
      { status: auth.state.code === 'NOT_AUTHENTICATED' ? 401 : 403 },
    );
  }

  const template = await getCertificateTemplate(auth.tenantId, templateId);
  const bytes = template ? await readTemplateBackground(template.layout).catch(() => null) : null;
  if (!template || !bytes) return tenantApiError(404, 'NOT_FOUND', 'Este modelo não tem arte de fundo.');

  /** Só o endereço com a versão CERTA pode ser guardado para sempre. */
  const current = new URL(request.url).searchParams.get('v') === templateBackgroundVersion(template.layout);

  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'image/jpeg',
      'Content-Length': String(bytes.byteLength),
      'Cache-Control': current ? 'private, max-age=31536000, immutable' : 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
