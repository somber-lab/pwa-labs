export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  body: string;
  publishedAt: string;
  updatedAt: string;
}

/** Una escritura pendiente de enviar, guardada tal cual como petición HTTP. */
export interface OutboxEntry {
  seq?: number;
  newsId: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  url: string;
  body?: unknown;
}
