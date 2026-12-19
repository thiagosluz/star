/**
 * Avisos no navegador: mostra o que o servidor mandou e abre a página certa no clique.
 * Não guarda páginas nem intercepta a navegação: o site continua igual para todo mundo.
 */
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    // O Safari cancela a permissão de quem recebe um aviso e não mostra nada.
  }

  event.waitUntil(
    self.registration.showNotification(data.title || 'Você tem novidades', {
      body: data.body || 'Clique para ver.',
      icon: '/avisos-icone.png',
      badge: '/avisos-simbolo.png',
      lang: 'pt-BR',
      data: { url: data.url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const home = new URL('/', self.location.origin);
  let target = home;
  try {
    const url = new URL(event.notification.data?.url || '/', home);
    if (url.origin === home.origin) target = url;
  } catch {
    // Endereço inválido: abre o início.
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      // Só aproveita a aba que já está na página: trocar o endereço de outra aba apagaria
      // um formulário que a pessoa está preenchendo.
      const open = windows.find((client) => client.url === target.href);

      return open ? open.focus() : self.clients.openWindow(target.href);
    }),
  );
});
