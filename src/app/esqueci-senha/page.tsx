import { redirect } from 'next/navigation';

import { AuthShell } from '@/components/auth/auth-shell';
import { RequestResetForm } from '@/components/auth/password-recovery-forms';
import { AppLink, PageHeader } from '@/components/ui';
import { requestPasswordResetAction } from '@/app/actions/auth-actions';
import { getAuthenticatedUser } from '@/lib/auth/session';

export const metadata = { title: 'Esqueci minha senha' };

/**
 * Pedido de redefinição de senha.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  A PORTA QUE FALTAVA (FASE 47)
 * ─────────────────────────────────────────────────────────────────────────────
 *  O envio do e-mail existe desde a FASE 15 (`sendResetPassword` no `auth.ts`), com
 *  template, validade e limite de 3 pedidos por 5 minutos — mas **não havia tela
 *  nenhuma**: nem link no login, nem formulário de pedido, nem página para definir a
 *  nova senha. O link que o e-mail carregava caía em 404, e ninguém conseguia
 *  redefinir a senha sozinho.
 *
 *  Quem já está autenticado não tem o que fazer aqui (a troca de senha mora na área de
 *  conta, com a senha atual) — e devolver a pessoa evita o caminho torto de redefinir
 *  uma senha que ela conhece.
 */
export default async function ForgotPasswordPage() {
  if (await getAuthenticatedUser()) {
    redirect('/conta');
  }

  return (
    <AuthShell>
      <main className="space-y-6 rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <PageHeader
          title="Esqueci minha senha"
          description="Informe o e-mail da sua conta. Enviamos um link para você definir uma nova senha — a senha atual continua valendo até o link ser usado."
        />

        <RequestResetForm action={requestPasswordResetAction} />

        <div className="border-t border-border pt-4 text-center text-sm text-muted-foreground">
          Lembrou a senha?{' '}
          <AppLink
            href="/login"
            className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
          >
            Entrar
          </AppLink>
        </div>
      </main>
    </AuthShell>
  );
}
