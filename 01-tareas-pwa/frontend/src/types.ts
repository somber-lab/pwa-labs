export interface Task {
  id: string;
  title: string;
  done: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Una operación de escritura pendiente de enviar al servidor.
 * Se guarda tal cual como petición HTTP para que reproducirla sea trivial.
 */
export interface OutboxEntry {
  seq?: number;
  taskId: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  url: string;
  body?: unknown;
}
