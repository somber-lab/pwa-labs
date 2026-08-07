import { useCallback, useState } from 'react';
import { PushPanel } from './components/PushPanel';
import { StatusBar } from './components/StatusBar';
import { TaskForm } from './components/TaskForm';
import { REMIND_SECONDS, TaskList } from './components/TaskList';
import { useInstallPrompt } from './hooks/useInstallPrompt';
import { useOnline } from './hooks/useOnline';
import { useTasks } from './hooks/useTasks';
import { useUpdatePrompt } from './hooks/useUpdatePrompt';
import type { Task } from './types';

export default function App() {
  const online = useOnline();
  const { tasks, pending, queued, loading, addTask, toggleTask, removeTask, remind } = useTasks();
  const { canInstall, installed, install } = useInstallPrompt();
  const { needRefresh, offlineReady, dismissOfflineReady, update } = useUpdatePrompt();
  const [pushEnabled, setPushEnabled] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const handlePushChange = useCallback((value: boolean) => setPushEnabled(value), []);

  const handleRemind = async (task: Task) => {
    try {
      await remind(task.id, REMIND_SECONDS);
      setToast(`Recordatorio programado. Puedes cerrar la pestaña: llegará en ${REMIND_SECONDS}s.`);
    } catch {
      setToast('No se ha podido programar el recordatorio.');
    }
    setTimeout(() => setToast(null), 6000);
  };

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>Tareas PWA</h1>
          <p className="subtitle">Instalable · funciona sin conexión · notificaciones push</p>
        </div>
        <StatusBar online={online} queued={queued} />
      </header>

      {needRefresh && (
        <div className="banner banner--update">
          <span>Hay una versión nueva de la app.</span>
          <button type="button" onClick={update}>
            Actualizar
          </button>
        </div>
      )}

      {offlineReady && !needRefresh && (
        <div className="banner">
          <span>App guardada en caché: ya funciona sin conexión.</span>
          <button type="button" onClick={dismissOfflineReady}>
            Vale
          </button>
        </div>
      )}

      {canInstall && !installed && (
        <div className="banner banner--install">
          <span>Puedes instalar esta app en tu dispositivo.</span>
          <button type="button" onClick={() => void install()}>
            Instalar
          </button>
        </div>
      )}

      <main>
        <TaskForm onAdd={addTask} />

        {loading ? (
          <p className="empty">Cargando…</p>
        ) : (
          <TaskList
            tasks={tasks}
            pending={pending}
            online={online}
            pushEnabled={pushEnabled}
            onToggle={(task) => void toggleTask(task)}
            onRemove={(id) => void removeTask(id)}
            onRemind={(task) => void handleRemind(task)}
          />
        )}

        <PushPanel online={online} enabled={pushEnabled} onChange={handlePushChange} />

        <section className="panel panel--help">
          <h2>Qué probar</h2>
          <ol>
            <li>Instala la app desde el icono de la barra de direcciones.</li>
            <li>
              Activa el modo <em>Offline</em> en DevTools → Application y recarga: la app sigue abriendo.
            </li>
            <li>Crea tareas sin conexión: quedan marcadas como «pendiente» y se envían al reconectar.</li>
            <li>Activa las notificaciones y pulsa «Recordar en {REMIND_SECONDS}s» con la pestaña cerrada.</li>
          </ol>
        </section>
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
