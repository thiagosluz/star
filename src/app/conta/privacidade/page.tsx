import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Eye, Trash2 } from 'lucide-react';

import { getCurrentSession } from '@/lib/auth/session';
import { getAccountOverview } from '@/lib/auth/account-service';
import { ACCOUNT_PRIVACY_PATH, accountLoginPath } from '@/domain/platform/account-nav-rules';
import { deleteOwnAccountAction } from '@/app/actions/account-actions';
import { AccountDeletionForm } from '@/components/account/account-forms';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui';

export const metadata = { title: 'Privacidade da conta' };
export const dynamic = 'force-dynamic';

/** O que os outros veem de você, e a saída definitiva. */
export default async function AccountPrivacyPage() {
  const session = await getCurrentSession();
  if (!session) redirect(accountLoginPath(ACCOUNT_PRIVACY_PATH));

  const account = await getAccountOverview(session.user.id);
  if (!account) redirect('/login');

  return (
    <>
      <Card data-testid="account-public-profile">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Eye className="size-4 text-primary" aria-hidden />
            Perfil público
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            {account.publicHandle ? (
              <>
                Seu perfil público usa o endereço <code>/u/{account.publicHandle}</code> — a
                visibilidade de cada campo é decidida dentro de cada instituição.
              </>
            ) : (
              'Você ainda não tem perfil público. Ele é criado dentro de uma instituição.'
            )}
          </p>
        </CardContent>
      </Card>

      {/* ── Encerramento da própria conta (FASE 110 — LGPD) ────────────────── */}
      <Card id="encerrar-conta" data-testid="account-deletion-section">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="size-4" aria-hidden />
            Encerrar minha conta
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Você pode apagar sua conta sem depender da instituição. Ao confirmar, todas as suas
            sessões, senha, segundo fator, foto, vínculos e respostas pessoais de formulários são
            removidos, e inscrições em eventos futuros são canceladas para liberar vagas.
            Certificados já emitidos preservam sua validade pública de forma anonimizada. Consulte
            os detalhes em{' '}
            <Link href="/privacidade" className="underline underline-offset-4 hover:text-foreground">
              Privacidade
            </Link>
            .
          </p>

          <AccountDeletionForm
            hasPassword={account.hasPassword}
            action={deleteOwnAccountAction}
          />
        </CardContent>
      </Card>
    </>
  );
}
