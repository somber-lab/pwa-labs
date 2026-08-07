/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope;

interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  newsId?: string;
}

// App shell precacheada: el lector abre sin conexión.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//] }));

// Las noticias: red primero y, si no hay, la última copia guardada.
registerRoute(
  ({ url, request }) => url.pathname.startsWith('/api/news') && request.method === 'GET',
  new NetworkFirst({ cacheName: 'api-news', networkTimeoutSeconds: 3 }),
);

self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | undefined)?.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

/**
 * Aquí está lo interesante de este ejemplo.
 *
 * El navegador despierta al service worker cuando el servidor publica una
 * noticia, haya o no una pestaña abierta. Hacemos dos cosas:
 *   1. mostrar la notificación del sistema (obligatorio: el permiso se concede
 *      con `userVisibleOnly`, así que no se puede recibir un push en silencio);
 *   2. avisar a las pestañas abiertas para que recarguen la lista al vuelo.
 *
 * Si no hay ninguna abierta, el paso 2 no hace nada y no pasa nada: al abrir la
 * app se piden los datos frescos igualmente.
 */
self.addEventListener('push', (event) => {
  let payload: PushPayload = { title: 'Noticias', body: 'Hay novedades.', url: '/' };
  try {
    if (event.data) payload = { ...payload, ...(event.data.json() as Partial<PushPayload>) };
  } catch {
    if (event.data) payload.body = event.data.text();
  }

  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        client.postMessage({ type: 'news-published', newsId: payload.newsId });
      }

      await self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: payload.tag,
        data: { url: payload.url },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data as { url?: string } | undefined)?.url ?? '/';

  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        if ('focus' in client) {
          client.postMessage({ type: 'news-published' });
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
