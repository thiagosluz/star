import { notFound } from 'next/navigation';
import QRCode from 'qrcode';

import { getTenantContext } from '@/lib/events/event-repository';
import { getRequestContext, loadPrincipal } from '@/lib/auth/session';
import { can } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import {
  isMediaKitPdfFormat,
  type MediaKitPdfFormat,
} from '@/domain/sponsors/media-kit-rules';
import { publicBaseUrl } from '@/lib/public-url';
import { getPublicEventMediaKit } from '@/lib/sponsors/media-kit-service';
import { MediaKitPreview } from '@/components/sponsors/media-kit-preview';
import { MediaKitPrintControls } from '@/components/sponsors/media-kit-print-controls';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Mídia Kit para impressão', robots: { index: false, follow: false } };

/**
 * Visão dedicada de impressão / "Salvar como PDF" 100% fiel à prévia ao vivo.
 *
 * Renderiza o MESMO `<MediaKitPreview />` com capa, logotipo, gradientes,
 * ícones, gráficos e QR Code vetorial, aplicando `@page` exato (A4 ou 16:9)
 * e `print-color-adjust: exact`.
 */
export default async function PrintEventMediaKitPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; eventSlug: string }>;
  searchParams: Promise<{ formato?: string; auto?: string }>;
}) {
  const { tenantSlug, eventSlug } = await params;
  const query = await searchParams;
  const format: MediaKitPdfFormat = isMediaKitPdfFormat(query.formato) ? query.formato : 'a4';
  const autoPrint = query.auto === '1';

  const tenant = await getTenantContext(tenantSlug);
  if (!tenant) notFound();

  const ctx = await getRequestContext();
  const membership = ctx?.memberships.find((m) => m.tenantId === tenant.tenantId) ?? null;
  const principal =
    ctx && membership
      ? ctx.activeTenant?.tenantId === tenant.tenantId && ctx.principal
        ? ctx.principal
        : await loadPrincipal(ctx.user.id, tenant.tenantId, membership.status)
      : null;
  const canManage = principal
    ? can(principal, PERMISSIONS.SPONSOR_MANAGE, { scope: 'TENANT' })
    : false;

  const data = await getPublicEventMediaKit({
    tenantId: tenant.tenantId,
    eventSlug,
    allowDraft: canManage,
    recordView: false,
  });

  if (!data) notFound();

  const publicPath = tenantPath(tenantSlug, `/eventos/${eventSlug}/midiakit`);
  const publicUrl = `${publicBaseUrl()}${publicPath}`;
  const printBase = tenantPath(tenantSlug, `/eventos/${eventSlug}/midiakit/imprimir`);
  const backHref = canManage
    ? tenantPath(tenantSlug, `/administracao/eventos/${data.eventId}/midiakit`)
    : publicPath;

  const qrDataUrl = await QRCode.toDataURL(publicUrl, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 180,
  });

  const pageRule =
    format === 'presentation'
      ? '@page { size: 297mm 167mm landscape; margin: 8mm; }'
      : '@page { size: A4 portrait; margin: 10mm; }';

  return (
    <div className="min-h-screen bg-background text-foreground">
      <style>{`
        ${pageRule}
        @media print {
          html, body {
            background: white !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          section, header, article > div > section {
            break-inside: avoid;
            page-break-inside: avoid;
          }
        }
      `}</style>

      <MediaKitPrintControls
        format={format}
        backHref={backHref}
        a4Href={`${printBase}?formato=a4`}
        presentationHref={`${printBase}?formato=presentation`}
        autoPrint={autoPrint}
      />

      <main
        className={`mx-auto px-4 py-6 print:max-w-none print:p-0 ${
          format === 'presentation' ? 'max-w-6xl' : 'max-w-4xl'
        }`}
      >
        <MediaKitPreview
          tenantSlug={tenantSlug}
          layout={data.kit.layout}
          primaryColor={data.kit.primaryColor}
          secondaryColor={data.kit.secondaryColor}
          coverImageUrl={data.kit.coverImageUrl}
          avatarImageUrl={data.kit.avatarImageUrl}
          tenantName={data.tenantName}
          content={data.kit.content}
          inquirySlot={
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-background/80 p-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Versão interativa e proposta online
                </p>
                <p className="text-sm font-medium text-foreground">
                  Aponte a câmera para o QR Code para acessar este Mídia Kit online e enviar sua
                  proposta comercial.
                </p>
                <p className="break-all text-xs font-medium text-brand">{publicUrl}</p>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt="QR Code do link público do Mídia Kit"
                className="size-28 rounded-lg border border-border bg-white p-1"
              />
            </div>
          }
        />
      </main>
    </div>
  );
}
