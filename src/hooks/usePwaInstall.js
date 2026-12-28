import { useSyncExternalStore } from 'react';
import { getPwaInstallSnapshot, subscribePwaInstall } from '../services/pwaInstall';

/** Devuelve { installed, canPrompt } y reacciona a los eventos de instalación PWA. */
export function usePwaInstall() {
  return useSyncExternalStore(subscribePwaInstall, getPwaInstallSnapshot, getPwaInstallSnapshot);
}
