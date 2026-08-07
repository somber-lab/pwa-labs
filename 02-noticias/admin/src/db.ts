import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { NewsItem, OutboxEntry } from './types';

/**
 * Dos almacenes:
 *  - `news`:   copia local de las noticias, para trabajar sin conexión.
 *  - `outbox`: publicaciones y cambios pendientes de llegar al servidor.
 *
 * La UI siempre pinta desde aquí, nunca directamente de la respuesta HTTP.
 */
interface AdminDB extends DBSchema {
  news: { key: string; value: NewsItem };
  outbox: { key: number; value: OutboxEntry };
}

let dbPromise: Promise<IDBPDatabase<AdminDB>> | null = null;

function getDb(): Promise<IDBPDatabase<AdminDB>> {
  dbPromise ??= openDB<AdminDB>('noticias-admin', 1, {
    upgrade(db) {
      db.createObjectStore('news', { keyPath: 'id' });
      db.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
    },
  });
  return dbPromise;
}

export async function readLocalNews(): Promise<NewsItem[]> {
  const db = await getDb();
  const items = await db.getAll('news');
  return items.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

export async function writeLocalNews(item: NewsItem): Promise<void> {
  const db = await getDb();
  await db.put('news', item);
}

export async function deleteLocalNews(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('news', id);
}

/** Realinea con el servidor, respetando lo que aún está en la cola. */
export async function replaceLocalNews(serverNews: NewsItem[]): Promise<void> {
  const db = await getDb();
  const pending = await pendingNewsIds();

  const tx = db.transaction('news', 'readwrite');
  const store = tx.objectStore('news');
  const keep = new Set(serverNews.map((item) => item.id));

  for (const key of await store.getAllKeys()) {
    if (!keep.has(key) && !pending.has(key)) await store.delete(key);
  }
  for (const item of serverNews) {
    if (!pending.has(item.id)) await store.put(item);
  }
  await tx.done;
}

export async function enqueue(entry: OutboxEntry): Promise<void> {
  const db = await getDb();
  await db.add('outbox', entry);
}

export async function readOutbox(): Promise<OutboxEntry[]> {
  const db = await getDb();
  return db.getAll('outbox');
}

export async function dropOutboxEntry(seq: number): Promise<void> {
  const db = await getDb();
  await db.delete('outbox', seq);
}

export async function countOutbox(): Promise<number> {
  const db = await getDb();
  return db.count('outbox');
}

export async function pendingNewsIds(): Promise<Set<string>> {
  const db = await getDb();
  const entries = await db.getAll('outbox');
  return new Set(entries.map((entry) => entry.newsId));
}
