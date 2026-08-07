import { Router } from 'express';
import { broadcast } from '../push.js';
import { taskStore } from '../store.js';

export const tasksRouter = Router();

const MAX_TITLE = 200;
const MAX_DELAY_SECONDS = 3600;

tasksRouter.get('/', (_req, res) => {
  res.json(taskStore.list());
});

/**
 * Alta idempotente. El cliente manda su propio id para que reintentar
 * desde la cola offline no cree duplicados.
 */
tasksRouter.post('/', (req, res) => {
  const { id, title } = req.body ?? {};

  if (typeof id !== 'string' || id.length === 0 || id.length > 100) {
    res.status(400).json({ error: 'Se requiere un `id` de texto (generado por el cliente).' });
    return;
  }
  if (typeof title !== 'string' || title.trim().length === 0) {
    res.status(400).json({ error: 'Se requiere un `title` no vacío.' });
    return;
  }

  const { task, created } = taskStore.create(id, title.trim().slice(0, MAX_TITLE));
  res.status(created ? 201 : 200).json(task);
});

tasksRouter.patch('/:id', (req, res) => {
  const { title, done } = req.body ?? {};

  if (title !== undefined && (typeof title !== 'string' || title.trim().length === 0)) {
    res.status(400).json({ error: '`title` debe ser texto no vacío.' });
    return;
  }
  if (done !== undefined && typeof done !== 'boolean') {
    res.status(400).json({ error: '`done` debe ser booleano.' });
    return;
  }

  const updated = taskStore.update(req.params.id, {
    ...(title !== undefined ? { title: (title as string).trim().slice(0, MAX_TITLE) } : {}),
    ...(done !== undefined ? { done: done as boolean } : {}),
  });

  if (!updated) {
    res.status(404).json({ error: 'La tarea no existe.' });
    return;
  }
  res.json(updated);
});

/** Borrar algo inexistente devuelve 204: la cola offline puede reintentar sin romperse. */
tasksRouter.delete('/:id', (req, res) => {
  taskStore.remove(req.params.id);
  res.status(204).end();
});

/**
 * Programa un recordatorio. Cuando vence, el servidor envía un push a todas
 * las suscripciones: así se ve que la notificación nace en el servidor y llega
 * aunque la pestaña esté cerrada.
 */
tasksRouter.post('/:id/remind', (req, res) => {
  const task = taskStore.get(req.params.id);
  if (!task) {
    res.status(404).json({ error: 'La tarea no existe.' });
    return;
  }

  const raw = (req.body ?? {}).delaySeconds;
  const delaySeconds = typeof raw === 'number' && Number.isFinite(raw) ? raw : 10;
  const delay = Math.min(Math.max(delaySeconds, 0), MAX_DELAY_SECONDS);

  taskStore.scheduleReminder(task.id, delay * 1000, () => {
    const current = taskStore.get(task.id);
    if (!current) return; // se borró mientras esperaba

    void broadcast({
      title: current.done ? 'Tarea ya completada' : 'Recordatorio de tarea',
      body: current.title,
      url: '/',
      tag: `task-${current.id}`,
    });
  });

  res.status(202).json({ scheduled: true, delaySeconds: delay, taskId: task.id });
});
