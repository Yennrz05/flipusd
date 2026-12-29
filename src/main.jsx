import { Component, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/variables.css';
import './styles/base.css';
import './styles/components.css';
import './styles/layout.css';
import './styles/pages.css';
import App from './App.jsx';
import { initPwaInstall } from './services/pwaInstall';

class AppErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error('Error al renderizar FlipUSD:', error, info);
  }

  render() {
    if (this.state.failed) {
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
            <p style={{ fontSize: '16px', fontWeight: 600, margin: '0 0 12px' }}>
              Algo salió mal al cargar FlipUSD
            </p>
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
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

initPwaInstall();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
