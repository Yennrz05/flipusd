import { useState } from 'react';
import Modal from './Modal';
import Icon from './Icon';
import { usePwaInstall } from '../hooks/usePwaInstall';
import { promptPwaInstall } from '../services/pwaInstall';

function getInstallSteps() {
  const ua = navigator.userAgent || '';
  const isIOS =
    /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  if (isIOS) {
    return [
      'Abre esta página en Safari.',
      'Toca el botón Compartir en la barra inferior.',
      'Elige “Añadir a pantalla de inicio” y confirma con “Añadir”.',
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
 * Usa el prompt nativo cuando el navegador lo ofrece y, si no,
 * muestra una guía con los pasos según la plataforma.
 */
export default function InstallAppButton({ compact = false }) {
  const { installed, canPrompt } = usePwaInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  if (installed) return null;

  const handleClick = async () => {
    if (busy) return;
    if (!canPrompt) {
      setGuideOpen(true);
      return;
    }
    setBusy(true);
    try {
      const outcome = await promptPwaInstall();
      if (outcome === 'unavailable') setGuideOpen(true);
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
            FlipUSD funciona como app: se abre a pantalla completa y sigue disponible sin conexión.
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
