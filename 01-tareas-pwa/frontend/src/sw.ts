/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkFirst } from 'workbox-strategies';
import { flushOutbox } from './outbox';

declare const self: ServiceWorkerGlobalScope;

interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

// 1) PRECACHÉ DE LA APP SHELL
// vite-plugin-pwa sustituye self.__WB_MANIFEST por la lista de ficheros del build
// (JS, CSS, HTML, iconos) con su hash. Es lo que permite abrir la app sin conexión.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Cualquier navegación se resuelve con el index.html precacheado (SPA).
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/^\/api\//],
  }),
);

// 2) DATOS DE LA API
// NetworkFirst: intenta la red y, si no hay, sirve la última respuesta guardada.
// Así al abrir la app sin conexión se ven las tareas de la última visita.
registerRoute(
  ({ url, request }) => url.pathname === '/api/tasks' && request.method === 'GET',
  new NetworkFirst({ cacheName: 'api-tasks', networkTimeoutSeconds: 3 }),
);

// 3) ACTUALIZACIÓN
// La app avisa al usuario y, si acepta, manda SKIP_WAITING para activar la versión nueva.
self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | undefined)?.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

// 4) NOTIFICACIONES PUSH
// Este evento se dispara aunque no haya ninguna pestaña abierta: lo despierta
// el navegador cuando el servicio de push le entrega el mensaje del servidor.
self.addEventListener('push', (event) => {
  let payload: PushPayload = {
    title: 'Tareas PWA',
    body: 'Tienes una notificación.',
    url: '/',
  };

  try {
    if (event.data) payload = { ...payload, ...(event.data.json() as Partial<PushPayload>) };
  } catch {
    if (event.data) payload.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: payload.tag,
      data: { url: payload.url },
    }),
  );
});

// Al pulsar la notificación: reutilizar una pestaña abierta o abrir una nueva.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data as { url?: string } | undefined)?.url ?? '/';

  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        if ('focus' in client) return client.focus();
      }
      return self.clients.openWindow(target);
    })(),
  );
});

// 5) SINCRONIZACIÓN EN SEGUNDO PLANO
// Background Sync (solo Chromium): el navegador dispara este evento cuando
// recupera la conexión, incluso con la app cerrada. Vaciamos la cola y avisamos
// a las pestañas abiertas para que refresquen.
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
      // Si queda algo pendiente, lanzar un error hace que el navegador reintente.
      if (result.remaining > 0) throw new Error('Quedan operaciones en la cola');
    })(),
  );
});

// Activar la versión nueva en todas las pestañas en cuanto tome el control.
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
