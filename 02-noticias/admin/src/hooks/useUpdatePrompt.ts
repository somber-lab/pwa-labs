import { useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

/**
 * Registra el service worker y expone el aviso de "hay una versión nueva".
 *
 * Con `registerType: 'prompt'` el service worker nuevo se queda esperando en vez
 * de activarse solo: así el usuario no pierde lo que esté haciendo. Al aceptar,
 * `update()` le manda SKIP_WAITING y recarga la página.
 */
export function useUpdatePrompt() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const updateSW = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    if (updateSW.current) return; // StrictMode monta dos veces en desarrollo

    updateSW.current = registerSW({
      onNeedRefresh: () => setNeedRefresh(true),
      onOfflineReady: () => setOfflineReady(true),
      onRegisterError: (error) => console.error('[pwa] Error al registrar el SW:', error),
    });
  }, []);

  return {
    needRefresh,
    offlineReady,
    dismissOfflineReady: () => setOfflineReady(false),
    update: () => void updateSW.current?.(true),
  };
}
