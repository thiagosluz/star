'use client';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  AVISOS NO NAVEGADOR — o lado da pessoa
 *
 *  O registro no servidor morre com a SESSÃO (sair da conta, senha trocada, 7 dias). Por
 *  isso este navegador lembra de QUEM ligou os avisos, com um código opaco: quando a mesma
 *  pessoa volta a entrar, eles religam sozinhos. Outra conta no mesmo computador não herda
 *  nada, e o registro de quem saiu é apagado.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import {
  browserAlertStatusAction,
  disableBrowserAlertsAction,
  enableBrowserAlertsAction,
} from '@/app/actions/browser-alert-actions';

const WORKER_URL = '/avisos-sw.js';
/**
 * O navegador fala com o serviço dele para se inscrever, e sem rede isso não termina nunca.
 * O Chrome recém-instalado trava na primeira tentativa e aceita a segunda na hora (medido).
 */
const SUBSCRIBE_TIMEOUT_MS = 8_000;
const SUBSCRIBE_ATTEMPTS = 3;
const OWNER_KEY = 'koveno:avisos:conta';
const DISMISSED_KEY = 'koveno:avisos:agora-nao';

export type BrowserAlertView =
  /** O navegador não tem o recurso, o servidor está sem chave ou a leitura falhou. */
  | { state: 'unavailable' }
  /** iPhone e iPad: só depois de adicionar o site à Tela de Início. */
  | { state: 'needs-install' }
  /** A pessoa recusou a permissão; só ela desfaz, nas configurações do navegador. */
  | { state: 'blocked' }
  | { state: 'off' | 'on'; publicKey: string; person: string; appActive: boolean };

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Sem armazenamento (janela privada), só não lembra.
  }
}

export const isPromptDismissed = () => read(DISMISSED_KEY) !== null;
export const dismissPrompt = () => write(DISMISSED_KEY, '1');

const isSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** O iPad se apresenta como Mac; o toque é o que o denuncia. */
const isAppleTouch = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration('/');

  return (await registration?.pushManager.getSubscription()) ?? null;
}

function sameKey(subscription: PushSubscription, publicKey: string): boolean {
  const raw = subscription.options.applicationServerKey;
  if (!raw) return true;
  const text = btoa(String.fromCharCode(...new Uint8Array(raw)));

  return text.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') === publicKey;
}

function withTimeout<T>(task: Promise<T>): Promise<T> {
  let timer = 0;
  const limit = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error('tempo esgotado')), SUBSCRIBE_TIMEOUT_MS);
  });

  return Promise.race([task, limit]).finally(() => window.clearTimeout(timer));
}

async function subscribe(publicKey: string): Promise<boolean> {
  await navigator.serviceWorker.register(WORKER_URL, { scope: '/', updateViaCache: 'none' });
  const registration = await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !sameKey(subscription, publicKey)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  for (let attempt = 1; !subscription; attempt += 1) {
    try {
      subscription = await withTimeout(
        registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }),
      );
    } catch (error) {
      if (attempt >= SUBSCRIBE_ATTEMPTS) throw error;
    }
  }

  const { endpoint, keys } = subscription.toJSON();
  const result = await enableBrowserAlertsAction({ endpoint, p256dh: keys?.p256dh, auth: keys?.auth });

  return result.ok;
}

/** Lê a situação e, se quem voltou é a pessoa que tinha ligado, religa. */
export async function readBrowserAlerts(): Promise<BrowserAlertView> {
  try {
    if (!isSupported()) {
      if (!isAppleTouch()) return { state: 'unavailable' };
      const status = await browserAlertStatusAction(null);

      return { state: status?.publicKey ? 'needs-install' : 'unavailable' };
    }

    const subscription = await currentSubscription();
    const status = await browserAlertStatusAction(subscription?.endpoint ?? null);
    if (!status?.publicKey) return { state: 'unavailable' };
    if (Notification.permission === 'denied') return { state: 'blocked' };

    const { publicKey, person, appActive } = status;
    let on = status.on && subscription !== null && sameKey(subscription, publicKey);
    if (!on && Notification.permission === 'granted' && read(OWNER_KEY) === person) {
      on = await subscribe(publicKey);
    }

    return { state: on ? 'on' : 'off', publicKey, person, appActive };
  } catch {
    return { state: 'unavailable' };
  }
}

/** Chamar direto do clique: o Safari só mostra a pergunta dentro dele. */
export async function enableBrowserAlerts(input: {
  publicKey: string;
  person: string;
}): Promise<'on' | 'blocked' | 'dismissed' | 'failed'> {
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'denied') return 'blocked';
    if (permission !== 'granted') return 'dismissed';
    if (!(await subscribe(input.publicKey))) return 'failed';
    write(OWNER_KEY, input.person);

    return 'on';
  } catch {
    return 'failed';
  }
}

export async function disableBrowserAlerts(): Promise<boolean> {
  try {
    const subscription = await currentSubscription();
    if (subscription) {
      const result = await disableBrowserAlertsAction(subscription.endpoint);
      if (!result.ok) return false;
    }
    write(OWNER_KEY, null);
    // O servidor já esqueceu este navegador: se isto falhar, nada mais chega.
    await subscription?.unsubscribe().catch(() => false);

    return true;
  } catch {
    return false;
  }
}

let syncing: Promise<unknown> | null = null;

/** Ao abrir o site: só para quem já ligou os avisos aqui. Os dois sinos dividem a leitura. */
export function syncBrowserAlerts(): void {
  if (read(OWNER_KEY) === null || syncing) return;
  syncing = readBrowserAlerts().finally(() => {
    syncing = null;
  });
}
