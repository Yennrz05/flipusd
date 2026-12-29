import { registerSW } from 'virtual:pwa-register';

/**
 * Registro y actualización de la PWA.
 * Con `autoUpdate`, al detectar una nueva versión el SW se activa de inmediato y
 * la página se recarga una sola vez para servir los archivos nuevos. No se toca
 * localStorage, así que las listas, historial y preferencias se conservan.
 */
export function initPwaUpdates() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;

  return registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;

      const checkForUpdate = () => {
        if (document.visibilityState === 'hidden') return;
        registration.update().catch(() => {
          /* sin conexión o sin permisos: se reintenta después */
        });
      };

      // Al volver a la app, recuperar conexión o cada 30 min mientras está abierta.
      document.addEventListener('visibilitychange', checkForUpdate);
      window.addEventListener('focus', checkForUpdate);
      window.addEventListener('online', checkForUpdate);
      window.setTimeout(checkForUpdate, 2500);
      window.setInterval(checkForUpdate, 30 * 60 * 1000);
    },
  });
}
