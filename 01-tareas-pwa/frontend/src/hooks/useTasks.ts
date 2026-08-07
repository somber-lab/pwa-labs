import { useCallback, useEffect, useRef, useState } from 'react';
import { api, endpoints } from '../api';
import {
  countOutbox,
  deleteLocalTask,
  enqueue,
  pendingTaskIds,
  readLocalTasks,
  replaceLocalTasks,
  writeLocalTask,
} from '../db';
import { flushOutbox } from '../outbox';
import type { Task } from '../types';

interface SyncCapableRegistration extends ServiceWorkerRegistration {
  sync?: { register: (tag: string) => Promise<void> };
}

/** Pide al navegador que reintente la cola cuando vuelva la conexión, aunque la app esté cerrada. */
async function requestBackgroundSync(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = (await navigator.serviceWorker.ready) as SyncCapableRegistration;
    await registration.sync?.register('outbox');
  } catch {
    // Safari y Firefox no implementan Background Sync: se sincroniza con el evento `online`.
  }
}

export function useTasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [queued, setQueued] = useState(0);
  const [loading, setLoading] = useState(true);
  const syncing = useRef(false);

  /** Vuelca IndexedDB a la UI. Es la única fuente de verdad de lo que se pinta. */
  const refresh = useCallback(async () => {
    const [local, ids, count] = await Promise.all([readLocalTasks(), pendingTaskIds(), countOutbox()]);
    setTasks(local);
    setPending(ids);
    setQueued(count);
  }, []);

  /** Vacía la cola y luego trae el estado del servidor. Nunca al revés. */
  const sync = useCallback(async () => {
    if (syncing.current || !navigator.onLine) return;
    syncing.current = true;
    try {
      await flushOutbox();
      const serverTasks = await api.tasks();
      await replaceLocalTasks(serverTasks);
    } catch {
      // Sin red: nos quedamos con la copia local, que ya es correcta.
    } finally {
      syncing.current = false;
      await refresh();
    }
  }, [refresh]);

  useEffect(() => {
    void (async () => {
      await refresh();
      setLoading(false);
      await sync();
    })();

    const onOnline = () => void sync();
    window.addEventListener('online', onOnline);

    // El service worker avisa cuando ha vaciado la cola por Background Sync.
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { type?: string } | undefined)?.type === 'outbox-flushed') void sync();
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);

    return () => {
      window.removeEventListener('online', onOnline);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, [refresh, sync]);

  /**
   * Todas las mutaciones siguen el mismo patrón:
   *   1. escribir en IndexedDB (la UI reacciona al instante, haya red o no)
   *   2. encolar la petición HTTP
   *   3. intentar vaciar la cola
   * El id lo genera el cliente, así que reenviar la operación no duplica nada.
   */
  const addTask = useCallback(
    async (title: string) => {
      const now = new Date().toISOString();
      const task: Task = {
        id: crypto.randomUUID(),
        title: title.trim(),
        done: false,
        createdAt: now,
        updatedAt: now,
      };

      await writeLocalTask(task);
      await enqueue({
        taskId: task.id,
        method: 'POST',
        url: endpoints.createTask,
        body: { id: task.id, title: task.title },
      });
      await refresh();
      await requestBackgroundSync();
      await sync();
    },
    [refresh, sync],
  );

  const toggleTask = useCallback(
    async (task: Task) => {
      const updated: Task = { ...task, done: !task.done, updatedAt: new Date().toISOString() };

      await writeLocalTask(updated);
      await enqueue({
        taskId: task.id,
        method: 'PATCH',
        url: endpoints.task(task.id),
        body: { done: updated.done },
      });
      await refresh();
      await requestBackgroundSync();
      await sync();
    },
    [refresh, sync],
  );

  const removeTask = useCallback(
    async (id: string) => {
      await deleteLocalTask(id);
      await enqueue({ taskId: id, method: 'DELETE', url: endpoints.task(id) });
      await refresh();
      await requestBackgroundSync();
      await sync();
    },
    [refresh, sync],
  );

  /** El recordatorio lo programa el servidor, así que sí necesita conexión. */
  const remind = useCallback((id: string, delaySeconds: number) => api.remind(id, delaySeconds), []);

  return { tasks, pending, queued, loading, addTask, toggleTask, removeTask, remind, sync };
}
