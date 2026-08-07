/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkFirst } from 'workbox-strategies';
import { flushOutbox } from './outbox';

declare const self: ServiceWorkerGlobalScope;

// App shell precacheada: la redacción abre sin conexión.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//] }));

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
 * Background Sync: el navegador dispara esto al recuperar la conexión, incluso
 * con la app cerrada. Es lo que permite escribir una noticia en el metro y que
 * se publique sola al salir, sin volver a abrir nada.
 *
 * Esta app no escucha `push`: las notificaciones son cosa del lector.
 */
self.addEventListener('sync', (event) => {
  const syncEvent = event as ExtendableEvent & { tag: string };
  if (syncEvent.tag !== 'outbox') return;

  syncEvent.waitUntil(
    (async () => {
      const result = await flushOutbox();
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        client.postMessage({ type: 'outbox-flushed', ...result });
      }
      // Si queda algo pendiente, fallar hace que el navegador reintente más tarde.
      if (result.remaining > 0) throw new Error('Quedan publicaciones en la cola');
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
