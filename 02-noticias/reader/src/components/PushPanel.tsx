import { useEffect, useState } from 'react';
import { api } from '../api';
import { disablePush, enablePush, pushSupported, syncSubscription } from '../push';

interface Props {
  online: boolean;
  enabled: boolean;
  onChange: (enabled: boolean) => void;
}

export function PushPanel({ online, enabled, onChange }: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const supported = pushSupported();

  // Al arrancar reenviamos la suscripción al servidor, que la olvida en cada
  // reinicio por guardarla en memoria. La fuente de verdad es el navegador.
  useEffect(() => {
    void syncSubscription().then(onChange);
  }, [onChange]);

  if (!supported) {
    return (
      <section className="panel">
        <h2>Notificaciones</h2>
        <p className="panel__note">Este navegador no soporta Web Push.</p>
      </section>
    );
  }

  const run = async (action: () => Promise<void>, ok: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage(ok);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Algo ha fallado.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <h2>Avisos de noticias nuevas</h2>
      <p className="panel__note">
        Cuando se publique una noticia recibirás una notificación del sistema, aunque tengas la app
        cerrada. Y si la tienes abierta, la lista se actualiza sola.
      </p>

      <div className="panel__actions">
        {enabled ? (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await disablePush();
                onChange(false);
              }, 'Notificaciones desactivadas.')
            }
          >
            Desactivar
          </button>
        ) : (
          <button
            type="button"
            disabled={busy || !online}
            title={online ? undefined : 'Hace falta conexión para registrar la suscripción'}
            onClick={() =>
              run(async () => {
                await enablePush();
                onChange(true);
              }, 'Listo: el servidor ya puede notificarte.')
            }
          >
            Activar notificaciones
          </button>
        )}

        <button
          type="button"
          disabled={busy || !enabled || !online}
          onClick={() => run(async () => void (await api.testPush()), 'Notificación de prueba enviada.')}
        >
          Enviar prueba
        </button>
      </div>

      {message && <p className="panel__message">{message}</p>}
    </section>
  );
}
