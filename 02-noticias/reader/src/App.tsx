import { useCallback, useState } from 'react';
import { NewsList } from './components/NewsList';
import { PushPanel } from './components/PushPanel';
import { StatusBar } from './components/StatusBar';
import { useInstallPrompt } from './hooks/useInstallPrompt';
import { useNews } from './hooks/useNews';
import { useOnline } from './hooks/useOnline';
import { useUpdatePrompt } from './hooks/useUpdatePrompt';

export default function App() {
  const online = useOnline();
  const { news, unseen, loading, lastSync, refresh, markRead } = useNews();
  const { canInstall, installed, install } = useInstallPrompt();
  const { needRefresh, offlineReady, dismissOfflineReady, update } = useUpdatePrompt();
  const [pushEnabled, setPushEnabled] = useState(false);

  const handlePushChange = useCallback((value: boolean) => setPushEnabled(value), []);

  return (
    <div className="app app--reader">
      <header className="header">
        <div>
          <h1>Noticias</h1>
          <p className="subtitle">
            {lastSync
              ? `Actualizado a las ${lastSync.toLocaleTimeString('es-ES')}`
              : 'Mostrando la copia guardada'}
          </p>
        </div>
        <StatusBar online={online} queued={0} />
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
          <span>App guardada en caché: ya se puede leer sin conexión.</span>
          <button type="button" onClick={dismissOfflineReady}>
            Vale
          </button>
        </div>
      )}

      {canInstall && !installed && (
        <div className="banner banner--install">
          <span>Puedes instalar el lector en tu dispositivo.</span>
          <button type="button" onClick={() => void install()}>
            Instalar
          </button>
        </div>
      )}

      {unseen.size > 0 && (
        <div className="banner banner--new">
          <span>
            {unseen.size === 1 ? 'Hay 1 noticia nueva' : `Hay ${unseen.size} noticias nuevas`}.
          </span>
          <button type="button" onClick={() => void markRead([...unseen])}>
            Marcar como leídas
          </button>
        </div>
      )}

      <main>
        {loading ? (
          <p className="empty">Cargando…</p>
        ) : (
          <NewsList news={news} unseen={unseen} onRead={(ids) => void markRead(ids)} />
        )}

        <PushPanel online={online} enabled={pushEnabled} onChange={handlePushChange} />

        <section className="panel panel--help">
          <h2>Cómo funciona</h2>
          <ol>
            <li>Publicas una noticia en la app de administración.</li>
            <li>
              El servidor la guarda en SQLite y manda un push a todos los lectores suscritos.
            </li>
            <li>
              El navegador despierta al service worker, que muestra la notificación y avisa a esta
              pestaña para que recargue la lista.
            </li>
            <li>Sin conexión sigues leyendo lo último que se descargó.</li>
          </ol>
          <button type="button" className="ghost" onClick={() => void refresh()}>
            Actualizar ahora
          </button>
        </section>
      </main>
    </div>
  );
}
