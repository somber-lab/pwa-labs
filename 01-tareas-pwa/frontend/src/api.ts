import type { Task } from './types';

const API = '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers,
  });

  if (!response.ok) {
    throw new Error(`${init?.method ?? 'GET'} ${path} → ${response.status}`);
  }
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

export const api = {
  tasks: () => request<Task[]>('/tasks'),

  /** Programa un recordatorio en el servidor; llegará como notificación push. */
  remind: (id: string, delaySeconds: number) =>
    request<{ scheduled: boolean }>(`/tasks/${id}/remind`, {
      method: 'POST',
      body: JSON.stringify({ delaySeconds }),
    }),

  publicKey: () => request<{ publicKey: string }>('/push/public-key'),

  subscribe: (subscription: PushSubscriptionJSON) =>
    request<{ subscribed: boolean }>('/push/subscribe', {
      method: 'POST',
      body: JSON.stringify(subscription),
    }),

  unsubscribe: (endpoint: string) =>
    request<{ unsubscribed: boolean }>('/push/unsubscribe', {
      method: 'POST',
      body: JSON.stringify({ endpoint }),
    }),

  testPush: () =>
    request<{ sent: number }>('/push/test', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
};

/** Rutas que usa la cola offline. Se guardan como URL + método en IndexedDB. */
export const endpoints = {
  createTask: `${API}/tasks`,
  task: (id: string) => `${API}/tasks/${id}`,
};
