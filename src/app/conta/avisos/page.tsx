import { redirect } from 'next/navigation';
import { BellRing, SunMoon } from 'lucide-react';

import { getCurrentSession } from '@/lib/auth/session';
import { webPushPublicKey } from '@/lib/platform/push/web-push-client';
import { ACCOUNT_ALERTS_PATH, accountLoginPath } from '@/domain/platform/account-nav-rules';
import { BrowserAlertSetting } from '@/components/notifications/browser-alerts';
import { ThemeChoice } from '@/components/theme/theme-choice';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui';

export const metadata = { title: 'Avisos e aparência' };
export const dynamic = 'force-dynamic';

/** O que vale só para ESTE navegador: avisos e tema. */
export default async function AccountAlertsPage() {
  const session = await getCurrentSession();
  if (!session) redirect(accountLoginPath(ACCOUNT_ALERTS_PATH));

  return (
    <>
      {/* ── Avisos no navegador ─────────────────────────────────────────────── */}
      {webPushPublicKey() ? (
        <Card id="avisos">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BellRing className="size-4 text-primary" aria-hidden />
              Avisos no navegador
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Recados, cartas, certificados, missões e decisões chegam aqui mesmo com o site
              fechado. O aviso diz só o tipo da novidade, sem o conteúdo, e vale para{' '}
              <strong className="font-medium text-foreground">este navegador</strong>. Ao sair da
              conta, eles param até você entrar de novo aqui.
            </p>

            <BrowserAlertSetting />
          </CardContent>
        </Card>
      ) : null}

      {/* ── Aparência (FASE 61) ─────────────────────────────────────────────── */}
      {/**
        * ───────────────────────────────────────────────────────────────────────────
        *  O TEMA É DESTE NAVEGADOR, E A TELA DIZ ISSO — NÃO É UM DADO DA CONTA
        *  ───────────────────────────────────────────────────────────────────────────
        *  A alternativa descartada foi a coluna no banco. O aviso existe porque a
        *  confusão contrária é a esperada: quem escolhe escuro aqui e abre o
        *  sistema em outra máquina encontra claro, e sem a frase concluiria que a
        *  preferência "não salvou". Ela salvou — no navegador em que foi feita.
        */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <SunMoon className="size-4 text-primary" aria-hidden />
            Aparência
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            O tema vale para{' '}
            <strong className="font-medium text-foreground">este navegador</strong>, não para a
            sua conta: você pode preferir escuro no celular e claro no computador do trabalho.
            Sem escolha gravada, a plataforma acompanha o tema do seu sistema operacional.
          </p>

          <ThemeChoice variant="account" />
        </CardContent>
      </Card>
    </>
  );
}
