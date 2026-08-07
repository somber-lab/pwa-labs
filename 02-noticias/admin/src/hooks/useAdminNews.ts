import { useCallback, useEffect, useRef, useState } from 'react';
import { api, endpoints } from '../api';
import {
  countOutbox,
  deleteLocalNews,
  enqueue,
  pendingNewsIds,
  readLocalNews,
  replaceLocalNews,
  writeLocalNews,
} from '../db';
import { flushOutbox } from '../outbox';
import type { NewsItem } from '../types';

interface SyncCapableRegistration extends ServiceWorkerRegistration {
  sync?: { register: (tag: string) => Promise<void> };
}

async function requestBackgroundSync(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = (await navigator.serviceWorker.ready) as SyncCapableRegistration;
    await registration.sync?.register('outbox');
  } catch {
    // Safari y Firefox no lo implementan: se sincroniza con el evento `online`.
  }
}

export function useAdminNews() {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [queued, setQueued] = useState(0);
  const [loading, setLoading] = useState(true);
  const syncing = useRef(false);

  const refresh = useCallback(async () => {
    const [items, ids, count] = await Promise.all([readLocalNews(), pendingNewsIds(), countOutbox()]);
    setNews(items);
    setPending(ids);
    setQueued(count);
  }, []);

  /** Primero vaciar la cola, luego traer del servidor. Nunca al revés. */
  const sync = useCallback(async () => {
    if (syncing.current || !navigator.onLine) return;
    syncing.current = true;
    try {
      await flushOutbox();
      await replaceLocalNews(await api.news());
    } catch {
      // Sin servidor: nos quedamos con la copia local.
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
   * Publicar: escribir en IndexedDB, encolar la petición e intentar enviarla.
   * El id lo genera el cliente, así que si la cola reintenta no se duplica la
   * noticia ni se vuelve a notificar a los lectores.
   */
  const publish = useCallback(
    async (draft: { title: string; summary: string; body: string }) => {
      const now = new Date().toISOString();
      const item: NewsItem = {
        id: crypto.randomUUID(),
        title: draft.title.trim(),
        summary: draft.summary.trim() || draft.body.trim().slice(0, 140),
        body: draft.body.trim(),
        publishedAt: now,
        updatedAt: now,
      };

      await writeLocalNews(item);
      await enqueue({
        newsId: item.id,
        method: 'POST',
        url: endpoints.createNews,
        body: {
          id: item.id,
          title: item.title,
          summary: item.summary,
          body: item.body,
          publishedAt: item.publishedAt,
        },
      });
      await refresh();
      await requestBackgroundSync();
      await sync();
    },
    [refresh, sync],
  );

  const edit = useCallback(
    async (item: NewsItem, patch: { title: string; summary: string; body: string }) => {
      const updated: NewsItem = { ...item, ...patch, updatedAt: new Date().toISOString() };

      await writeLocalNews(updated);
      await enqueue({
        newsId: item.id,
        method: 'PATCH',
        url: endpoints.news(item.id),
        body: { title: patch.title, summary: patch.summary, body: patch.body },
      });
      await refresh();
      await requestBackgroundSync();
      await sync();
    },
    [refresh, sync],
  );

  const remove = useCallback(
    async (id: string) => {
      await deleteLocalNews(id);
      await enqueue({ newsId: id, method: 'DELETE', url: endpoints.news(id) });
      await refresh();
      await requestBackgroundSync();
      await sync();
    },
    [refresh, sync],
  );

  return { news, pending, queued, loading, publish, edit, remove, sync };
}
