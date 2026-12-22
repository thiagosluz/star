'use client';

/**
 * Fachada pública dos formulários da área de conta (fatiamento SRP · FASE 162 · ADR-569).
 * Mantém `AccountSessionsList` neste módulo preservando contratos das catracas F96/F109.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Monitor } from 'lucide-react';

import { ActionFeedback, AppLink, Button } from '@/components/ui';
import { Disclosure } from '@/components/ui/disclosure';
import { pluralPt } from '@/domain/shared/text-rules';
import type { AccountActionState } from '@/app/actions/account-actions';
import type { AccountSession } from '@/domain/account/account-rules';
import { ACCOUNT_SECURITY_PATH, accountLoginPath } from '@/domain/platform/account-nav-rules';
import { formatDateTimePtBr as formatMoment } from '@/domain/shared/date-format';
import type { AccountFormAction as Action } from './forms/account-feedback';

export { AccountProfileForm, AccountEmailForm } from './forms/account-profile-email-forms';
export { AccountAvatarField } from './forms/account-avatar-field';
export { AccountPasswordForm } from './forms/account-password-form';
export { AccountTwoFactorPanel } from './forms/account-two-factor-panel';
export { AccountDeletionForm } from './forms/account-deletion-form';

function Feedback({ state, testId }: { state: AccountActionState | null; testId: string }) {
  return (
    <ActionFeedback state={state} testId={testId}>
      {state?.code === 'SESSION_NOT_FRESH' ? (
        <span className="mt-2 block text-xs">
          <AppLink className="underline underline-offset-4" href={accountLoginPath(ACCOUNT_SECURITY_PATH)}>
            Entrar novamente
          </AppLink>{' '}
          e voltar para cá.
        </span>
      ) : null}
    </ActionFeedback>
  );
}

/** Este dispositivo e os quatro acessos mais recentes; o resto abre num clique. */
const VISIBLE_SESSIONS = 5;

export function AccountSessionsList({
  sessions,
  revokeAction,
  revokeOthersAction,
}: {
  sessions: readonly AccountSession[];
  revokeAction: Action;
  revokeOthersAction: () => Promise<AccountActionState>;
}) {
  const [state, setState] = useState<AccountActionState | null>(null);
  const [busyToken, setBusyToken] = useState<string | null>(null);
  const router = useRouter();

  const others = sessions.filter((session) => !session.isCurrent);
  // Quem entra em muitos aparelhos tinha 4 mil pixels de lista no celular (F201).
  const recent = sessions.slice(0, VISIBLE_SESSIONS);
  const older = sessions.slice(VISIBLE_SESSIONS);

  async function revoke(token: string) {
    setBusyToken(token);
    setState(null);

    const formData = new FormData();
    formData.set('token', token);
    const result = await revokeAction(null, formData);

    setBusyToken(null);
    setState(result);

    if (result.ok) router.refresh();
  }

  async function revokeOthers() {
    setBusyToken('others');
    setState(null);

    const result = await revokeOthersAction();

    setBusyToken(null);
    setState(result);

    if (result.ok) router.refresh();
  }

  const renderSession = (session: AccountSession) => (
      <li
        key={session.token}
        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2"
        data-testid="account-session"
        data-current={String(session.isCurrent)}
      >
        <div className="min-w-0 space-y-0.5">
          <p className="flex items-center gap-2 text-sm">
            <Monitor className="size-3.5 text-muted-foreground" aria-hidden />
            {session.browser} · {session.device}
            {session.isCurrent ? (
              <span className="rounded bg-primary-soft px-1.5 py-0.5 text-xs font-medium text-brand">
                este dispositivo
              </span>
            ) : null}
          </p>
          <p className="text-xs text-muted-foreground">
            Último uso em{' '}
            <time dateTime={session.lastUsedAt} suppressHydrationWarning>
              {formatMoment(session.lastUsedAt)}
            </time>
            {session.ipAddress ? ` · ${session.ipAddress}` : ''}
          </p>
        </div>

        {session.isCurrent ? (
          <span className="text-xs text-muted-foreground">
            Para sair deste dispositivo, use “Sair da conta”.
          </span>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busyToken !== null}
            onClick={() => revoke(session.token)}
            data-testid="account-session-revoke"
          >
            {busyToken === session.token ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : null}
            Encerrar
          </Button>
        )}
      </li>
  );

  return (
    <div className="space-y-3" data-testid="account-sessions">
      <ul className="space-y-2">
        {recent.map(renderSession)}
      </ul>

      {older.length > 0 ? (
        <Disclosure
          testId="account-sessions-older"
          initialOpen={false}
          summaryClassName="text-sm underline underline-offset-4"
          summary={`Ver mais ${pluralPt(older.length, 'acesso antigo', 'acessos antigos')}`}
        >
          <ul className="mt-2 space-y-2">{older.map(renderSession)}</ul>
        </Disclosure>
      ) : null}

      {others.length > 0 ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busyToken !== null}
          onClick={revokeOthers}
          data-testid="account-sessions-revoke-others"
        >
          {busyToken === 'others' ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
          Encerrar as {others.length} outras sessões
        </Button>
      ) : null}

      <Feedback state={state} testId="account-sessions-feedback" />
    </div>
  );
}
