'use client';

import { useActionState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';

import { Alert, AppLink, Button, Field, Input } from '@/components/ui';
import { PASSWORD_MIN_LENGTH, passwordHint } from '@/domain/account/account-rules';
import { AccountFormFeedback as Feedback, type AccountFormAction as Action } from './account-feedback';

export function AccountPasswordForm({
  hasPassword,
  changeAction,
  setAction,
}: {
  hasPassword: boolean;
  changeAction: Action;
  setAction: Action;
}) {
  const [state, formAction, pending] = useActionState(hasPassword ? changeAction : setAction, null);

  return (
    <form action={formAction} className="space-y-3" data-testid="account-password-form">
      {hasPassword ? (
        <Field name="account-current-password" label="Senha atual">
          <Input
            id="account-current-password"
            name="currentPassword"
            type="password"
            required
            maxLength={128}
            autoComplete="current-password"
            data-testid="account-current-password"
          />
        </Field>
      ) : (
        /*
          Contas criadas por convite (e as do seed) não têm senha: elas entram por
          código de convite. Pedir "senha atual" aqui daria "senha incorreta" para
          sempre, e a pessoa não teria como entender por quê.
        */
        <Alert tone="info" data-testid="account-no-password">
          Sua conta ainda não tem senha — você entrou por convite. Defina uma agora para poder
          entrar com e-mail e senha.
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="account-new-password" label="Senha nova" hint={passwordHint()}>
          <Input
            id="account-new-password"
            name="newPassword"
            type="password"
            required
            minLength={PASSWORD_MIN_LENGTH}
            maxLength={128}
            autoComplete="new-password"
            data-testid="account-new-password"
          />
        </Field>

        <Field name="account-confirm-password" label="Repita a senha nova">
          <Input
            id="account-confirm-password"
            name="confirmation"
            type="password"
            required
            minLength={PASSWORD_MIN_LENGTH}
            maxLength={128}
            autoComplete="new-password"
            data-testid="account-confirm-password"
          />
        </Field>
      </div>

      <Feedback state={state} testId="account-password-feedback" />

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} data-testid="save-account-password">
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <KeyRound className="size-4" aria-hidden />}
          {hasPassword
            ? pending
              ? 'Trocando…'
              : 'Trocar senha'
            : pending
              ? 'Criando…'
              : 'Criar senha'}
        </Button>

        <AppLink
          href="/esqueci-senha"
          className="inline-flex min-h-6 items-center text-xs text-muted-foreground underline underline-offset-4"
          data-testid="account-forgot-password"
        >
          Esqueci a minha senha
        </AppLink>
      </div>

      {hasPassword ? (
        <p className="text-xs text-muted-foreground">
          Ao trocar a senha, as outras sessões abertas são encerradas — esta continua ativa.
        </p>
      ) : null}
    </form>
  );
}
