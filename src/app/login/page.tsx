import { redirect } from 'next/navigation';

import { AuthForm } from '@/components/auth/auth-form';
import { AuthShell } from '@/components/auth/auth-shell';
import { Alert, AppLink, PageHeader } from '@/components/ui';
import { signInAction } from '@/app/actions/auth-actions';
import { resolveEntryDestinationForUser } from '@/lib/auth/entry-destination';
import { isSafeEntryRedirect } from '@/domain/platform/entry-destination-rules';
import { getAuthenticatedUser } from '@/lib/auth/session';

export const metadata = { title: 'Entrar' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirectTo?: string; senha?: string }>;
}) {
  const params = await searchParams;

  /**
   * Já autenticado não tem o que fazer aqui — e o destino é o MESMO da entrada
   * (FASE 82): a regra decide entre governança, painel do vínculo, seletor do
   * convite e descoberta. Antes era `/selecionar-instituicao` para todo mundo, o
   * que devolvia o SuperAdmin ao seletor toda vez que ele caísse nesta tela.
   */
  const user = await getAuthenticatedUser();
  if (user) {
    redirect(await resolveEntryDestinationForUser(user.id, { redirectTo: params.redirectTo }));
  }

  /**
   * Aceita apenas caminho relativo. A validação é a da REGRA (`isSafeEntryRedirect`),
   * não uma segunda cópia: ela já recusa `//evil.com`, `/\evil.com`, `https://…` e
   * as próprias telas de entrada (voltar ao formulário que a pessoa acabou de
   * preencher é laço, não destino).
   */
  const redirectTo = isSafeEntryRedirect(params.redirectTo) ? params.redirectTo : undefined;

  return (
    <AuthShell>
      <main className="space-y-6 rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <PageHeader
          title="Entrar"
          description="Acesse com sua conta para gerenciar seus eventos e inscrições."
        />

        {params.senha === 'redefinida' ? (
          <Alert tone="success" data-testid="login-password-reset">
            Senha redefinida. Entre com a senha nova — as sessões antigas foram encerradas.
          </Alert>
        ) : null}

        <AuthForm
          mode="signin"
          action={signInAction}
          redirectTo={redirectTo}
          forgotPasswordHref="/esqueci-senha"
        />

        <div className="border-t border-border pt-4 text-center text-sm text-muted-foreground">
          Não tem conta?{' '}
          <AppLink
            href={redirectTo ? `/signup?redirectTo=${encodeURIComponent(redirectTo)}` : '/signup'}
            className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
          >
            Cadastre-se
          </AppLink>
        </div>
      </main>
    </AuthShell>
  );
}
