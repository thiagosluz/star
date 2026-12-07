'use client';

import { useActionState } from 'react';
import { Award } from 'lucide-react';

import type { SpeakerActionState } from '@/app/actions/speaker-actions';
import { SubmitButton as UiSubmitButton } from '@/components/ui';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  BOTÃO DE EMISSÃO DO CERTIFICADO DE PALESTRANTE (FASE 25)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE UM BOTÃO E NÃO O FORMULÁRIO DE ESCOLHA DE TIPO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Na tela "Meus certificados" a pessoa escolhe evento E tipo, porque pode ter
 *  direito a vários. Aqui não há escolha: o evento já está definido pela linha e o
 *  tipo é sempre `SPEAKER`. Um formulário de seleção com uma opção só seria um passo
 *  a mais para chegar ao mesmo lugar.
 *
 *  O botão só existe quando os fatos fecham (F185 · ADR-662): antes, ele aparecia
 *  ao lado de "Emissão indisponível por enquanto" E da razão do domínio ("emitido após
 *  o término do evento") — três frases para dizer "ainda não". A razão basta, e quem a
 *  mostra é a página. O servidor reconfere de qualquer forma.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
function SubmitButton({ label }: { label: string }) {
  return (
    <UiSubmitButton
      label={label}
      pendingLabel="Emitindo…"
      icon={<Award className="size-4" aria-hidden />}
      data-testid="emit-speaker-certificate"
      className="h-auto rounded-md px-4 py-2 transition hover:opacity-90 disabled:opacity-60"
    />
  );
}

export function CertificateRequestButton({
  tenantSlug,
  eventId,
  kind,
  label,
  action,
}: {
  tenantSlug: string;
  eventId: string;
  kind: string;
  label: string;
  action: (
    prev: SpeakerActionState | null,
    formData: FormData,
  ) => Promise<SpeakerActionState>;
}) {
  const [state, formAction] = useActionState<SpeakerActionState | null, FormData>(action, null);

  return (
    <div className="space-y-2">
      <form action={formAction} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="tenantSlug" value={tenantSlug} />
        <input type="hidden" name="eventId" value={eventId} />
        <input type="hidden" name="kind" value={kind} />

        <SubmitButton label={label} />
      </form>

      {state ? (
        <p
          role={state.ok ? 'status' : 'alert'}
          data-testid="speaker-certificate-feedback"
          className={`text-sm ${state.ok ? 'text-success-strong' : 'text-destructive'}`}
        >
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
