'use client';

import { useActionState, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';

import { Button, Field, Input } from '@/components/ui';
import { AccountFormFeedback as Feedback, type AccountFormAction as Action } from './account-feedback';

export function AccountProfileForm({
  currentName,
  action,
}: {
  currentName: string;
  action: Action;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [name, setName] = useState(() => state?.values?.name ?? currentName);
  const [prevCurrentName, setPrevCurrentName] = useState(currentName);

  if (currentName !== prevCurrentName) {
    setPrevCurrentName(currentName);
    setName(currentName);
  }

  return (
    <form action={formAction} className="space-y-3" data-testid="account-profile-form">
      <Field
        name="account-name"
        label="Nome"
        hint="É o nome que aparece no seu perfil público, nos cartões de equipe e no certificado."
      >
        <Input
          id="account-name"
          name="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          minLength={3}
          maxLength={160}
          autoComplete="name"
          data-testid="account-name"
        />
      </Field>

      <Feedback state={state} testId="account-profile-feedback" />

      <Button type="submit" disabled={pending} data-testid="save-account-profile">
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        {pending ? 'Salvando…' : 'Salvar nome'}
      </Button>
    </form>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
//  E-mail
// ───────────────────────────────────────────────────────────────────────────────
export function AccountEmailForm({
  currentEmail,
  emailVerified,
  action,
}: {
  currentEmail: string;
  emailVerified: boolean;
  action: Action;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [email, setEmail] = useState(() => state?.values?.email ?? '');
  const [syncedState, setSyncedState] = useState(state);

  if (state !== syncedState) {
    setSyncedState(state);
    if (state?.ok) {
      setEmail('');
    }
  }

  return (
    <form action={formAction} className="space-y-3" data-testid="account-email-form">
      <div className="space-y-0.5">
        <p className="text-sm font-medium">E-mail da conta</p>
        <p className="break-words text-sm text-muted-foreground" data-testid="account-current-email">
          {currentEmail}
          {emailVerified ? (
            <span className="ml-2 inline-flex items-center gap-1 text-xs text-success-strong">
              <CheckCircle2 className="size-3" aria-hidden />
              confirmado
            </span>
          ) : (
            <span className="ml-2 inline-flex items-center gap-1 text-xs text-muted-foreground">
              <AlertTriangle className="size-3" aria-hidden />
              ainda não confirmado
            </span>
          )}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          name="account-new-email"
          label="Novo e-mail"
          hint="Mandamos um link de confirmação para o endereço novo. Ele só passa a valer depois do clique."
        >
          <Input
            id="account-new-email"
            name="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            maxLength={255}
            autoComplete="email"
            data-testid="account-new-email"
          />
        </Field>

        <Field
          name="account-email-password"
          label="Sua senha atual"
          hint="Confirma que é você pedindo — é este endereço que recebe a redefinição de senha."
        >
          <Input
            id="account-email-password"
            name="password"
            type="password"
            maxLength={128}
            autoComplete="current-password"
            data-testid="account-email-password"
          />
        </Field>
      </div>

      <Feedback state={state} testId="account-email-feedback" />

      <Button type="submit" variant="outline" disabled={pending} data-testid="request-email-change">
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        {pending ? 'Enviando…' : 'Trocar e-mail'}
      </Button>
    </form>
  );
}
