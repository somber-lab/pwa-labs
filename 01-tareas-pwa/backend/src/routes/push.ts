import { Router } from 'express';
import { broadcast, vapidPublicKey } from '../push.js';
import { subscriptionStore } from '../store.js';
import type { PushSubscriptionRecord } from '../types.js';

export const pushRouter = Router();

/** El cliente necesita la clave pública para llamar a pushManager.subscribe(). */
pushRouter.get('/public-key', (_req, res) => {
  res.json({ publicKey: vapidPublicKey });
});

pushRouter.post('/subscribe', (req, res) => {
  const sub = req.body as Partial<PushSubscriptionRecord> | undefined;

  if (!sub || typeof sub.endpoint !== 'string' || !sub.keys?.p256dh || !sub.keys?.auth) {
    res.status(400).json({ error: 'Suscripción inválida: faltan endpoint o keys.' });
    return;
  }

  subscriptionStore.save({
    endpoint: sub.endpoint,
    expirationTime: sub.expirationTime ?? null,
    keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
  });

  res.status(201).json({ subscribed: true, total: subscriptionStore.count() });
});

pushRouter.post('/unsubscribe', (req, res) => {
  const { endpoint } = req.body ?? {};
  if (typeof endpoint !== 'string') {
    res.status(400).json({ error: 'Se requiere `endpoint`.' });
    return;
  }

  subscriptionStore.remove(endpoint);
  res.json({ unsubscribed: true, total: subscriptionStore.count() });
});

/** Atajo para probar el push sin crear una tarea. */
pushRouter.post('/test', async (_req, res) => {
  const result = await broadcast({
    title: 'Notificación de prueba',
    body: 'Si ves esto, el Web Push funciona de extremo a extremo.',
    url: '/',
    tag: 'test',
  });
  res.json(result);
});
