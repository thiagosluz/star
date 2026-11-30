import { Alert, AppLink, Card, CardContent, PageHeader } from '@/components/ui';

import { AuthShell } from '@/components/auth/auth-shell';
import { ResetPasswordForm } from '@/components/auth/password-recovery-forms';
import { resetPasswordAction } from '@/app/actions/auth-actions';

export const metadata = { title: 'Definir nova senha' };

/**
 * Definição da nova senha — o DESTINO do link que o e-mail carrega.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  COMO O TOKEN CHEGA AQUI
 * ─────────────────────────────────────────────────────────────────────────────
 *  O e-mail aponta para a rota da biblioteca
 *  (`/api/auth/reset-password/<token>?callbackURL=/redefinir-senha`), que confere a
 *  validade e devolve a pessoa para cá com `?token=…` — ou com `?error=INVALID_TOKEN`
 *  quando o link venceu (60 minutos) ou já foi usado.
 *
 *  O token só é aceito como campo oculto do formulário: ele não é guardado em cookie,
 *  não é registrado em log e não sobrevive ao envio (a biblioteca o consome no
 *  primeiro uso).
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token.trim() : '';
  const linkProblem = typeof params.error === 'string' && params.error.length > 0;

  return (
    <AuthShell>
      <main className="space-y-6 rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <PageHeader
          title="Definir nova senha"
          description="Escolha uma senha nova para a sua conta. Ela passa a valer imediatamente, e as sessões abertas são encerradas."
        />

        {linkProblem ? (
          <Alert tone="warning" title="Este link não vale mais" data-testid="reset-invalid-token">
            <p>
              O link de redefinição vence em 60 minutos e só pode ser usado uma vez. Peça outro para
              continuar.
            </p>
          </Alert>
        ) : token ? (
          <ResetPasswordForm action={resetPasswordAction} token={token} />
        ) : (
          <Card>
            <CardContent className="space-y-2 pt-5 text-sm text-muted-foreground">
              <p data-testid="reset-missing-token">
                Este endereço precisa do link completo que enviamos por e-mail — ele carrega o código
                da redefinição.
              </p>
            </CardContent>
          </Card>
        )}

        <div className="border-t border-border pt-4 text-center text-sm text-muted-foreground">
          {linkProblem || !token ? (
            <AppLink
              href="/esqueci-senha"
              className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
            >
              Pedir um link novo
            </AppLink>
          ) : (
            <AppLink
              href="/login"
              className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
            >
              Voltar para a entrada
            </AppLink>
          )}
        </div>
      </main>
    </AuthShell>
  );
}
