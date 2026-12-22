import Link from 'next/link';
import { UserRound } from 'lucide-react';

import { signOutAction } from '@/app/actions/auth-actions';
import { buttonClasses, FormStatusButton, PageHeader, TabNav } from '@/components/ui';
import { ACCOUNT_SECTIONS } from '@/domain/platform/account-nav-rules';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  MINHA CONTA — a área da IDENTIDADE (FASE 47)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE ESTA PÁGINA É GLOBAL, E NÃO DENTRO DE UMA INSTITUIÇÃO
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Nome, e-mail, senha, segundo fator, foto e sessões são da PESSOA — valem para ela
 *  em qualquer casa, e existem mesmo para quem não tem vínculo nenhum (é o caso de
 *  quem se inscreve num evento público). Uma área por instituição daria à mesma pessoa
 *  várias "contas" diferentes e deixaria de fora justamente quem mais precisa
 *  recuperar a senha. A identidade é global desde a ADR-002; a tela passou a refletir
 *  isso.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  QUATRO PÁGINAS, E NÃO ABAS NO NAVEGADOR (FASE 201 · ADR-721)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Aqui ficam o título, as abas e o "Sair". Cada página lê só o que mostra: trocar o
 *  tema não consulta mais sessões, vínculos e histórico de segurança.
 *
 *  A entrada é conferida em CADA página, não aqui: o layout não é refeito ao navegar
 *  entre irmãs, e só a página sabe para onde o login deve devolver.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O QUE A TELA DIZ SEM ARREDONDAR
 *  ─────────────────────────────────────────────────────────────────────────────
 *    • a foto é pública (a matriz de visibilidade decide se ela APARECE na página);
 *    • os códigos de recuperação aparecem uma vez só;
 *    • o segundo fator só vale depois do código confirmado;
 *    • trocar a senha encerra as outras sessões;
 *    • a foto enviada pela ORGANIZAÇÃO (FASE 46) aparece aqui como foto da conta, e
 *      o palestrante pode trocá-la daqui também.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-6 py-10">
      {/* Fora de qualquer instituição, a tela não ganha trilha inventada: a saída é uma ação. */}
      <PageHeader
        title="Minha conta"
        icon={<UserRound className="size-6 text-primary" aria-hidden />}
        description="Seus dados de acesso valem em qualquer instituição — e existem mesmo para quem participa sem vínculo."
        actions={
          <Link
            href="/selecionar-instituicao"
            className={buttonClasses({ variant: 'outline', size: 'sm' })}
          >
            Voltar para as minhas instituições
          </Link>
        }
      />

      <TabNav items={ACCOUNT_SECTIONS} label="Partes da conta" />

      {children}

      <footer className="flex justify-end pb-6">
        <form action={signOutAction}>
          <FormStatusButton
            className={buttonClasses({ variant: 'outline', size: 'sm' })}
            showSpinner
            pendingContent="Saindo…"
            data-testid="account-sign-out"
          >
            Sair da conta
          </FormStatusButton>
        </form>
      </footer>
    </main>
  );
}
