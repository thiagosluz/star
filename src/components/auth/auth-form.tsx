'use client';

import { LogIn, Loader2, UserPlus } from 'lucide-react';
import { useActionState, useState } from 'react';

import type { ActionState } from '@/app/actions/auth-actions';
import {
  Alert,
  AppLink,
  Button,
  Field,
  Input,
  Label,
  PasswordInput,
  fieldAria,
} from '@/components/ui';

/**
 * Formulário unificado de entrada e cadastro.
 *
 * Consome os mesmos primitivos de `RequestResetForm` (`Alert`, `Field`,
 * `Input`, `PasswordInput`, `Button` com `h-11`) para manter altura, borda,
 * foco e feedback consistentes em toda a jornada de autenticação.
 */
export function AuthForm({
  mode,
  action,
  tenantSlug,
  redirectTo,
  forgotPasswordHref,
}: {
  mode: 'signin' | 'signup';
  action: (prev: ActionState | null, formData: FormData) => Promise<ActionState>;
  tenantSlug?: string;
  redirectTo?: string;
  forgotPasswordHref?: string;
}) {
  const [state, formAction, pending] = useActionState<ActionState | null, FormData>(
    action,
    null,
  );
  const [name, setName] = useState(state?.values?.name ?? '');
  const [email, setEmail] = useState(state?.values?.email ?? '');
  const [prevState, setPrevState] = useState(state);

  if (state !== prevState) {
    setPrevState(state);
    if (state && !state.ok && state.values) {
      if (typeof state.values.name === 'string') setName(state.values.name);
      if (typeof state.values.email === 'string') setEmail(state.values.email);
    }
  }

  const isSignUp = mode === 'signup';
  const nameError = state?.fieldErrors?.name?.[0];
  const emailError = state?.fieldErrors?.email?.[0];
  const passwordError = state?.fieldErrors?.password?.[0];

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {tenantSlug ? <input type="hidden" name="tenantSlug" value={tenantSlug} /> : null}
      {redirectTo ? <input type="hidden" name="redirectTo" value={redirectTo} /> : null}

      {state?.message ? (
        <Alert tone="danger" role="alert">
          {state.message}
        </Alert>
      ) : null}

      {isSignUp ? (
        <Field name="name" label="Nome completo" error={nameError}>
          <Input
            {...fieldAria('name', { error: nameError })}
            type="text"
            autoComplete="name"
            placeholder="Seu nome completo"
            required
            minLength={3}
            maxLength={160}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
      ) : null}

      <Field name="email" label="E-mail" error={emailError}>
        <Input
          {...fieldAria('email', { error: emailError })}
          type="email"
          autoComplete="email"
          placeholder="nome@instituicao.edu.br"
          required
          maxLength={255}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="password">Senha</Label>
          {!isSignUp && forgotPasswordHref ? (
            <AppLink
              href={forgotPasswordHref}
              className="inline-flex min-h-6 items-center text-xs font-medium text-primary underline-offset-4 hover:underline"
              data-testid="login-forgot-password"
            >
              Esqueci minha senha
            </AppLink>
          ) : null}
        </div>
        <PasswordInput
          {...fieldAria('password', {
            hint: isSignUp ? 'Mínimo de 10 caracteres.' : undefined,
            error: passwordError,
          })}
          autoComplete={isSignUp ? 'new-password' : 'current-password'}
          placeholder={isSignUp ? 'Crie uma senha forte' : 'Digite sua senha'}
          required
          minLength={isSignUp ? 10 : undefined}
          maxLength={128}
          toggleTestId="password-toggle"
        />
        {isSignUp && !passwordError ? (
          <p id="password-hint" className="text-xs text-muted-foreground">
            Mínimo de 10 caracteres.
          </p>
        ) : null}
        {passwordError ? (
          <p id="password-error" role="alert" className="text-xs text-destructive">
            {passwordError}
          </p>
        ) : null}
      </div>

      <Button type="submit" disabled={pending} className="h-11 w-full">
        {pending ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : isSignUp ? (
          <UserPlus className="size-4" aria-hidden />
        ) : (
          <LogIn className="size-4" aria-hidden />
        )}
        {pending ? 'Processando…' : isSignUp ? 'Criar conta' : 'Entrar'}
      </Button>
    </form>
  );
}
