import webpush from 'web-push';
import { subscriptionRepo } from './db.js';
import type { PushPayload } from './types.js';

/**
 * Claves VAPID: identifican a este servidor ante el servicio de push del navegador.
 * Si no se fijan en el entorno se generan al arrancar, y entonces las suscripciones
 * guardadas en la base de datos dejan de servir aunque sigan ahí.
 */
function resolveKeys(): { publicKey: string; privateKey: string } {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;

  if (publicKey && privateKey) return { publicKey, privateKey };

  const generated = webpush.generateVAPIDKeys();
  console.warn(
    '[push] Sin VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY: se generan al vuelo.\n' +
      '       Las suscripciones existentes dejarán de recibir notificaciones.\n' +
      '       Copia esto a tu .env:\n' +
      `       VAPID_PUBLIC_KEY=${generated.publicKey}\n` +
      `       VAPID_PRIVATE_KEY=${generated.privateKey}`,
  );
  return generated;
}

const keys = resolveKeys();

webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:demo@example.com', keys.publicKey, keys.privateKey);

export const vapidPublicKey = keys.publicKey;

/**
 * Envía la notificación a todos los lectores suscritos.
 * Las suscripciones que el servicio de push rechaza se borran de la base de datos.
 */
export async function notifyReaders(payload: PushPayload): Promise<{ sent: number; removed: number }> {
  const targets = subscriptionRepo.list();
  let sent = 0;
  let removed = 0;

  await Promise.all(
    targets.map(async (sub) => {
      try {
        await webpush.sendNotification(sub, JSON.stringify(payload));
        sent += 1;
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        // 404/410: el navegador ya no acepta la suscripción.
        // 403: se creó con otras claves VAPID, nunca va a funcionar.
        if (statusCode === 404 || statusCode === 410 || statusCode === 403) {
          subscriptionRepo.remove(sub.endpoint);
          removed += 1;
        } else {
          console.error('[push] Error al notificar:', statusCode ?? error);
        }
      }
    }),
  );

  console.log(`[push] Notificación enviada a ${sent} lector(es); ${removed} suscripción(es) caducadas.`);
  return { sent, removed };
}
