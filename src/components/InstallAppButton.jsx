import { useState } from 'react';
import Modal from './Modal';
import Icon from './Icon';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { promptPwaInstall } from '../services/pwaInstall';

function isIOSDevice() {
  const ua = navigator.userAgent || '';
  return (
    /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

/** Detecta si el usuario está en un dispositivo móvil (Android o iOS). */
function isMobilePlatform() {
  if (isIOSDevice()) return true;
  return /android|mobi/i.test(navigator.userAgent || '');
}

function getInstallSteps() {
  const ua = navigator.userAgent || '';

  if (isIOSDevice()) {
    const otherIOSBrowser = /crios|fxios|edgios|opios/i.test(ua);
    return [
      ...(otherIOSBrowser
        ? ['Si no ves la opción, abre este enlace en Safari y repite los pasos.']
        : []),
      'Toca el botón Compartir (cuadrado con flecha hacia arriba).',
      'Desliza y elige “Añadir a pantalla de inicio”.',
      'Confirma con “Añadir”. FlipUSD se abrirá como app a pantalla completa.',
    ];
  }

  if (/android/i.test(ua)) {
    return [
      'Abre el menú del navegador (⋮).',
      'Toca “Instalar aplicación” o “Añadir a pantalla de inicio”.',
      'Confirma la instalación.',
    ];
  }

  return [
    'Abre el menú del navegador (⋮) o el icono de instalar de la barra de direcciones.',
    'Elige “Instalar FlipUSD” o “Instalar aplicación”.',
    'Confirma la instalación.',
  ];
}

/**
 * Botón para instalar FlipUSD como app.
 * - En escritorio solo aparece cuando el navegador ofrece la instalación nativa
 *   (`beforeinstallprompt`); así no se muestra un botón que no pueda instalar.
 * - En móvil usa el prompt nativo si existe y, si no (p. ej. iOS Safari),
 *   muestra una guía con los pasos para añadir a la pantalla de inicio.
 */
export default function InstallAppButton({ compact = false }) {
  const { installed, canPrompt } = usePwaInstall();
  const [isMobile] = useState(isMobilePlatform);
  const [guideOpen, setGuideOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  if (installed) return null;
  // En escritorio sin prompt nativo disponible no mostramos el botón.
  if (!canPrompt && !isMobile) return null;

  const handleClick = async () => {
    if (busy) return;
    if (!canPrompt) {
      setGuideOpen(true);
      return;
    }
    setBusy(true);
    try {
      const outcome = await promptPwaInstall();
      if (outcome === 'unavailable' && isMobile) setGuideOpen(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {compact ? (
        <button
          type="button"
          className="btn btn--icon btn--soft install-trigger"
          onClick={handleClick}
          disabled={busy}
          aria-label="Instalar aplicación"
          title="Instalar aplicación"
        >
          <Icon name="download" size={18} />
        </button>
      ) : (
        <button
          type="button"
          className="btn btn--primary btn--block install-trigger"
          onClick={handleClick}
          disabled={busy}
        >
          <Icon name="download" size={18} />
          <span>Instalar app</span>
        </button>
      )}

      {guideOpen ? (
        <Modal
          title="Instalar FlipUSD"
          onClose={() => setGuideOpen(false)}
          footer={
            <button type="button" className="btn btn--primary btn--block" onClick={() => setGuideOpen(false)}>
              Entendido
            </button>
          }
        >
          <p className="install-guide__intro">
            {isIOSDevice()
              ? 'En iPhone y iPad se instala desde Safari sin pasar por la App Store: se abre a pantalla completa y sigue disponible sin conexión.'
              : 'FlipUSD funciona como app: se abre a pantalla completa y sigue disponible sin conexión.'}
          </p>
          <ol className="install-guide">
            {getInstallSteps().map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </Modal>
      ) : null}
    </>
  );
}
