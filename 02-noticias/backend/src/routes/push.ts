import { Router } from 'express';
import { subscriptionRepo } from '../db.js';
import { notifyReaders, vapidPublicKey } from '../push.js';
import type { PushSubscriptionRecord } from '../types.js';

export const pushRouter = Router();

pushRouter.get('/public-key', (_req, res) => {
  res.json({ publicKey: vapidPublicKey });
});

pushRouter.post('/subscribe', (req, res) => {
  const sub = req.body as Partial<PushSubscriptionRecord> | undefined;

  if (!sub || typeof sub.endpoint !== 'string' || !sub.keys?.p256dh || !sub.keys?.auth) {
    res.status(400).json({ error: 'Suscripción inválida: faltan endpoint o keys.' });
    return;
  }

  subscriptionRepo.save({
    endpoint: sub.endpoint,
    keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
  });

  res.status(201).json({ subscribed: true, total: subscriptionRepo.count() });
});

pushRouter.post('/unsubscribe', (req, res) => {
  const { endpoint } = req.body ?? {};
  if (typeof endpoint !== 'string') {
    res.status(400).json({ error: 'Se requiere `endpoint`.' });
    return;
  }

  subscriptionRepo.remove(endpoint);
  res.json({ unsubscribed: true, total: subscriptionRepo.count() });
});

/** Prueba de extremo a extremo sin necesidad de publicar una noticia. */
pushRouter.post('/test', async (_req, res) => {
  res.json(
    await notifyReaders({
      title: 'Notificación de prueba',
      body: 'Si ves esto, el Web Push funciona de extremo a extremo.',
      url: '/',
      tag: 'test',
    }),
  );
});
