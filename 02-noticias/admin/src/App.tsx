import { useState } from 'react';
import { NewsAdminList } from './components/NewsAdminList';
import { NewsForm } from './components/NewsForm';
import { StatusBar } from './components/StatusBar';
import { useAdminNews } from './hooks/useAdminNews';
import { useInstallPrompt } from './hooks/useInstallPrompt';
import { useOnline } from './hooks/useOnline';
import { useUpdatePrompt } from './hooks/useUpdatePrompt';
import type { NewsItem } from './types';

export default function App() {
  const online = useOnline();
  const { news, pending, queued, loading, publish, edit, remove } = useAdminNews();
  const { canInstall, installed, install } = useInstallPrompt();
  const { needRefresh, offlineReady, dismissOfflineReady, update } = useUpdatePrompt();
  const [editing, setEditing] = useState<NewsItem | null>(null);

  const handleSubmit = async (draft: { title: string; summary: string; body: string }) => {
    if (editing) {
      await edit(editing, draft);
      setEditing(null);
    } else {
      await publish(draft);
    }
  };

  return (
    <div className="app app--admin">
      <header className="header">
        <div>
          <h1>Administración</h1>
          <p className="subtitle">Publica noticias · los lectores reciben un aviso al instante</p>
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
          <span>App guardada en caché: ya puedes redactar sin conexión.</span>
          <button type="button" onClick={dismissOfflineReady}>
            Vale
          </button>
        </div>
      )}

      {canInstall && !installed && (
        <div className="banner banner--install">
          <span>Puedes instalar la administración en tu dispositivo.</span>
          <button type="button" onClick={() => void install()}>
            Instalar
          </button>
        </div>
      )}

      <main>
        <NewsForm editing={editing} onSubmit={handleSubmit} onCancel={() => setEditing(null)} />

        {loading ? (
          <p className="empty">Cargando…</p>
        ) : (
          <NewsAdminList
            news={news}
            pending={pending}
            editingId={editing?.id ?? null}
            onEdit={setEditing}
            onRemove={(id) => void remove(id)}
          />
        )}

        <section className="panel panel--help">
          <h2>Qué demuestra esta app</h2>
          <ol>
            <li>Al publicar, el servidor guarda la noticia en SQLite y avisa a los lectores.</li>
            <li>El aviso solo sale cuando la fila se inserta de verdad, así que reintentar no duplica.</li>
            <li>
              Sin conexión la noticia queda «sin publicar» en la cola, y el navegador la envía al
              recuperar la red aunque hayas cerrado la app.
            </li>
          </ol>
        </section>
      </main>
    </div>
  );
}
