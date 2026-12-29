import { registerSW } from 'virtual:pwa-register';

const ENTRY_ASSET_RE = /assets\/index-[A-Za-z0-9_-]+\.js/;
const CHECK_INTERVAL_MS = 5 * 60 * 1000;
const CHECK_DEBOUNCE_MS = 6000;
const SW_RELOAD_GRACE_MS = 1500;

function currentEntryAsset() {
  if (typeof document === 'undefined') return '';
  for (const script of document.querySelectorAll('script[src]')) {
    const match = String(script.getAttribute('src') || '').match(ENTRY_ASSET_RE);
    if (match) return match[0];
  }
  return '';
}

/** Quita el parámetro temporal que se usa para forzar una carga fresca. */
function cleanUpdateParam() {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('_u')) return;
    url.searchParams.delete('_u');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    /* noop */
  }
}

/** Descarga el index.html real del servidor (sin caché HTTP ni del SW). */
async function fetchDeployedEntryAsset() {
  const url = new URL('index.html', document.baseURI);
  url.searchParams.set('_check', String(Date.now()));
  const res = await fetch(url.toString(), {
    cache: 'no-store',
    headers: { 'Cache-Control': 'no-cache' },
  });
  if (!res.ok) return '';
  const html = await res.text();
  const match = html.match(ENTRY_ASSET_RE);
  return match ? match[0] : '';
}

/**
 * Último recurso si el SW no se actualizó solo: quita el SW y las cachés
 * (nunca localStorage) y recarga con la URL limpia para pedir todo de nuevo.
 */
async function forceFreshReload() {
  const tasks = [];
  try {
    if (navigator.serviceWorker?.getRegistrations) {
      tasks.push(
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
          .catch(() => {}),
      );
    }
  } catch {
    /* noop */
  }
  try {
    if (window.caches?.keys) {
      tasks.push(
        window.caches
          .keys()
          .then((keys) => Promise.all(keys.map((key) => window.caches.delete(key))))
          .catch(() => {}),
      );
    }
  } catch {
    /* noop */
  }
  await Promise.allSettled(tasks);
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('_u', String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

/**
 * Registro y actualización automática de la PWA.
 * Además del autoUpdate del service worker, compara el index.html publicado
 * (con cache-busting) contra el bundle cargado. Si hay una versión nueva,
 * deja que el SW se active y recargue; si no ocurre, fuerza una recarga
 * limpia sin tocar localStorage (listas, historial y preferencias intactos).
 */
export function initPwaUpdates() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;

  cleanUpdateParam();

  let registrationRef = null;
  let lastCheck = 0;
  let checking = false;
  let reloadScheduled = false;
  let reloading = false;

  const scheduleFreshReload = () => {
    if (reloadScheduled || reloading) return;
    reloadScheduled = true;
    window.setTimeout(() => {
      if (reloading) return;
      reloading = true;
      forceFreshReload();
    }, SW_RELOAD_GRACE_MS);
  };

  const checkForUpdate = async () => {
    const registration = registrationRef;
    if (!registration || checking || reloadScheduled || reloading) return;
    if (document.visibilityState === 'hidden' || navigator.onLine === false) return;
    const now = Date.now();
    if (now - lastCheck < CHECK_DEBOUNCE_MS) return;
    lastCheck = now;
    checking = true;
    try {
      await registration.update().catch(() => {});
      const remoteAsset = await fetchDeployedEntryAsset().catch(() => '');
      const currentAsset = currentEntryAsset();
      if (remoteAsset && currentAsset && remoteAsset !== currentAsset) {
        scheduleFreshReload();
      }
    } finally {
      checking = false;
    }
  };

  return registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      registrationRef = registration;

      const trigger = () => {
        checkForUpdate();
      };

      // Al abrir, volver a la app, recuperar conexión o cada 5 min.
      document.addEventListener('visibilitychange', trigger);
      window.addEventListener('focus', trigger);
      window.addEventListener('online', trigger);
      window.addEventListener('pageshow', (event) => {
        if (event.persisted) trigger();
      });
      window.setTimeout(trigger, 1200);
      window.setInterval(trigger, CHECK_INTERVAL_MS);
    },
  });
}
