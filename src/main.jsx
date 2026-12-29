import { Component, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/variables.css';
import './styles/base.css';
import './styles/components.css';
import './styles/layout.css';
import './styles/pages.css';
import App from './App.jsx';
import { initAnalytics } from './services/analytics';
import { initPwaInstall } from './services/pwaInstall';
import { initPwaUpdates } from './services/pwaUpdate';

function clearLocalAppData() {
  try {
    const keys = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('flipusd:')) keys.push(key);
    }
    keys.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    /* sin acceso a localStorage */
  }
  try {
    window.sessionStorage.removeItem('flipusd:bootRetry');
  } catch {
    /* noop */
  }
}

async function resetAndReload() {
  const ok = window.confirm(
    'Se borrarán las listas, el historial y las preferencias guardadas en este dispositivo. ¿Continuar?',
  );
  if (!ok) return;
  clearLocalAppData();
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
  window.location.reload();
}

class AppErrorBoundary extends Component {
  state = { failed: false, message: '' };

  static getDerivedStateFromError(error) {
    return {
      failed: true,
      message: error?.message ? String(error.message) : '',
    };
  }

  componentDidCatch(error, info) {
    console.error('Error al renderizar FlipUSD:', error, info);
  }

  render() {
    if (this.state.failed) {
      const detail = this.state.message ? this.state.message.slice(0, 240) : '';
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            fontFamily: 'system-ui, sans-serif',
            background: '#f8f7fc',
            color: '#1f1d2b',
            textAlign: 'center',
          }}
        >
          <div>
            <p style={{ fontSize: '16px', fontWeight: 600, margin: '0 0 8px' }}>
              Algo salió mal al cargar FlipUSD
            </p>
            <p style={{ fontSize: '13px', lineHeight: 1.5, margin: '0 0 16px', color: '#625d73' }}>
              Recarga la página. Si el problema continúa, borra los datos guardados de la app.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{
                  border: 0,
                  borderRadius: '999px',
                  padding: '10px 20px',
                  background: '#6d3bd7',
                  color: '#fff',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Recargar
              </button>
              <button
                type="button"
                onClick={resetAndReload}
                style={{
                  border: '1px solid #d6d0e4',
                  borderRadius: '999px',
                  padding: '9px 18px',
                  background: 'transparent',
                  color: '#4b3a6e',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Borrar datos locales y recargar
              </button>
            </div>
            {detail ? (
              <p style={{ fontSize: '11px', lineHeight: 1.4, margin: '14px 0 0', color: '#8a8498' }}>
                Detalle: {detail}
              </p>
            ) : null}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

initAnalytics();
initPwaInstall();
initPwaUpdates();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
