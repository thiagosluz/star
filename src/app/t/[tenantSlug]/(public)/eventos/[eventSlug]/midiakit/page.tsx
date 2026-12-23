import type { Metadata } from 'next';
import { publicPageMetadata } from '@/domain/platform/public-metadata-rules';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, EyeOff, Printer } from 'lucide-react';

import { getTenantContext } from '@/lib/events/event-repository';
import { getRequestContext, loadPrincipal } from '@/lib/auth/session';
import { can } from '@/domain/rbac/authorization';
import { PERMISSIONS } from '@/domain/rbac/permissions';
import { tenantPath } from '@/domain/tenancy/resolution';
import { getPublicEventMediaKit } from '@/lib/sponsors/media-kit-service';
import { submitMediaKitInquiryAction } from '@/app/actions/media-kit-actions';
import { MediaKitPreview } from '@/components/sponsors/media-kit-preview';
import { MediaKitInquiryForm } from '@/components/sponsors/media-kit-inquiry-form';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenantSlug: string; eventSlug: string }>;
}): Promise<Metadata> {
  const { tenantSlug, eventSlug } = await params;
  const tenant = await getTenantContext(tenantSlug);
  if (!tenant) return { title: 'Mídia Kit' };

  const data = await getPublicEventMediaKit({
    tenantId: tenant.tenantId,
    eventSlug,
    allowDraft: false,
    recordView: false,
  });

  if (!data) return { title: 'Mídia Kit' };

  return publicPageMetadata({
    title: `Mídia Kit — ${data.kit.content.profile.brandName}`,
    description: data.kit.content.profile.bio,
    path: tenantPath(tenant.slug, `/eventos/${eventSlug}/midiakit`),
  });
}

export default async function PublicEventMediaKitPage({
  params,
}: {
  params: Promise<{ tenantSlug: string; eventSlug: string }>;
}) {
  const { tenantSlug, eventSlug } = await params;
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
    recordView: !canManage,
  });

  if (!data) notFound();

  const eventHref = tenantPath(tenantSlug, `/eventos/${eventSlug}`);
  const packageNames = data.kit.content.commercial.packages.map((pkg) => pkg.name);

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <Link
          href={eventHref}
          className="inline-flex min-h-6 items-center gap-1.5 font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Ver página do evento
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {!data.kit.isPublished && canManage ? (
            <span
              className="inline-flex min-h-6 items-center gap-1.5 rounded-full border border-warning/40 bg-warning-soft px-3 py-1 font-medium text-warning-strong"
              data-testid="mediakit-draft-banner"
            >
              <EyeOff className="size-3.5" aria-hidden />
              Prévia de rascunho — visível apenas para a equipe
            </span>
          ) : null}

          <Link
            href={tenantPath(tenantSlug, `/eventos/${eventSlug}/midiakit/imprimir?formato=a4`)}
            className="inline-flex min-h-6 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 font-medium text-foreground transition hover:bg-muted"
          >
            <Printer className="size-3.5" aria-hidden />
            Salvar em PDF
          </Link>
        </div>
      </div>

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
          data.kit.content.contact.enableInquiryForm ? (
            <MediaKitInquiryForm
              tenantSlug={tenantSlug}
              eventSlug={eventSlug}
              packageNames={packageNames}
              action={submitMediaKitInquiryAction}
            />
          ) : null
        }
      />
    </main>
  );
}
