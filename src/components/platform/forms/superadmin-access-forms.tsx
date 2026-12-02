'use client';

import { useActionState, useState } from 'react';
import { Ban, UserPlus } from 'lucide-react';

import { grantSuperAdminAction, revokeSuperAdminAction } from '@/app/actions/platform-actions';
import { Feedback, INITIAL, Submit, inputClass, labelClass } from './platform-form-primitives';

export function SuperAdminGrantForm() {
  const [state, action] = useActionState(grantSuperAdminAction, INITIAL);
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');

  return (
    <section className="rounded-xl border border-border bg-card p-6">
      <header className="flex items-center gap-2">
        <UserPlus className="size-4 text-muted-foreground" aria-hidden />
        <h2 className="text-base font-semibold text-foreground">Conceder governança</h2>
      </header>
      <p className="mt-1 text-xs text-muted-foreground">
        SuperAdmin enxerga o painel de plataforma: provisiona, suspende e reativa instituições. Não
        é administrador das instituições — o papel de plataforma não dá acesso ao conteúdo delas.
      </p>

      <form action={action} className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="grant-superadmin-form">
        <div>
          <label className={labelClass} htmlFor="grant-email">
            E-mail da pessoa
          </label>
          <input
            id="grant-email"
            name="email"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            data-testid="grant-email"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="grant-reason">
            Justificativa (opcional)
          </label>
          <input
            id="grant-reason"
            name="reason"
            maxLength={300}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            data-testid="grant-reason"
            className={inputClass}
          />
        </div>

        <div className="sm:col-span-2">
          <Submit
            label="Conceder SuperAdmin"
            pendingLabel="Concedendo…"
            testId="grant-submit"
            icon={<UserPlus className="size-4" aria-hidden />}
          />
        </div>
      </form>

      <Feedback state={state} testId="grant-feedback" />
    </section>
  );
}

export function RevokeSuperAdminButton({ userId }: { userId: string }) {
  const [state, action] = useActionState(revokeSuperAdminAction, INITIAL);

  return (
    <form action={action} className="inline-flex flex-col items-end gap-1">
      <input type="hidden" name="userId" value={userId} />
      <Submit
        label="Revogar"
        pendingLabel="Revogando…"
        testId={`revoke-superadmin-${userId}`}
        variant="outline"
        icon={<Ban className="size-4" aria-hidden />}
      />
      {state && !state.ok ? (
        <span className="max-w-[16rem] text-right text-xs text-destructive">{state.message}</span>
      ) : null}
    </form>
  );
}
