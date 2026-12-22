'use client';

import { usePathname } from 'next/navigation';

import { ActionFeedback, AppLink } from '@/components/ui';
import type { AccountActionState } from '@/app/actions/account-actions';
import { ACCOUNT_PROFILE_PATH, accountLoginPath } from '@/domain/platform/account-nav-rules';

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
  // Os formulários vivem em páginas diferentes da conta: a volta é para a que está aberta.
  const pathname = usePathname();

  return (
    <ActionFeedback state={state} testId={testId}>
      {state?.code === 'SESSION_NOT_FRESH' ? (
        <span className="mt-2 block text-xs">
          <AppLink className="underline underline-offset-4" href={accountLoginPath(pathname ?? ACCOUNT_PROFILE_PATH)}>
            Entrar novamente
          </AppLink>{' '}
          e voltar para cá.
        </span>
      ) : null}
    </ActionFeedback>
  );
}
