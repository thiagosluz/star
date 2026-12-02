'use client';

import { ActionFeedback, AppLink } from '@/components/ui';
import type { AccountActionState } from '@/app/actions/account-actions';

export type AccountFormAction = (
  prev: AccountActionState | null,
  formData: FormData,
) => Promise<AccountActionState>;

export function AccountFormFeedback({
  state,
  testId,
}: {
  state: AccountActionState | null;
  testId: string;
}) {
  return (
    <ActionFeedback state={state} testId={testId}>
      {state?.code === 'SESSION_NOT_FRESH' ? (
        <span className="mt-2 block text-xs">
          <AppLink className="underline underline-offset-4" href="/login?redirectTo=%2Fconta">
            Entrar novamente
          </AppLink>{' '}
          e voltar para cá.
        </span>
      ) : null}
    </ActionFeedback>
  );
}
