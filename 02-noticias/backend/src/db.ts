import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { NewsItem, PushSubscriptionRecord } from './types.js';

/**
 * Persistencia en SQLite con el módulo `node:sqlite`, que viene incluido en Node.
 * Cero dependencias nativas que compilar, a cambio de arrancar con la bandera
 * --experimental-sqlite (ver los scripts de package.json y el Dockerfile).
 *
 * El fichero vive en un volumen de Docker, así que los datos sobreviven a
 * `docker compose down` — a diferencia del ejemplo anterior, que era en memoria.
 */
const DB_PATH = process.env.DB_PATH ?? './data/news.db';

mkdirSync(dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);

// WAL permite leer mientras se escribe; es el modo recomendado para servidores.
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS news (
    id            TEXT PRIMARY KEY,
    title         TEXT NOT NULL,
    summary       TEXT NOT NULL,
    body          TEXT NOT NULL,
    published_at  TEXT NOT NULL,
    updated_at    TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_news_published_at ON news (published_at DESC);

  CREATE TABLE IF NOT EXISTS subscriptions (
    endpoint    TEXT PRIMARY KEY,
    p256dh      TEXT NOT NULL,
    auth        TEXT NOT NULL,
    created_at  TEXT NOT NULL
  );
`);

/** SQLite guarda snake_case; la API habla camelCase. */
interface NewsRow {
  id: string;
  title: string;
  summary: string;
  body: string;
  published_at: string;
  updated_at: string;
}

const toNews = (row: NewsRow): NewsItem => ({
  id: row.id,
  title: row.title,
  summary: row.summary,
  body: row.body,
  publishedAt: row.published_at,
  updatedAt: row.updated_at,
});

const statements = {
  list: db.prepare('SELECT * FROM news ORDER BY published_at DESC'),
  get: db.prepare('SELECT * FROM news WHERE id = ?'),
  insert: db.prepare(
    `INSERT INTO news (id, title, summary, body, published_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO NOTHING`,
  ),
  update: db.prepare(
    `UPDATE news SET title = ?, summary = ?, body = ?, updated_at = ? WHERE id = ?`,
  ),
  remove: db.prepare('DELETE FROM news WHERE id = ?'),

  saveSub: db.prepare(
    `INSERT INTO subscriptions (endpoint, p256dh, auth, created_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth`,
  ),
  listSubs: db.prepare('SELECT endpoint, p256dh, auth FROM subscriptions'),
  removeSub: db.prepare('DELETE FROM subscriptions WHERE endpoint = ?'),
  countSubs: db.prepare('SELECT COUNT(*) AS total FROM subscriptions'),
};

export const newsRepo = {
  list(): NewsItem[] {
    return (statements.list.all() as unknown as NewsRow[]).map(toNews);
  },

  get(id: string): NewsItem | undefined {
    const row = statements.get.get(id) as unknown as NewsRow | undefined;
    return row ? toNews(row) : undefined;
  },

  /**
   * Alta idempotente gracias a `ON CONFLICT(id) DO NOTHING`: reintentar una
   * publicación encolada sin conexión no duplica la noticia. `changes` nos dice
   * si realmente se insertó, que es lo que decide si hay que notificar.
   */
  create(item: Omit<NewsItem, 'updatedAt'>): { news: NewsItem; created: boolean } {
    const result = statements.insert.run(
      item.id,
      item.title,
      item.summary,
      item.body,
      item.publishedAt,
      item.publishedAt,
    );
    return { news: this.get(item.id)!, created: result.changes > 0 };
  },

  /**
   * Edición. Devuelve `changed: false` si el contenido acaba igual que estaba.
   *
   * Esto es lo que hace que reintentar un PATCH de la cola sea inofensivo: un
   * `UPDATE` de SQLite informa de una fila afectada aunque escriba los mismos
   * valores, así que sin esta comparación un doble reenvío —la página y el
   * Background Sync pueden vaciar la cola a la vez— notificaría dos veces.
   */
  update(
    id: string,
    patch: Partial<Pick<NewsItem, 'title' | 'summary' | 'body'>>,
  ): { news: NewsItem; changed: boolean } | undefined {
    const current = this.get(id);
    if (!current) return undefined;

    const next = {
      title: patch.title ?? current.title,
      summary: patch.summary ?? current.summary,
      body: patch.body ?? current.body,
    };

    if (next.title === current.title && next.summary === current.summary && next.body === current.body) {
      return { news: current, changed: false };
    }

    statements.update.run(next.title, next.summary, next.body, new Date().toISOString(), id);
    return { news: this.get(id)!, changed: true };
  },

  remove(id: string): void {
    statements.remove.run(id);
  },
};

interface SubRow {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export const subscriptionRepo = {
  list(): PushSubscriptionRecord[] {
    return (statements.listSubs.all() as unknown as SubRow[]).map((row) => ({
      endpoint: row.endpoint,
      keys: { p256dh: row.p256dh, auth: row.auth },
    }));
  },

  save(sub: PushSubscriptionRecord): void {
    statements.saveSub.run(sub.endpoint, sub.keys.p256dh, sub.keys.auth, new Date().toISOString());
  },

  remove(endpoint: string): void {
    statements.removeSub.run(endpoint);
  },

  count(): number {
    return (statements.countSubs.get() as unknown as { total: number }).total;
  },
};

export function closeDb(): void {
  db.close();
}
