import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Chromium dispara `beforeinstallprompt` cuando la app cumple los criterios de
 * instalación (manifest válido + service worker + origen seguro). Guardamos el
 * evento para poder mostrar el diálogo cuando el usuario pulse nuestro botón.
 *
 * Safari e iOS no implementan este evento: allí se instala desde "Compartir →
 * Añadir a la pantalla de inicio" y el botón simplemente no aparece.
 */
export function useInstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(
    () => window.matchMedia('(display-mode: standalone)').matches,
  );

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault(); // sin esto Chrome muestra su propio aviso
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    if (outcome === 'accepted') setInstalled(true);
    setDeferred(null); // el evento solo se puede usar una vez
  };

  return { canInstall: deferred !== null, installed, install };
}
