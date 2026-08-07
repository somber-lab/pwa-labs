import type { Task } from '../types';

interface Props {
  tasks: Task[];
  pending: Set<string>;
  online: boolean;
  pushEnabled: boolean;
  onToggle: (task: Task) => void;
  onRemove: (id: string) => void;
  onRemind: (task: Task) => void;
}

const REMIND_SECONDS = 10;

export function TaskList({ tasks, pending, online, pushEnabled, onToggle, onRemove, onRemind }: Props) {
  if (tasks.length === 0) {
    return <p className="empty">No hay tareas todavía. Añade la primera arriba.</p>;
  }

  const remindTitle = !online
    ? 'El recordatorio lo programa el servidor: necesita conexión'
    : !pushEnabled
      ? 'Activa antes las notificaciones'
      : `Recibirás una notificación dentro de ${REMIND_SECONDS} segundos`;

  return (
    <ul className="tasks">
      {tasks.map((task) => (
        <li key={task.id} className={`task ${task.done ? 'task--done' : ''}`}>
          <label className="task__main">
            <input type="checkbox" checked={task.done} onChange={() => onToggle(task)} />
            <span className="task__title">{task.title}</span>
          </label>

          {pending.has(task.id) && (
            <span className="task__badge" title="Aún no sincronizada con el servidor">
              pendiente
            </span>
          )}

          <button
            type="button"
            className="task__action"
            onClick={() => onRemind(task)}
            disabled={!online || !pushEnabled}
            title={remindTitle}
          >
            Recordar en {REMIND_SECONDS}s
          </button>
          <button
            type="button"
            className="task__action task__action--danger"
            onClick={() => onRemove(task.id)}
            aria-label={`Borrar ${task.title}`}
          >
            Borrar
          </button>
        </li>
      ))}
    </ul>
  );
}

export { REMIND_SECONDS };
