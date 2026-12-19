'use client';

import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  disableBrowserAlerts,
  dismissPrompt,
  enableBrowserAlerts,
  isPromptDismissed,
  readBrowserAlerts,
  type BrowserAlertView,
} from '@/components/notifications/browser-alerts-client';

const INSTALL_STEPS =
  'No iPhone e no iPad, os avisos funcionam com o site na Tela de Início: no Safari, toque em Compartilhar e em "Adicionar à Tela de Início". Depois abra o Koveno por lá e ligue os avisos.';
const BLOCKED =
  'O navegador está bloqueando os avisos deste site. Para receber, libere as notificações nas configurações do navegador e recarregue a página.';
const FAILED = 'O navegador não conseguiu ligar os avisos agora. Tente de novo em instantes.';

function useBrowserAlerts() {
  const [view, setView] = useState<BrowserAlertView | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let alive = true;
    void readBrowserAlerts().then((next) => {
      if (alive) setView(next);
    });

    return () => {
      alive = false;
    };
  }, []);

  async function enable() {
    if (view?.state !== 'off') return;
    setBusy(true);
    setMessage('');
    const result = await enableBrowserAlerts(view);
    setBusy(false);
    if (result === 'on') setView({ ...view, state: 'on' });
    if (result === 'blocked') setView({ state: 'blocked' });
    if (result === 'failed') setMessage(FAILED);
  }

  async function disable() {
    if (view?.state !== 'on') return;
    setBusy(true);
    setMessage('');
    const ok = await disableBrowserAlerts();
    setBusy(false);
    if (ok) setView({ ...view, state: 'off' });
    else setMessage('Não foi possível desligar os avisos agora. Tente de novo em instantes.');
  }

  return { view, busy, message, enable, disable };
}

/** O convite dentro do sino. Some para quem já ligou, recusou ou recebe no app. */
export function BrowserAlertPrompt() {
  const { view, busy, message, enable } = useBrowserAlerts();
  const [hidden, setHidden] = useState(isPromptDismissed);
  const [asked, setAsked] = useState(false);

  if (hidden || !view || view.state === 'unavailable') return null;
  const offering = view.state === 'needs-install' || (view.state === 'off' && !view.appActive);
  if (!offering && !asked) return null;

  return (
    <div
      className="space-y-2 border-t border-border px-4 py-3"
      data-testid="browser-alert-prompt"
      data-state={view.state}
    >
      <p className="text-xs text-muted-foreground" role="status">
        {view.state === 'on' ? (
          'Pronto: os avisos deste sino vão chegar neste navegador. Para desligar, vá em Minha conta.'
        ) : view.state === 'blocked' ? (
          BLOCKED
        ) : view.state === 'needs-install' ? (
          INSTALL_STEPS
        ) : (
          <>
            <span className="block text-sm font-medium text-foreground">Receber avisos neste navegador?</span>{' '}
            {message || 'Você fica sabendo das novidades mesmo com o site fechado.'}
          </>
        )}
      </p>

      {offering ? (
        <div className="flex gap-2">
          {view.state === 'off' ? (
            <Button
              size="sm"
              disabled={busy}
              data-testid="browser-alert-enable"
              onClick={() => {
                setAsked(true);
                void enable();
              }}
            >
              {busy ? 'Ligando…' : 'Receber avisos'}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            data-testid="browser-alert-dismiss"
            onClick={() => {
              dismissPrompt();
              setHidden(true);
            }}
          >
            {view.state === 'off' ? 'Agora não' : 'Entendi'}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** A opção em Minha conta, que continua lá depois do "Agora não". */
export function BrowserAlertSetting() {
  const { view, busy, message, enable, disable } = useBrowserAlerts();

  if (!view) return <p className="text-sm text-muted-foreground">Verificando este navegador…</p>;

  if (view.state !== 'on' && view.state !== 'off') {
    return (
      <p className="text-sm text-muted-foreground" data-testid="browser-alert-setting" data-state={view.state}>
        {view.state === 'needs-install'
          ? INSTALL_STEPS
          : view.state === 'blocked'
            ? BLOCKED
            : 'Este navegador não recebe avisos. Tente pelo Chrome, Edge, Firefox ou Safari, fora da janela privada.'}
      </p>
    );
  }

  const on = view.state === 'on';

  return (
    <div className="space-y-3" data-testid="browser-alert-setting" data-state={view.state}>
      <p className="text-sm text-foreground" role="status">
        {message || (on ? 'Os avisos estão ligados neste navegador.' : 'Os avisos estão desligados neste navegador.')}
      </p>
      {view.appActive ? (
        <p className="text-sm text-muted-foreground">
          Você já recebe no aplicativo. Para não avisar duas vezes, o navegador só avisa se você desligar os avisos lá.
        </p>
      ) : null}
      <Button
        size="sm"
        variant={on ? 'outline' : 'primary'}
        disabled={busy}
        data-testid="browser-alert-toggle"
        onClick={() => void (on ? disable() : enable())}
      >
        {on ? 'Desligar avisos' : 'Receber avisos'}
      </Button>
    </div>
  );
}
