import { api } from './api';

/**
 * La clave VAPID pública viaja en base64url y `pushManager.subscribe`
 * la exige como bytes crudos.
 */
function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalized);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

/** ¿La suscripción existente se hizo con la clave VAPID que usa ahora el servidor? */
function sameKey(current: ArrayBuffer | null, expected: Uint8Array): boolean {
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === expected.length && bytes.every((byte, i) => byte === expected[i]);
}

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

/**
 * Pide permiso, se suscribe en el navegador y registra la suscripción en el backend.
 * A partir de ahí el servidor puede notificar aunque la app esté cerrada.
 */
export async function enablePush(): Promise<PushSubscription> {
  if (!pushSupported()) throw new Error('Este navegador no soporta Web Push.');

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Has bloqueado las notificaciones. Habilítalas desde el candado de la barra de direcciones.'
        : 'No se ha concedido el permiso de notificaciones.',
    );
  }

  const registration = await navigator.serviceWorker.ready;
  const { publicKey } = await api.publicKey();
  const serverKey = urlBase64ToUint8Array(publicKey);

  // Si el servidor regeneró sus claves VAPID (pasa en cada reinicio si no se
  // fijan en el entorno), la suscripción antigua deja de entregar en silencio:
  // hay que descartarla y crear una nueva con la clave actual.
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !sameKey(subscription.options.applicationServerKey, serverKey)) {
    await subscription.unsubscribe();
    subscription = null;
  }

  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: serverKey as BufferSource,
  });

  await api.subscribe(subscription.toJSON());
  return subscription;
}

/**
 * Se llama al arrancar la app. Hace dos cosas:
 *  - reenvía la suscripción al servidor, que la guarda en memoria y la pierde al reiniciar;
 *  - descarta la suscripción si se creó con una clave VAPID que el servidor ya no usa,
 *    porque en ese caso el push fallaría con un 403 que el usuario nunca vería.
 *
 * Devuelve si queda una suscripción utilizable.
 */
export async function syncSubscription(): Promise<boolean> {
  const subscription = await currentSubscription();
  if (!subscription) return false;
  if (!navigator.onLine) return true; // sin red no se puede comprobar: se reintenta luego

  try {
    const { publicKey } = await api.publicKey();
    if (!sameKey(subscription.options.applicationServerKey, urlBase64ToUint8Array(publicKey))) {
      await subscription.unsubscribe();
      return false;
    }
    await api.subscribe(subscription.toJSON());
  } catch {
    // El servidor no responde: la suscripción sigue siendo válida, se reenviará al próximo arranque.
  }
  return true;
}

export async function disablePush(): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;

  await api.unsubscribe(subscription.endpoint).catch(() => undefined);
  await subscription.unsubscribe();
}
