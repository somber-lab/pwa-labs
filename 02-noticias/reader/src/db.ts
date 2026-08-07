import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { NewsItem } from './types';

/**
 * Copia local de las noticias. El lector no escribe nada en el servidor, así que
 * aquí no hace falta cola de salida: solo una caché para poder leer sin conexión.
 *
 * Guardamos también qué noticias se han visto ya, que es lo que permite marcar
 * las nuevas y contarlas al volver.
 */
interface ReaderDB extends DBSchema {
  news: { key: string; value: NewsItem };
  meta: { key: string; value: unknown };
}

const DB_NAME = 'noticias-lector';
const SEEN_KEY = 'seenIds';

let dbPromise: Promise<IDBPDatabase<ReaderDB>> | null = null;

function getDb(): Promise<IDBPDatabase<ReaderDB>> {
  dbPromise ??= openDB<ReaderDB>(DB_NAME, 1, {
    upgrade(db) {
      db.createObjectStore('news', { keyPath: 'id' });
      db.createObjectStore('meta');
    },
  });
  return dbPromise;
}

export async function readCachedNews(): Promise<NewsItem[]> {
  const db = await getDb();
  const items = await db.getAll('news');
  return items.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

/** Sustituye la caché por lo que diga el servidor: él es la fuente de verdad. */
export async function cacheNews(items: NewsItem[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('news', 'readwrite');
  const store = tx.objectStore('news');
  const keep = new Set(items.map((item) => item.id));

  for (const key of await store.getAllKeys()) {
    if (!keep.has(key)) await store.delete(key);
  }
  for (const item of items) await store.put(item);
  await tx.done;
}

export async function readSeenIds(): Promise<Set<string>> {
  const db = await getDb();
  return new Set(((await db.get('meta', SEEN_KEY)) as string[] | undefined) ?? []);
}

export async function markSeen(ids: string[]): Promise<void> {
  const db = await getDb();
  const seen = await readSeenIds();
  for (const id of ids) seen.add(id);
  await db.put('meta', [...seen], SEEN_KEY);
}
