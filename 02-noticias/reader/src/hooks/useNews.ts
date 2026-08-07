import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { cacheNews, markSeen, readCachedNews, readSeenIds } from '../db';
import type { NewsItem } from '../types';

/** Red de seguridad para cuando no hay permiso de notificaciones. */
const POLL_MS = 30_000;

export function useNews() {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [unseen, setUnseen] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [lastSync, setLastSync] = useState<Date | null>(null);

  /**
   * Pinta lo que haya en IndexedDB.
   *
   * `markAllSeen` es para el primer arranque: en una instalación recién hecha
   * ninguna noticia debería salir marcada como nueva, porque el usuario no ha
   * tenido ocasión de perdérsela. Va como parámetro y no como estado porque la
   * decisión se toma antes de descargar nada, y descargar es lo que rellena la
   * lista contra la que se compara.
   */
  const applyLocal = useCallback(async (markAllSeen: boolean) => {
    const [items, seen] = await Promise.all([readCachedNews(), readSeenIds()]);
    setNews(items);

    if (markAllSeen) {
      await markSeen(items.map((item) => item.id));
      setUnseen(new Set());
      return;
    }
    setUnseen(new Set(items.filter((item) => !seen.has(item.id)).map((item) => item.id)));
  }, []);

  /** Trae del servidor y actualiza la caché. Si no hay red, se queda lo local. */
  const refresh = useCallback(
    async (markAllSeen = false) => {
      try {
        const items = await api.news();
        await cacheNews(items);
        setLastSync(new Date());
      } catch {
        // Sin conexión: seguimos mostrando la copia guardada.
      }
      await applyLocal(markAllSeen);
    },
    [applyLocal],
  );

  useEffect(() => {
    void (async () => {
      // Sin nada marcado como visto, esta es la primera vez que se abre la app.
      const firstRun = (await readSeenIds()).size === 0;

      await applyLocal(firstRun);
      setLoading(false);
      await refresh(firstRun);
    })();
  }, [applyLocal, refresh]);

  useEffect(() => {
    // Ojo: estos manejadores NO pueden ser `refresh` directamente. Recibirían el
    // Event como primer argumento, que es truthy, y marcarían todo como visto.
    const reload = () => void refresh();

    // 1) Aviso del service worker: acaba de llegar un push de noticia nueva.
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { type?: string } | undefined)?.type === 'news-published') reload();
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);

    // 2) Al volver a la pestaña o al recuperar la conexión.
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', reload);

    // 3) Red de seguridad: sin permiso de notificaciones no hay push que dispare
    //    el refresco, así que preguntamos de vez en cuando.
    const timer = setInterval(() => {
      const pushActive = 'Notification' in window && Notification.permission === 'granted';
      if (!pushActive && document.visibilityState === 'visible') reload();
    }, POLL_MS);

    return () => {
      navigator.serviceWorker?.removeEventListener('message', onMessage);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', reload);
      clearInterval(timer);
    };
  }, [refresh]);

  const markRead = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    await markSeen(ids);
    setUnseen((previous) => {
      const next = new Set(previous);
      for (const id of ids) next.delete(id);
      return next;
    });
  }, []);

  return { news, unseen, loading, lastSync, refresh, markRead };
}
