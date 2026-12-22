import { NextResponse } from 'next/server';

import { safeDecodeURIComponent } from '@/domain/shared/safe-decode';
import { PUBLIC_FORM_LIMIT_MESSAGE } from '@/domain/platform/public-form-limit-rules';
import { getPublicCertificateDownloadUrl } from '@/lib/certificates/certificate-service';
import { consumePublicFormLimit } from '@/lib/http/public-form-limit';
import { BUCKETS, getObjectBuffer } from '@/lib/storage/s3-client';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Download público do certificado pelo código de validação
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ESTE ENDPOINT EXISTE (E POR QUE NÃO BASTA A PÁGINA)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O PDF vive no storage e é servido por URL ASSINADA e temporária — nenhum bucket
 *  é público, porque certificado contém dado pessoal. Esta rota é a ponte: recebe o
 *  código, confere o estado do documento e redireciona para a URL assinada.
 *
 *  A checagem de revogação acontece AQUI, e não só na página: quem guardou o link
 *  direto do download não pode continuar baixando um documento revogado.
 *
 *  O código é a credencial (está impresso no documento e no QR). Por isso ele é
 *  longo, sem caracteres ambíguos e com entropia criptográfica — e por isso esta
 *  rota não é indexável.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> },
): Promise<NextResponse> {
  const allowed = await consumePublicFormLimit({
    operation: 'CERTIFICATE_DOWNLOAD',
    target: 'certificados',
    headers: request.headers,
  });

  if (!allowed) {
    return NextResponse.json(
      { ok: false, code: 'RATE_LIMITED', message: PUBLIC_FORM_LIMIT_MESSAGE },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      },
    );
  }

  const { code } = await context.params;

  const result = await getPublicCertificateDownloadUrl(safeDecodeURIComponent(code) ?? '');

  if (!result.ok) {
    const status = result.code === 'NOT_FOUND' ? 404 : result.code === 'INVALID_CODE' ? 400 : 409;

    return NextResponse.json(
      {
        ok: false,
        code: result.code,
        message: result.message,
      },
      {
        status,
        headers: {
          // Documento com dado pessoal não pode ser indexado nem cacheado por proxy.
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      },
    );
  }

  const reqUrl = new URL(request.url);
  if (reqUrl.searchParams.get('stream') === '1') {
    const signedUrl = new URL(result.url);
    const bucket = BUCKETS.certificates();
    const prefix = `/${bucket}/`;
    const rawPath = signedUrl.pathname;
    const objectKey = rawPath.startsWith(prefix)
      ? decodeURIComponent(rawPath.slice(prefix.length))
      : decodeURIComponent(rawPath.replace(/^\/+/, ''));

    try {
      const pdfBuffer = await getObjectBuffer(bucket, objectKey);
      return new NextResponse(new Uint8Array(pdfBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${result.fileName}"`,
          'Cache-Control': 'no-store',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      });
    } catch {
      return NextResponse.json(
        { ok: false, code: 'STORAGE_UNAVAILABLE', message: 'Arquivo temporariamente indisponível.' },
        {
          status: 502,
          headers: {
            'Cache-Control': 'no-store',
            'X-Robots-Tag': 'noindex, nofollow',
          },
        },
      );
    }
  }

  /**
   * `redirect: 'manual'` mantém o redirecionamento no cliente: o usuário sai desta
   * aplicação direto para o storage, sem o PDF passar pelo processo Node.
   */
  return NextResponse.redirect(result.url, 302);
}
