'use client';

import { useActionState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';

import { Alert, Button, Field, Input } from '@/components/ui';
import { BACKUP_CODE_AMOUNT, formatBackupCode } from '@/domain/account/account-rules';
import { AccountFormFeedback as Feedback, type AccountFormAction as Action } from './account-feedback';

export function AccountTwoFactorPanel({
  enabled,
  hasPassword,
  startAction,
  confirmAction,
  disableAction,
  regenerateAction,
}: {
  enabled: boolean;
  hasPassword: boolean;
  startAction: Action;
  confirmAction: Action;
  disableAction: Action;
  regenerateAction: Action;
}) {
  const [startState, startFormAction, starting] = useActionState(startAction, null);
  const [confirmState, confirmFormAction, confirming] = useActionState(confirmAction, null);
  const [disableState, disableFormAction, disabling] = useActionState(disableAction, null);
  const [regenerateState, regenerateFormAction, regenerating] = useActionState(
    regenerateAction,
    null,
  );

  const setup = startState?.ok ? (startState.data ?? null) : null;
  const backupCodes = Array.isArray(setup?.backupCodes) ? (setup?.backupCodes as string[]) : [];
  const regenerated = Array.isArray(regenerateState?.data?.backupCodes)
    ? (regenerateState?.data?.backupCodes as string[])
    : [];

  if (!hasPassword) {
    return (
      <Alert tone="info" data-testid="two-factor-needs-password">
        Para ligar o segundo fator, defina uma senha primeiro (acima). O aplicativo autenticador é
        um segundo passo depois da senha — não um substituto dela.
      </Alert>
    );
  }

  if (!enabled && !setup) {
    return (
      <form action={startFormAction} className="space-y-3" data-testid="two-factor-start-form">
        <p className="text-sm text-muted-foreground">
          Com o segundo fator ligado, entrar passa a exigir também um número de seis dígitos gerado
          no seu celular. É a proteção que vale mesmo se a sua senha vazar.
        </p>

        <Field name="two-factor-password" label="Confirme a sua senha">
          <Input
            id="two-factor-password"
            name="password"
            type="password"
            required
            maxLength={128}
            autoComplete="current-password"
            data-testid="two-factor-password"
          />
        </Field>

        <Feedback state={startState} testId="two-factor-start-feedback" />

        <Button type="submit" disabled={starting} data-testid="two-factor-start">
          {starting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ShieldCheck className="size-4" aria-hidden />}
          {starting ? 'Configurando…' : 'Configurar aplicativo autenticador'}
        </Button>
      </form>
    );
  }

  if (!enabled && setup) {
    return (
      <div className="space-y-4" data-testid="two-factor-setup">
        <div className="flex flex-wrap items-start gap-4">
          {typeof setup.qrDataUrl === 'string' ? (
            // eslint-disable-next-line @next/next/no-img-element -- QR gerado no servidor (data URL)
            <img
              src={setup.qrDataUrl}
              alt="QR code para configurar o aplicativo autenticador"
              width={160}
              height={160}
              className="size-40 rounded-md border border-border bg-surface-low p-2"
              data-testid="two-factor-qr"
            />
          ) : null}

          <div className="min-w-52 space-y-1.5 text-sm">
            <p className="font-medium">1. Escaneie o código</p>
            <p className="text-xs text-muted-foreground">
              Abra o aplicativo autenticador (Google Authenticator, Authy, 1Password…) e leia o QR.
              Se preferir digitar, a chave é:
            </p>
            <code
              className="block rounded bg-surface-low px-2 py-1 text-xs break-all"
              data-testid="two-factor-manual-key"
            >
              {typeof setup.manualKey === 'string' ? setup.manualKey : '—'}
            </code>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">2. Guarde os códigos de recuperação</p>
          <p className="text-xs text-muted-foreground">
            Eles aparecem <strong>uma única vez</strong>. Cada um entra no lugar do código do
            aplicativo — é o caminho de volta se você perder o celular.
          </p>
          <ul
            className="grid grid-cols-2 gap-1 rounded-md border border-border bg-surface-low p-3 font-mono text-xs sm:grid-cols-3"
            data-testid="two-factor-backup-codes"
          >
            {backupCodes.map((code) => (
              <li key={code} data-testid="two-factor-backup-code">
                {formatBackupCode(code)}
              </li>
            ))}
          </ul>
        </div>

        <form action={confirmFormAction} className="space-y-3" data-testid="two-factor-confirm-form">
          <p className="text-sm font-medium">3. Confirme com o número do aplicativo</p>

          <Field
            name="two-factor-code"
            label="Código de seis dígitos"
            hint="Enquanto o código não for confirmado, o segundo fator NÃO está ativo."
          >
            <Input
              id="two-factor-code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              required
              className="max-w-40 font-mono"
              data-testid="two-factor-code"
            />
          </Field>

          <Feedback state={confirmState} testId="two-factor-confirm-feedback" />

          <Button type="submit" disabled={confirming} data-testid="two-factor-confirm">
            {confirming ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {confirming ? 'Ativando…' : 'Ativar segundo fator'}
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="two-factor-enabled">
      <p className="flex items-center gap-2 text-sm text-success-strong" data-testid="two-factor-status">
        <ShieldCheck className="size-4" aria-hidden />
        Segundo fator ativo nesta conta.
      </p>

      <form action={regenerateFormAction} className="space-y-3" data-testid="two-factor-regenerate-form">
        <Field
          name="two-factor-regen-password"
          label="Gerar códigos de recuperação novos"
          hint={`Os ${BACKUP_CODE_AMOUNT} códigos atuais deixam de funcionar assim que os novos forem gerados.`}
        >
          <Input
            id="two-factor-regen-password"
            name="password"
            type="password"
            required
            maxLength={128}
            autoComplete="current-password"
            data-testid="two-factor-regenerate-password"
          />
        </Field>

        <Feedback state={regenerateState} testId="two-factor-regenerate-feedback" />

        <Button type="submit" variant="outline" disabled={regenerating} data-testid="two-factor-regenerate">
          {regenerating ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {regenerating ? 'Gerando…' : 'Gerar códigos novos'}
        </Button>

        {regenerated.length > 0 ? (
          <ul
            className="grid grid-cols-2 gap-1 rounded-md border border-border bg-surface-low p-3 font-mono text-xs sm:grid-cols-3"
            data-testid="two-factor-new-backup-codes"
          >
            {regenerated.map((code) => (
              <li key={code}>{formatBackupCode(code)}</li>
            ))}
          </ul>
        ) : null}
      </form>

      <form action={disableFormAction} className="space-y-3 border-t border-border pt-4" data-testid="two-factor-disable-form">
        <Field
          name="two-factor-disable-password"
          label="Desligar o segundo fator"
          hint="A conta volta a entrar só com a senha. Confirme com a sua senha."
        >
          <Input
            id="two-factor-disable-password"
            name="password"
            type="password"
            required
            maxLength={128}
            autoComplete="current-password"
            data-testid="two-factor-disable-password"
          />
        </Field>

        <Feedback state={disableState} testId="two-factor-disable-feedback" />

        <Button type="submit" variant="outline" disabled={disabling} data-testid="two-factor-disable">
          {disabling ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {disabling ? 'Desligando…' : 'Desligar segundo fator'}
        </Button>
      </form>
    </div>
  );
}
