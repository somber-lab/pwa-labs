/** Una tarea de la lista. El `id` lo genera el CLIENTE (crypto.randomUUID). */
export interface Task {
  id: string;
  title: string;
  done: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Suscripción Web Push tal y como la entrega el navegador. */
export interface PushSubscriptionRecord {
  endpoint: string;
  expirationTime: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

/** Payload que el service worker recibe en el evento `push`. */
export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}
