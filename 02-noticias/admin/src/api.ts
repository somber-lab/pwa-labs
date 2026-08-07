import type { NewsItem } from './types';

const API = '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers,
  });

  if (!response.ok) throw new Error(`${init?.method ?? 'GET'} ${path} → ${response.status}`);
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

export const api = {
  news: () => request<NewsItem[]>('/news'),
};

/** Rutas que usa la cola offline. Se guardan como URL + método en IndexedDB. */
export const endpoints = {
  createNews: `${API}/news`,
  news: (id: string) => `${API}/news/${id}`,
};
