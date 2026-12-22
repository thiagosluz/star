import Link from 'next/link';
import { BadgeCheck, MailQuestion, ShieldAlert } from 'lucide-react';

import { VERIFICATION_COPY, verificationOutcome } from '@/domain/platform/email-verification-rules';
import { getAuthenticatedUser } from '@/lib/auth/session';
import { buttonClasses, PageHeader } from '@/components/ui';
import { PLATFORM_NAV_GROUP } from '@/components/shell/tenant-nav';

export const metadata = { title: 'Confirmação de e-mail' };
export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  RESULTADO DA CONFIRMAÇÃO DE E-MAIL — `/verificacao` (FASE 15)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ESTA PÁGINA EXISTE
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O Better Auth confirma o endereço em `/api/auth/verify-email` e redireciona para
 *  o `callbackURL`. Sem uma página de destino, a pessoa clicava no link do e-mail e
 *  caía na raiz — sem saber se o endereço foi confirmado ou se algo deu errado.
 *
 *  O parâmetro `error` vem da própria biblioteca (`invalid_token`,
 *  `token_expired`): quando ele existe, o token não valia, e a página diz o que
 *  fazer — pedir outro e-mail, que é o caminho de dentro da conta.
 *
 *  A AUSÊNCIA de erro não prova confirmação (FASE 198): quem decide o que a tela afirma
 *  é `verificationOutcome`, pelo dado da conta ou pela marca do link.
 *
 *  A página NÃO exige sessão: o link pode ser aberto em outro navegador, e o aceite
 *  do convite de equipe depende justamente de a pessoa confirmar o endereço que a
 *  instituição cadastrou.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default async function VerificationPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; confirmado?: string | string[] }>;
}) {
  const { error, confirmado } = await searchParams;

  const user = await getAuthenticatedUser();
  const outcome = verificationOutcome({
    error,
    confirmed: confirmado,
    emailVerified: user ? user.emailVerified : null,
  });
  const copy = VERIFICATION_COPY[outcome];

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-6 py-16">
      <PageHeader
        eyebrow={PLATFORM_NAV_GROUP}
        title={copy.title}
        titleTestId="verification-title"
        icon={
          outcome === 'CONFIRMED' ? (
            <BadgeCheck className="size-7 text-success-strong" aria-hidden />
          ) : outcome === 'LINK_FAILED' ? (
            <ShieldAlert className="size-7 text-warning" aria-hidden />
          ) : (
            <MailQuestion className="size-7 text-primary" aria-hidden />
          )
        }
        description={copy.description}
        data-testid="verification-result"
      />

      <p className="text-xs text-muted-foreground">
        {user ? `Você está na conta ${user.email}.` : 'Ninguém está conectado neste navegador.'}
      </p>

      <div className="flex flex-wrap gap-3">
        {user ? (
          <Link href="/selecionar-instituicao" className={buttonClasses({ variant: 'primary' })}>
            Ir para as minhas instituições
          </Link>
        ) : (
          <>
            <Link href="/login" className={buttonClasses({ variant: 'primary' })}>
              Entrar
            </Link>
            <Link href="/signup" className={buttonClasses({ variant: 'outline' })}>
              Criar conta
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
