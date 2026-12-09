'use client';

import { useActionState, useRef, useState } from 'react';
import { KeyRound, ShieldAlert } from 'lucide-react';

import { resetUserTwoFactorAction } from '@/app/actions/platform-actions';
import { ConfirmDialog } from '@/components/ui/dialog';
import { TWO_FACTOR_RESET_REASON_MIN } from '@/domain/identity/two-factor-recovery-rules';
import { Feedback, INITIAL, Submit, inputClass, labelClass } from './platform-form-primitives';

/**
 * Resgate auditado de segundo fator para contas bloqueadas no piloto (FASE 190 · E68).
 */
export function TwoFactorRecoveryForm() {
  const [state, action] = useActionState(resetUserTwoFactorAction, INITIAL);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [draftEmail, setDraftEmail] = useState('');
  const [draftReason, setDraftReason] = useState('');
  const confirmedRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  const emailValue = draftEmail || state?.values?.email || '';
  const reasonValue = draftReason || state?.values?.message || '';

  return (
    <section className="rounded-xl border border-border bg-card p-6" data-testid="reset-2fa-card">
      <header className="flex items-center gap-2">
        <KeyRound className="size-4 text-muted-foreground" aria-hidden />
        <h2 className="text-base font-semibold text-foreground">Resgate de segundo fator (2FA)</h2>
      </header>
      <p className="mt-1 text-xs text-muted-foreground">
        Remove o TOTP e os códigos de recuperação quando a pessoa perdeu o celular e os códigos
        reservas. Encerra todas as sessões abertas, envia aviso por e-mail e registra a operação na
        trilha de identidade.
      </p>

      <form
        ref={formRef}
        action={action}
        onSubmit={(event) => {
          if (confirmedRef.current) {
            confirmedRef.current = false;
            return;
          }
          event.preventDefault();
          setConfirmOpen(true);
        }}
        className="mt-4 grid gap-3 sm:grid-cols-2"
        data-testid="reset-2fa-form"
      >
        <div>
          <label className={labelClass} htmlFor="reset-2fa-email">
            E-mail da conta
          </label>
          <input
            id="reset-2fa-email"
            name="email"
            type="email"
            required
            value={emailValue}
            onChange={(event) => setDraftEmail(event.target.value)}
            data-testid="reset-2fa-email"
            placeholder="pessoa@instituicao.edu.br"
            className={inputClass}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="reset-2fa-reason">
            Motivo do resgate (obrigatório, mín. {TWO_FACTOR_RESET_REASON_MIN} caracteres)
          </label>
          <input
            id="reset-2fa-reason"
            name="reason"
            required
            minLength={TWO_FACTOR_RESET_REASON_MIN}
            maxLength={500}
            value={reasonValue}
            onChange={(event) => setDraftReason(event.target.value)}
            data-testid="reset-2fa-reason"
            placeholder="Validação presencial / chamada de suporte confirmada"
            className={inputClass}
          />
        </div>

        <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
          <Submit
            label="Desativar 2FA e encerrar sessões"
            pendingLabel="Desativando…"
            testId="reset-2fa-submit"
            variant="danger"
            icon={<ShieldAlert className="size-4" aria-hidden />}
          />
        </div>

        <ConfirmDialog
          open={confirmOpen}
          title="Desativar segundo fator desta conta?"
          description={`O 2FA de ${emailValue || 'esta conta'} será removido, os códigos antigos deixarão de valer e todas as sessões abertas serão encerradas. A ação fica gravada na trilha crítica de identidade.`}
          confirmLabel="Confirmar resgate"
          tone="danger"
          testId="reset-2fa-confirm"
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => {
            setConfirmOpen(false);
            confirmedRef.current = true;
            formRef.current?.requestSubmit();
          }}
        />
      </form>

      <Feedback state={state} testId="reset-2fa-feedback" />
    </section>
  );
}
