import Link from 'next/link';

import { Card } from '@/components/ui';
import { CampaignSendForm } from '@/components/admin/campaign-send-form';

export function SegmentConfirmationCard({
  tenantSlug,
  eventId,
  editableHref,
  definicao,
  count,
  unsubscribed,
  preview,
}: {
  tenantSlug: string;
  eventId: string | null;
  editableHref: string;
  definicao: string;
  count: number;
  unsubscribed: number;
  preview: {
    subject: string;
    body: string;
    text: string;
    recipientLabel: string | null;
  };
}) {
  return (
    <Card className="space-y-4 p-4" data-testid="segment-confirmation">
      <h3 className="text-sm font-medium text-foreground">Confirmar o envio</h3>

      <div className="space-y-1 text-sm">
        <p className="text-muted-foreground">Assunto:</p>
        <p className="font-medium text-foreground" data-testid="segment-confirm-subject">
          {preview.subject}
        </p>
      </div>

      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          Prévia da mensagem com os dados reais da primeira pessoa da lista
          {preview.recipientLabel ? ` (${preview.recipientLabel})` : ''}:
        </p>
        <p
          className="whitespace-pre-wrap rounded-md border border-border bg-surface-low p-3 text-sm text-foreground"
          data-testid="segment-body-preview"
        >
          {preview.text}
        </p>
      </div>

      <p className="text-xs text-muted-foreground">
        Quer mudar o segmento ou o texto?{' '}
        <Link href={editableHref} className="underline" data-testid="segment-back-to-edit">
          Volte para a edição
        </Link>{' '}
        — nada foi enviado ainda.
      </p>

      <CampaignSendForm
        tenantSlug={tenantSlug}
        eventId={eventId}
        definicao={definicao}
        assunto={preview.subject}
        corpo={preview.body}
        recipientCount={count}
        unsubscribed={unsubscribed}
      />
    </Card>
  );
}
