'use client';

import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { CalendarDays, CheckCircle2, Clock, Hourglass, IdCard, Ticket, UserPlus } from 'lucide-react';

import { AppLink } from '@/components/ui/app-link';
import { useIsInteractive } from '@/hooks/use-is-interactive';
import { tenantPath } from '@/domain/tenancy/resolution';

import {
  registerForActivityAction,
  type RegistrationActionState,
} from '@/app/actions/registration-actions';
import {
  REGISTRATION_CONSENT_VERSION,
  REGISTRATION_DATA_CONSENT_TEXT,
  REGISTRATION_IMAGE_CONSENT_TEXT,
} from '@/domain/events/registration-consent-rules';

function SubmitButton({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="ef-button w-full sm:w-auto" disabled={pending}>
      <UserPlus className="size-4" aria-hidden />
      {pending ? pendingLabel : label}
    </button>
  );
}

/**
 * Formulário de inscrição em atividade.
 *
 * O consentimento de tratamento de dados (LGPD) é obrigatório e é validado no
 * SERVIDOR, não apenas aqui: desabilitar o botão no cliente é conveniência, a
 * regra vive na Server Action.
 */
export function RegistrationForm({
  tenantSlug,
  eventSlug,
  activitySlug,
  isWaitlist,
  alreadyRegistered,
  priorConsent = null,
}: {
  tenantSlug: string;
  eventSlug: string;
  activitySlug: string;
  isWaitlist: boolean;
  alreadyRegistered: 'PENDING' | 'CONFIRMED' | 'WAITLISTED' | null;
  /** F184: o aceite já gravado na inscrição do evento, no termo vigente. */
  priorConsent?: { consentImage: boolean } | null;
}) {
  const interactive = useIsInteractive();
  const [state, formAction] = useActionState<RegistrationActionState | null, FormData>(
    registerForActivityAction,
    null,
  );
  const [accessibilityNotes, setAccessibilityNotes] = useState('');
  const [consentData, setConsentData] = useState(false);
  const [consentImage, setConsentImage] = useState(false);

  // ── Já inscrito ────────────────────────────────────────────────────────────
  if (alreadyRegistered) {
    return (
      <div className="ef-card space-y-2 p-5">
        <p className="flex items-center gap-2 font-medium" data-testid="registration-status">
          {alreadyRegistered === 'PENDING' ? (
            <>
              <Hourglass className="size-4 text-warning-strong" aria-hidden />
              Vaga reservada — falta confirmar
            </>
          ) : alreadyRegistered === 'CONFIRMED' ? (
            <>
              <CheckCircle2 className="size-4 text-success-strong" aria-hidden />
              Inscrição confirmada
            </>
          ) : (
            <>
              <Clock className="size-4 text-warning-strong" aria-hidden />
              Você está na lista de espera
            </>
          )}
        </p>
        <p className="text-sm opacity-70">
          {/**
            * Quem confirma é a EQUIPE, no local combinado — a tela não oferece botão
            * nenhum: o caminho é ir até lá. O prazo e o checklist estão em
            * "Minhas inscrições", que é onde a pessoa volta para conferir.
            */}
          {alreadyRegistered === 'PENDING'
            ? 'A confirmação é registrada pela organização, no local indicado. Sem ela até o prazo, a vaga é liberada automaticamente. Acompanhe em "Minhas inscrições".'
            : alreadyRegistered === 'CONFIRMED'
              ? 'Você receberá as instruções de acesso e o certificado após a atividade.'
              : 'Avisaremos assim que uma vaga for liberada. A confirmação é automática e por ordem de chegada.'}
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-2" data-testid="registration-next-steps">
          <AppLink
            href={tenantPath(tenantSlug, '/minhas-inscricoes')}
            className="ef-button text-xs"
          >
            <Ticket className="size-3.5" aria-hidden />
            Minhas inscrições
          </AppLink>
          <AppLink
            href={tenantPath(tenantSlug, '/minha-agenda')}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
          >
            <CalendarDays className="size-3.5" aria-hidden />
            Minha agenda
          </AppLink>
          {alreadyRegistered === 'CONFIRMED' ? (
            <AppLink
              href={tenantPath(tenantSlug, '/meu-cracha')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
            >
              <IdCard className="size-3.5" aria-hidden />
              Meu crachá
            </AppLink>
          ) : null}
        </div>
      </div>
    );
  }

  // ── Resultado da ação ──────────────────────────────────────────────────────
  if (state?.ok) {
    return (
      <div className="ef-card space-y-3 p-5" data-testid="registration-success" data-registration-code={state.code}>
        <p className="flex items-center gap-2 font-medium">
          {state.code === 'PENDING' ? (
            <>
              <Hourglass className="size-4 text-warning-strong" aria-hidden />
              Vaga reservada — falta confirmar
            </>
          ) : state.code === 'CONFIRMED' ? (
            <>
              <CheckCircle2 className="size-4 text-success-strong" aria-hidden />
              Inscrição confirmada!
            </>
          ) : (
            <>
              <Clock className="size-4 text-warning-strong" aria-hidden />
              Você entrou na lista de espera
            </>
          )}
        </p>
        <p className="text-sm opacity-70">{state.message}</p>
        <div className="flex flex-wrap items-center gap-2 pt-1" data-testid="registration-next-steps">
          <AppLink
            href={tenantPath(tenantSlug, '/minhas-inscricoes')}
            className="ef-button text-xs"
            data-testid="registration-go-registrations"
          >
            <Ticket className="size-3.5" aria-hidden />
            Minhas inscrições
          </AppLink>
          <AppLink
            href={tenantPath(tenantSlug, '/minha-agenda')}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
            data-testid="registration-go-agenda"
          >
            <CalendarDays className="size-3.5" aria-hidden />
            Minha agenda
          </AppLink>
          {state.code === 'CONFIRMED' ? (
            <AppLink
              href={tenantPath(tenantSlug, '/meu-cracha')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted"
              data-testid="registration-go-badge"
            >
              <IdCard className="size-3.5" aria-hidden />
              Meu crachá
            </AppLink>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  O TEXTO SECUNDÁRIO DO FORMULÁRIO SAIU DA OPACIDADE (FASE 66)
     * ─────────────────────────────────────────────────────────────────────────────
     *  O formulário é um `.ef-card`, e sobre o cartão do tema o `opacity-60`
     *  media **4,17:1** no tema padrão claro (e 4,44:1 sobre o fundo, na mesma
     *  página) — abaixo dos 4,5:1 do AA. O papel do tema que passa nas duas
     *  superfícies é `.ef-muted-on-card` (70% da tinta: 5,84:1 sobre o cartão),
     *  preso em `tests/unit/f66-contraste-do-rotulo.test.ts`.
     */
    <form
      action={interactive ? formAction : `/api/t/${encodeURIComponent(tenantSlug)}/inscricoes/acao`}
      method={interactive ? undefined : 'post'}
      className="ef-card space-y-4 p-5"
      data-testid="activity-registration-form"
    >
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="eventSlug" value={eventSlug} />
      <input type="hidden" name="activitySlug" value={activitySlug} />
      <input type="hidden" name="kind" value="activity" />
      <input
        type="hidden"
        name="returnTo"
        value={tenantPath(tenantSlug, `/eventos/${eventSlug}/atividades/${activitySlug}`)}
      />

      {state && !state.ok && state.message ? (
        <p role="alert" className="ef-badge w-full text-destructive" data-testid="registration-error">
          {state.message}
        </p>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="accessibilityNotes" className="text-sm font-medium">
          Necessidades de acessibilidade ou restrições alimentares{' '}
          <span className="ef-muted-on-card font-normal">(opcional)</span>
        </label>
        <textarea
          id="accessibilityNotes"
          name="accessibilityNotes"
          rows={2}
          maxLength={600}
          value={accessibilityNotes}
          onChange={(event) => setAccessibilityNotes(event.target.value)}
          className="w-full px-3 py-2 text-sm"
          style={{
            borderRadius: 'var(--ef-radius)',
            border: '1px solid color-mix(in oklab, var(--ef-text) 20%, transparent)',
            backgroundColor: 'transparent',
          }}
          placeholder="Ex.: intérprete de Libras, rampa de acesso, opção vegana"
        />
      </div>

      {priorConsent ? (
        <p className="ef-muted-on-card text-xs" data-testid="registration-consent-reused">
          <input type="hidden" name="reuseEventConsent" value="1" />
          Seus consentimentos (termo {REGISTRATION_CONSENT_VERSION}) já foram registrados na
          inscrição do evento e valem para esta atividade
          {priorConsent.consentImage ? ', inclusive o uso de imagem' : ''}.
        </p>
      ) : (
      <fieldset className="space-y-2.5">
        <legend className="mb-1 text-sm font-medium">
          Consentimentos{' '}
          <span className="ef-muted-on-card text-xs font-normal">
            (termo {REGISTRATION_CONSENT_VERSION})
          </span>
        </legend>

        <label className="flex items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            name="consentData"
            checked={consentData}
            onChange={(event) => setConsentData(event.target.checked)}
            className="mt-0.5"
            required
          />
          <span>
            {REGISTRATION_DATA_CONSENT_TEXT}{' '}
            <span className="ef-muted-on-card">(obrigatório)</span>
          </span>
        </label>

        <label className="flex items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            name="consentImage"
            checked={consentImage}
            onChange={(event) => setConsentImage(event.target.checked)}
            className="mt-0.5"
          />
          <span>
            {REGISTRATION_IMAGE_CONSENT_TEXT}{' '}
            <span className="ef-muted-on-card">(opcional)</span>
          </span>
        </label>
      </fieldset>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <p className="ef-muted-on-card text-xs">
          {isWaitlist
            ? 'A atividade está lotada. Você entrará na lista de espera.'
            : 'Sua vaga é reservada no momento da confirmação.'}
        </p>
        <SubmitButton
          label={isWaitlist ? 'Entrar na lista de espera' : 'Confirmar inscrição'}
          pendingLabel="Processando…"
        />
      </div>
    </form>
  );
}
