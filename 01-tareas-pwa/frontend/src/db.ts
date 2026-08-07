import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { OutboxEntry, Task } from './types';

/**
 * IndexedDB es el almacén que comparten la página y el service worker.
 * Guardamos dos cosas:
 *  - `tasks`:  copia local de la lista, para poder pintar la app sin conexión.
 *  - `outbox`: cola de escrituras que aún no han llegado al servidor.
 */
interface PwaDB extends DBSchema {
  tasks: { key: string; value: Task };
  outbox: { key: number; value: OutboxEntry };
}

const DB_NAME = 'tareas-pwa';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<PwaDB>> | null = null;

function getDb(): Promise<IDBPDatabase<PwaDB>> {
  dbPromise ??= openDB<PwaDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      db.createObjectStore('tasks', { keyPath: 'id' });
      db.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
    },
  });
  return dbPromise;
}

// --- tareas locales ---------------------------------------------------------

export async function readLocalTasks(): Promise<Task[]> {
  const db = await getDb();
  const tasks = await db.getAll('tasks');
  return tasks.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function writeLocalTask(task: Task): Promise<void> {
  const db = await getDb();
  await db.put('tasks', task);
}

export async function deleteLocalTask(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('tasks', id);
}

/**
 * Sustituye la copia local por la del servidor, respetando las tareas que
 * todavía están en la cola: esas son más recientes que lo que el servidor sabe.
 */
export async function replaceLocalTasks(serverTasks: Task[]): Promise<void> {
  const db = await getDb();
  const pending = await pendingTaskIds();

  const tx = db.transaction('tasks', 'readwrite');
  const store = tx.objectStore('tasks');
  const keep = new Set(serverTasks.map((task) => task.id));

  for (const key of await store.getAllKeys()) {
    if (!keep.has(key) && !pending.has(key)) await store.delete(key);
  }
  for (const task of serverTasks) {
    if (!pending.has(task.id)) await store.put(task);
  }
  await tx.done;
}

// --- cola de salida ---------------------------------------------------------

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

/** Ids de tareas con cambios sin sincronizar (se marcan en la UI). */
export async function pendingTaskIds(): Promise<Set<string>> {
  const db = await getDb();
  const entries = await db.getAll('outbox');
  return new Set(entries.map((entry) => entry.taskId));
}
