import type { PushSubscriptionRecord, Task } from './types.js';

/**
 * Almacenamiento EN MEMORIA. Todo se pierde al reiniciar el proceso.
 * Es intencional: este proyecto es un ejemplo didáctico de PWA, no un producto.
 */
const tasks = new Map<string, Task>();
const subscriptions = new Map<string, PushSubscriptionRecord>();

// Recordatorios programados, para poder cancelarlos si se borra la tarea.
const reminders = new Map<string, NodeJS.Timeout>();

export const taskStore = {
  list(): Task[] {
    return [...tasks.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },

  get(id: string): Task | undefined {
    return tasks.get(id);
  },

  /**
   * Alta idempotente: si el id ya existe se devuelve la tarea actual sin tocarla.
   * Esto es lo que permite que la cola offline del cliente reintente sin duplicar.
   */
  create(id: string, title: string): { task: Task; created: boolean } {
    const existing = tasks.get(id);
    if (existing) return { task: existing, created: false };

    const now = new Date().toISOString();
    const task: Task = { id, title, done: false, createdAt: now, updatedAt: now };
    tasks.set(id, task);
    return { task, created: true };
  },

  update(id: string, patch: { title?: string; done?: boolean }): Task | undefined {
    const task = tasks.get(id);
    if (!task) return undefined;

    const updated: Task = {
      ...task,
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.done !== undefined ? { done: patch.done } : {}),
      updatedAt: new Date().toISOString(),
    };
    tasks.set(id, updated);
    return updated;
  },

  remove(id: string): void {
    tasks.delete(id);
    const timer = reminders.get(id);
    if (timer) {
      clearTimeout(timer);
      reminders.delete(id);
    }
  },

  scheduleReminder(id: string, delayMs: number, fire: () => void): void {
    const previous = reminders.get(id);
    if (previous) clearTimeout(previous);

    const timer = setTimeout(() => {
      reminders.delete(id);
      fire();
    }, delayMs);
    // No mantener vivo el proceso solo por un recordatorio pendiente.
    timer.unref?.();
    reminders.set(id, timer);
  },
};

export const subscriptionStore = {
  list(): PushSubscriptionRecord[] {
    return [...subscriptions.values()];
  },

  save(sub: PushSubscriptionRecord): void {
    // El endpoint identifica de forma única a la suscripción del navegador.
    subscriptions.set(sub.endpoint, sub);
  },

  remove(endpoint: string): void {
    subscriptions.delete(endpoint);
  },

  count(): number {
    return subscriptions.size;
  },
};
