/**
 * Estado compartido de instalación PWA.
 * Escucha `beforeinstallprompt` una sola vez y expone un snapshot estable
 * para `useSyncExternalStore`.
 */
const listeners = new Set();
let deferredPrompt = null;
let canPrompt = false;
let installedInSession = false;
let initialized = false;
let snapshot = { installed: false, canPrompt: false };

function isStandaloneMode() {
  if (typeof window === 'undefined') return false;
  const matchesDisplayMode =
    typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  return Boolean(matchesDisplayMode || window.navigator.standalone === true);
}

function computeSnapshot() {
  const installed = installedInSession || isStandaloneMode();
  if (snapshot.installed !== installed || snapshot.canPrompt !== canPrompt) {
    snapshot = { installed, canPrompt };
  }
  return snapshot;
}

function emit() {
  listeners.forEach((listener) => listener());
}

export function initPwaInstall() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  installedInSession = isStandaloneMode();

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    canPrompt = true;
    emit();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    canPrompt = false;
    installedInSession = true;
    emit();
  });

  const media = window.matchMedia?.('(display-mode: standalone)');
  if (media?.addEventListener) media.addEventListener('change', emit);
  else if (media?.addListener) media.addListener(emit);
}

export function subscribePwaInstall(listener) {
  initPwaInstall();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPwaInstallSnapshot() {
  initPwaInstall();
  return computeSnapshot();
}

export async function promptPwaInstall() {
  if (!deferredPrompt) return 'unavailable';
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  canPrompt = false;
  emit();

  promptEvent.prompt();
  try {
    const choice = await promptEvent.userChoice;
    return choice?.outcome === 'accepted' ? 'accepted' : 'dismissed';
  } catch {
    return 'dismissed';
  }
}
