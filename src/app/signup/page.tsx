import { redirect } from 'next/navigation';

import { AuthForm } from '@/components/auth/auth-form';
import { AuthShell } from '@/components/auth/auth-shell';
import { AppLink, PageHeader } from '@/components/ui';
import { signUpAction } from '@/app/actions/auth-actions';
import { resolveEntryDestinationForUser } from '@/lib/auth/entry-destination';
import { isSafeEntryRedirect } from '@/domain/platform/entry-destination-rules';
import { getAuthenticatedUser } from '@/lib/auth/session';

export const metadata = { title: 'Criar conta' };

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ redirectTo?: string }>;
}) {
  const params = await searchParams;

  /**
   * Quem já tem sessão não cria outra conta — e sai por onde a regra manda
   * (FASE 82): governança, painel do vínculo, seletor do convite ou descoberta.
   * O `redirectTo` continua vencendo, porque é a única resposta que a pessoa
   * escolheu.
   */
  const user = await getAuthenticatedUser();
  if (user) {
    redirect(await resolveEntryDestinationForUser(user.id, { redirectTo: params.redirectTo }));
  }

  // Aceita apenas caminho relativo. A validação é a da REGRA — `isSafeEntryRedirect`
  // recusa `//evil.com`, `/\evil.com`, `https://…` e as próprias telas de entrada,
  // evitando open redirect e o laço de volta ao formulário.
  const redirectTo = isSafeEntryRedirect(params.redirectTo) ? params.redirectTo : undefined;

  return (
    <AuthShell>
      <main className="space-y-6 rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <PageHeader
          title="Criar conta"
          description="Sua conta é única na plataforma: com ela você participa de quantas instituições quiser, com papéis diferentes em cada uma."
        />

        <AuthForm mode="signup" action={signUpAction} redirectTo={redirectTo} />

        <div className="border-t border-border pt-4 text-center text-sm text-muted-foreground">
          Já tem conta?{' '}
          <AppLink
            href={redirectTo ? `/login?redirectTo=${encodeURIComponent(redirectTo)}` : '/login'}
            className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
          >
            Entrar
          </AppLink>
        </div>
      </main>
    </AuthShell>
  );
}
