'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { AlertCircle, CheckCircle2, Loader2, Send } from 'lucide-react';

import type { MediaKitActionState } from '@/app/actions/media-kit-actions';
import { Button, Field, Input, Select, Textarea, fieldAria } from '@/components/ui';

function SubmitInquiryButton() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" size="sm" disabled={pending} data-testid="mediakit-inquiry-submit">
      {pending ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
      ) : (
        <Send className="size-3.5" aria-hidden />
      )}
      {pending ? 'Enviando proposta…' : 'Enviar interesse em patrocínio'}
    </Button>
  );
}

export function MediaKitInquiryForm({
  tenantSlug,
  eventSlug,
  packageNames,
  action,
}: {
  tenantSlug: string;
  eventSlug: string;
  packageNames: readonly string[];
  action: (
    prev: MediaKitActionState | null,
    formData: FormData,
  ) => Promise<MediaKitActionState>;
}) {
  const [state, formAction] = useActionState<MediaKitActionState | null, FormData>(action, null);

  if (state?.ok) {
    return (
      <div
        role="status"
        data-testid="mediakit-inquiry-feedback"
        className="flex items-start gap-2 rounded-lg border border-success/40 bg-success-soft p-4 text-sm text-success-strong"
      >
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p className="font-medium">{state.message}</p>
      </div>
    );
  }

  return (
    <form
      action={formAction}
      className="space-y-3 rounded-lg border border-border bg-card p-4"
      data-testid="mediakit-inquiry-form"
    >
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="eventSlug" value={eventSlug} />
      {/* Honeypot invisível contra preenchimento automatizado */}
      <input
        type="text"
        name="websiteHp"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="contactName" label="Seu nome" required>
          <Input
            {...fieldAria('contactName')}
            required
            placeholder="Ex.: Mariana Silva"
            data-testid="mediakit-inquiry-name"
          />
        </Field>
        <Field name="companyName" label="Empresa / Marca" required>
          <Input
            {...fieldAria('companyName')}
            required
            placeholder="Ex.: Tech Brasil S/A"
            data-testid="mediakit-inquiry-company"
          />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="email" label="E-mail corporativo" required>
          <Input
            {...fieldAria('email')}
            type="email"
            required
            placeholder="contato@empresa.com.br"
            data-testid="mediakit-inquiry-email"
          />
        </Field>
        <Field name="phone" label="WhatsApp / Telefone">
          <Input
            {...fieldAria('phone')}
            type="tel"
            placeholder="(71) 99999-0000"
            data-testid="mediakit-inquiry-phone"
          />
        </Field>
      </div>

      {packageNames.length > 0 ? (
        <Field name="interestedPackage" label="Cota ou formato de interesse">
          <Select {...fieldAria('interestedPackage')} data-testid="mediakit-inquiry-package">
            <option value="">Quero conhecer as opções disponíveis</option>
            {packageNames.map((pkg) => (
              <option key={pkg} value={pkg}>
                {pkg}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}

      <Field name="message" label="Mensagem ou proposta" required>
        <Textarea
          {...fieldAria('message')}
          required
          rows={3}
          placeholder="Conte brevemente os objetivos da sua marca no evento…"
          data-testid="mediakit-inquiry-message"
        />
      </Field>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitInquiryButton />
        {state && !state.ok ? (
          <p
            role="alert"
            data-testid="mediakit-inquiry-feedback"
            className="flex items-start gap-1.5 text-xs text-destructive"
          >
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
