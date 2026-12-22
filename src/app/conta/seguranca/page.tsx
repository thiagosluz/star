import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Fingerprint, KeyRound, ShieldCheck, Smartphone } from 'lucide-react';

import { getCurrentSession } from '@/lib/auth/session';
import { getAccountOverview, readAccountSessions } from '@/lib/auth/account-service';
import { listMyIdentityAudit } from '@/lib/platform/identity-audit-service';
import { ACCOUNT_SECURITY_PATH, accountLoginPath } from '@/domain/platform/account-nav-rules';
import { PLATFORM_HOME_PATH, requiresTwoFactorNotice } from '@/domain/platform/platform-nav-rules';
import { formatDateTimePtBr } from '@/domain/shared/date-format';
import {
  IDENTITY_AUDIT_TONE_LABELS,
  identityAuditLabel,
  identityAuditTone,
} from '@/domain/identity/identity-audit-rules';
import {
  changeAccountPasswordAction,
  confirmTwoFactorAction,
  disableTwoFactorAction,
  regenerateBackupCodesAction,
  revokeOtherSessionsAction,
  revokeSessionAction,
  setAccountPasswordAction,
  startTwoFactorAction,
} from '@/app/actions/account-actions';
import {
  AccountPasswordForm,
  AccountSessionsList,
  AccountTwoFactorPanel,
} from '@/components/account/account-forms';
import { Alert, Card, CardContent, CardHeader, CardTitle } from '@/components/ui';

export const metadata = { title: 'Segurança da conta' };
export const dynamic = 'force-dynamic';

/** Senha, segundo fator, dispositivos conectados e o que já mudou na conta. */
export default async function AccountSecurityPage({
  searchParams,
}: {
  searchParams: Promise<{ exige?: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect(accountLoginPath(ACCOUNT_SECURITY_PATH));

  const [account, sessions, params, security] = await Promise.all([
    getAccountOverview(session.user.id),
    readAccountSessions({ userId: session.user.id, currentToken: session.token }),
    searchParams,
    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  O HISTÓRICO DE SEGURANÇA É DA PRÓPRIA PESSOA (FASE 49)
     * ─────────────────────────────────────────────────────────────────────────────
     *  A trilha de identidade é global e o SuperAdmin vê tudo; aqui a leitura é por
     *  POSSE — o `userId` vem da sessão, não da URL. Ver o próprio histórico é o que
     *  permite responder "eu não fiz isso" na hora, em vez de abrir um chamado.
     */
    listMyIdentityAudit({ userId: session.user.id, limit: 12 }),
  ]);

  if (!account) redirect('/login');

  return (
    <>
      {/**
        * Só enquanto falta ligar: quem volta aqui depois de ligar vê o caminho de volta
        * para o painel, e não a exigência que já cumpriu (F199).
        */}
      {requiresTwoFactorNotice(params.exige) ? (
        account.twoFactorEnabled ? (
          <Alert tone="success" data-testid="platform-two-factor-ready">
            Segundo fator ligado.{' '}
            <Link href={PLATFORM_HOME_PATH} className="font-medium underline underline-offset-4">
              Abrir o painel da plataforma
            </Link>
          </Alert>
        ) : (
          <Alert tone="warning" data-testid="platform-two-factor-required">
            O painel da plataforma exige o segundo fator. Ligue em{' '}
            <a href="#segundo-fator" className="font-medium underline underline-offset-4">
              Segundo fator
            </a>{' '}
            e volte ao painel.
          </Alert>
        )
      ) : null}

      {/* ── Senha ───────────────────────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="size-4 text-primary" aria-hidden />
            Senha
          </CardTitle>
        </CardHeader>
        <CardContent>
          <AccountPasswordForm
            hasPassword={account.hasPassword}
            changeAction={changeAccountPasswordAction}
            setAction={setAccountPasswordAction}
          />
        </CardContent>
      </Card>

      {/* ── Segundo fator ───────────────────────────────────────────────────── */}
      <Card id="segundo-fator" className="scroll-mt-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary" aria-hidden />
            Segundo fator
          </CardTitle>
        </CardHeader>
        <CardContent>
          <AccountTwoFactorPanel
            enabled={account.twoFactorEnabled}
            hasPassword={account.hasPassword}
            startAction={startTwoFactorAction}
            confirmAction={confirmTwoFactorAction}
            disableAction={disableTwoFactorAction}
            regenerateAction={regenerateBackupCodesAction}
          />
        </CardContent>
      </Card>

      {/* ── Sessões ─────────────────────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Smartphone className="size-4 text-primary" aria-hidden />
            Dispositivos conectados
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Estas são as sessões ativas da sua conta ({sessions.length}). Encerrar uma sessão
            derruba o acesso daquele dispositivo na hora.
          </p>

          <AccountSessionsList
            sessions={sessions}
            revokeAction={revokeSessionAction}
            revokeOthersAction={revokeOtherSessionsAction}
          />
        </CardContent>
      </Card>

      {/* ── Histórico de segurança (FASE 49) ──────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Fingerprint className="size-4 text-primary" aria-hidden />
            Segurança e acessos
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            O que mudou na sua conta e quando — troca de senha, segundo fator, códigos de
            recuperação, troca de e-mail e sessões encerradas. A plataforma guarda o FATO (autor,
            hora e origem); senha, código e semente do aplicativo nunca entram aqui.
          </p>

          {security.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="account-security-empty">
              Nenhuma mudança de segurança registrada ainda.
            </p>
          ) : (
            <ul className="space-y-2" data-testid="account-security-list">
              {security.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg border border-border px-3 py-2 text-sm"
                  data-testid={`account-security-${entry.id}`}
                  data-event={entry.event}
                >
                  <span className="font-medium">{identityAuditLabel(entry.event)}</span>
                  <span className="text-xs text-muted-foreground">
                    {IDENTITY_AUDIT_TONE_LABELS[identityAuditTone(entry.event)]}
                  </span>
                  {entry.ipAddress ? (
                    <span className="text-xs text-muted-foreground">IP {entry.ipAddress}</span>
                  ) : null}
                  <span className="ml-auto text-xs text-muted-foreground">
                    {formatDateTimePtBr(entry.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <p className="text-xs text-muted-foreground">
            Enxergou algo que não reconhece? Troque a senha agora — a troca encerra as outras
            sessões — e desligue o segundo fator só depois de conferir os dispositivos acima.
          </p>
        </CardContent>
      </Card>
    </>
  );
}
