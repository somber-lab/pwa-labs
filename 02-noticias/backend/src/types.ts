/** Una noticia. El `id` lo genera el CLIENTE (crypto.randomUUID) para que publicar sea idempotente. */
export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  body: string;
  publishedAt: string;
  updatedAt: string;
}

export interface PushSubscriptionRecord {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

/** Lo que recibe el service worker del lector en el evento `push`. */
export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  newsId?: string;
}
