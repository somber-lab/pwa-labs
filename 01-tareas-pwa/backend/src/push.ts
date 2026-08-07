import webpush from 'web-push';
import { subscriptionStore } from './store.js';
import type { PushPayload } from './types.js';

/**
 * Las claves VAPID identifican al servidor ante el servicio de push del navegador
 * (FCM, Mozilla autopush, WNS...). La pública viaja al cliente y se usa al suscribirse;
 * la privada firma cada envío y NUNCA sale del servidor.
 */
function resolveKeys(): { publicKey: string; privateKey: string } {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;

  if (publicKey && privateKey) return { publicKey, privateKey };

  const generated = webpush.generateVAPIDKeys();
  console.warn(
    '[push] No hay VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY en el entorno: se generan al vuelo.\n' +
      '       Las suscripciones dejarán de ser válidas en cada reinicio.\n' +
      '       Para fijarlas, copia estas líneas a tu .env:\n' +
      `       VAPID_PUBLIC_KEY=${generated.publicKey}\n` +
      `       VAPID_PRIVATE_KEY=${generated.privateKey}`,
  );
  return generated;
}

const keys = resolveKeys();
const subject = process.env.VAPID_SUBJECT ?? 'mailto:demo@example.com';

webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);

export const vapidPublicKey = keys.publicKey;

/**
 * Envía la notificación a todas las suscripciones registradas.
 * Un 404/410 significa que el navegador ya no acepta esa suscripción: se descarta.
 */
export async function broadcast(payload: PushPayload): Promise<{ sent: number; removed: number }> {
  const targets = subscriptionStore.list();
  let sent = 0;
  let removed = 0;

  await Promise.all(
    targets.map(async (sub) => {
      try {
        await webpush.sendNotification(sub, JSON.stringify(payload));
        sent += 1;
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        // 404/410: el navegador ya no acepta esa suscripción.
        // 403: se creó con otra clave VAPID, así que con las actuales nunca funcionará.
        if (statusCode === 404 || statusCode === 410 || statusCode === 403) {
          subscriptionStore.remove(sub.endpoint);
          removed += 1;
        } else {
          console.error('[push] Error enviando notificación:', statusCode ?? error);
        }
      }
    }),
  );

  return { sent, removed };
}
