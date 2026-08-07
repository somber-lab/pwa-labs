import { dropOutboxEntry, readOutbox } from './db';

/**
 * Reproduce la cola de escrituras pendientes contra el servidor.
 *
 * Este módulo lo importan LOS DOS lados —la página React y el service worker—
 * para que la lógica exista una sola vez. Por eso aquí no se toca el DOM ni React:
 * solo `fetch` e IndexedDB, que están disponibles en ambos contextos.
 */
export async function flushOutbox(): Promise<{ sent: number; dropped: number; remaining: number }> {
  const entries = await readOutbox();
  let sent = 0;
  let dropped = 0;

  // En orden de llegada: si una falla por red, paramos para no adelantar operaciones.
  for (const entry of entries) {
    if (entry.seq === undefined) continue;

    let response: Response;
    try {
      response = await fetch(entry.url, {
        method: entry.method,
        headers: entry.body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: entry.body === undefined ? undefined : JSON.stringify(entry.body),
      });
    } catch {
      // Sin red: la entrada se queda en la cola y se reintentará más tarde.
      break;
    }

    if (response.ok) {
      await dropOutboxEntry(entry.seq);
      sent += 1;
      continue;
    }

    if (response.status >= 400 && response.status < 500) {
      // Error permanente (p. ej. actualizar una tarea que ya no existe).
      // Se descarta para que no bloquee el resto de la cola indefinidamente.
      await dropOutboxEntry(entry.seq);
      dropped += 1;
      continue;
    }

    break; // 5xx: problema del servidor, reintentar más tarde.
  }

  const remaining = (await readOutbox()).length;
  return { sent, dropped, remaining };
}
