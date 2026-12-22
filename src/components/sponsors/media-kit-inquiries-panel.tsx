'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ExternalLink,
  Inbox,
  Loader2,
  Mail,
  Phone,
  UserCheck,
} from 'lucide-react';

import {
  convertMediaKitInquiryToSponsorAction,
  updateMediaKitInquiryStatusAction,
} from '@/app/actions/media-kit-actions';
import {
  MEDIA_KIT_INQUIRY_STATUSES,
  MEDIA_KIT_INQUIRY_STATUS_META,
  type MediaKitInquiryStatus,
} from '@/domain/sponsors/media-kit-rules';
import { tenantPath } from '@/domain/tenancy/resolution';
import type { MediaKitInquiryItem } from '@/lib/sponsors/media-kit-service';
import { AppLink, Badge, Button, Select } from '@/components/ui';
import { PLATFORM_TIME_ZONE } from '@/domain/shared/intl-format';

/**
 * Caixa de entrada de propostas recebidas pelo link público do Mídia Kit
 * (FASE 152 · ADR-554).
 *
 * Permite atualizar o status da negociação e converter em 1 clique uma
 * proposta em um `Sponsor` real vinculado ao evento.
 */
export function MediaKitInquiriesPanel({
  tenantSlug,
  eventId,
  initialInquiries,
}: {
  tenantSlug: string;
  eventId: string;
  initialInquiries: MediaKitInquiryItem[];
}) {
  const router = useRouter();
  const [inquiries, setInquiries] = useState<MediaKitInquiryItem[]>(initialInquiries);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [, startTransition] = useTransition();

  const sponsorsHref = tenantPath(tenantSlug, `/administracao/eventos/${eventId}/patrocinadores`);

  function handleStatusChange(inquiryId: string, nextStatus: MediaKitInquiryStatus) {
    setBusyId(inquiryId);
    setFeedback(null);
    startTransition(async () => {
      const res = await updateMediaKitInquiryStatusAction({
        tenantSlug,
        eventId,
        inquiryId,
        status: nextStatus,
      });
      setBusyId(null);
      if (res.ok) {
        setInquiries((prev) =>
          prev.map((item) => (item.id === inquiryId ? { ...item, status: nextStatus } : item)),
        );
        setFeedback({ ok: true, message: res.message ?? 'Situação atualizada.' });
        router.refresh();
      } else {
        setFeedback({ ok: false, message: res.message ?? 'Não foi possível atualizar a situação.' });
      }
    });
  }

  function handleConvert(inquiryId: string) {
    setBusyId(inquiryId);
    setFeedback(null);
    startTransition(async () => {
      const res = await convertMediaKitInquiryToSponsorAction({
        tenantSlug,
        eventId,
        inquiryId,
      });
      setBusyId(null);
      if (res.ok) {
        setInquiries((prev) =>
          prev.map((item) => (item.id === inquiryId ? { ...item, status: 'CONVERTED' } : item)),
        );
        setFeedback({
          ok: true,
          message: res.message ?? 'Proposta convertida em patrocinador do evento.',
        });
        router.refresh();
      } else {
        setFeedback({
          ok: false,
          message: res.message ?? 'Não foi possível converter esta proposta agora.',
        });
      }
    });
  }

  return (
    <div className="space-y-3" data-testid="mediakit-inquiries-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Propostas recebidas pelo Mídia Kit
          </p>
          <p className="text-xs text-muted-foreground">
            Acompanhe o funil comercial e cadastre interessados como patrocinadores em 1 clique.
          </p>
        </div>
        <AppLink
          href={sponsorsHref}
          className="inline-flex min-h-6 items-center gap-1 text-xs font-medium text-brand hover:underline"
        >
          Ver patrocinadores
          <ExternalLink className="size-3" aria-hidden />
        </AppLink>
      </div>

      {feedback ? (
        <div
          role={feedback.ok ? 'status' : 'alert'}
          data-testid="mediakit-inquiry-action-feedback"
          className={`flex items-start gap-2 rounded-lg border border-border bg-background p-2.5 text-xs ${
            feedback.ok ? 'text-success-strong' : 'text-destructive'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          ) : (
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          )}
          <p className="font-medium">{feedback.message}</p>
        </div>
      ) : null}

      {inquiries.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-background/60 p-6 text-center">
          <Inbox className="mx-auto size-6 text-muted-foreground" aria-hidden />
          <p className="mt-2 text-sm font-medium text-foreground">Nenhuma proposta recebida ainda</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Publique o Mídia Kit e compartilhe o link público ou o PDF com QR Code para receber
            manifestações de interesse aqui.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {inquiries.map((inquiry) => {
            const meta = MEDIA_KIT_INQUIRY_STATUS_META[inquiry.status];
            const isBusy = busyId === inquiry.id;
            const isConverted = inquiry.status === 'CONVERTED';

            return (
              <div
                key={inquiry.id}
                data-testid={`mediakit-inquiry-card-${inquiry.id}`}
                data-status={inquiry.status}
                className="space-y-2.5 rounded-lg border border-border bg-background p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      <Building2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="truncate">{inquiry.companyName}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {inquiry.contactName}
                      {inquiry.interestedPackage ? ` · Cota: ${inquiry.interestedPackage}` : ''}
                    </p>
                  </div>

                  <Badge tone={meta.tone} size="sm">
                    {meta.label}
                  </Badge>
                </div>

                <p className="whitespace-pre-line text-xs leading-relaxed text-foreground">
                  {inquiry.message}
                </p>

                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <a
                    href={`mailto:${inquiry.email}`}
                    className="inline-flex min-h-6 items-center gap-1 hover:text-foreground hover:underline"
                  >
                    <Mail className="size-3" aria-hidden />
                    {inquiry.email}
                  </a>
                  {inquiry.phone ? (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="size-3" aria-hidden />
                      {inquiry.phone}
                    </span>
                  ) : null}
                  <span suppressHydrationWarning>
                    {new Date(inquiry.createdAtIso).toLocaleDateString('pt-BR', { timeZone: PLATFORM_TIME_ZONE })}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                  <Select
                    aria-label={`Situação da proposta de ${inquiry.companyName}`}
                    value={inquiry.status}
                    disabled={isBusy}
                    onChange={(e) =>
                      handleStatusChange(inquiry.id, e.target.value as MediaKitInquiryStatus)
                    }
                    className="h-8 w-auto text-xs"
                  >
                    {MEDIA_KIT_INQUIRY_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {MEDIA_KIT_INQUIRY_STATUS_META[st].label}
                      </option>
                    ))}
                  </Select>

                  {isConverted ? (
                    <AppLink
                      href={sponsorsHref}
                      className="inline-flex min-h-6 items-center gap-1.5 text-xs font-medium text-success-strong hover:underline"
                    >
                      <CheckCircle2 className="size-3.5" aria-hidden />
                      Ver em Patrocinadores
                    </AppLink>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      data-testid="mediakit-convert-sponsor"
                      onClick={() => handleConvert(inquiry.id)}
                    >
                      {isBusy ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden />
                      ) : (
                        <UserCheck className="size-3.5" aria-hidden />
                      )}
                      Converter em patrocinador
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
