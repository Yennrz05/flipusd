import { useCallback, useEffect, useState } from 'react';
import { Sidebar, BottomNav } from './components/layout/Navigation';
import { TopBar, MobileHeader } from './components/layout/RateHeader';
import { EditRatesModal, CustomRateModal } from './components/RatesModals';
import { AppProvider, useApp } from './context/AppContext';
import { ThemeProvider } from './context/ThemeContext';
import { DialogProvider, useDialog } from './context/DialogContext';
import HomePage from './pages/HomePage';
import ListsPage from './pages/ListsPage';
import HistoryPage from './pages/HistoryPage';
import RatesPage from './pages/RatesPage';
import WalletPage from './pages/WalletPage';
import BsWalletPage from './pages/BsWalletPage';
import SettingsPage from './pages/SettingsPage';

const PAGES = ['inicio', 'cartera', 'cartera-bs', 'listas', 'historial', 'tasas', 'configuracion'];
const OPTIONAL_PAGES = ['cartera', 'cartera-bs', 'listas', 'historial'];

function resolvePage(hash, views) {
  if (!PAGES.includes(hash)) return 'inicio';
  if (OPTIONAL_PAGES.includes(hash) && !views?.[hash]) return 'inicio';
  return hash;
}

function Shell() {
  const { ratesNotice, syncRates, isRefreshingRates, ratesSource, views } = useApp();
  const { notify } = useDialog();
  const [page, setPage] = useState(() => {
    const hash = window.location.hash.replace('#', '');
    return resolvePage(hash, views);
  });
  const [editRates, setEditRates] = useState(false);
  const [addCustom, setAddCustom] = useState(false);
  const [noticeHidden, setNoticeHidden] = useState(false);
  const [converterSeed, setConverterSeed] = useState(null);

  const navigate = useCallback(
    (id) => {
      if (OPTIONAL_PAGES.includes(id) && !views?.[id]) return;
      setPage(id);
      window.location.hash = id;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [views],
  );

  const cleanHash = useCallback((target) => {
    const base = `${window.location.pathname}${window.location.search}`;
    window.history.replaceState(null, '', `${base}#${target}`);
  }, []);

  useEffect(() => {
    const onHash = () => {
      const hash = window.location.hash.replace('#', '');
      const next = resolvePage(hash, views);
      if (hash && hash !== next) cleanHash(next);
      setPage(next);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [views, cleanHash]);

  // Si una sección visible se oculta o el hash apunta a una vista oculta, vuelve a Inicio.
  useEffect(() => {
    if (OPTIONAL_PAGES.includes(page) && !views?.[page]) {
      setPage('inicio');
      cleanHash('inicio');
      return;
    }
    const hash = window.location.hash.replace('#', '');
    if (hash && PAGES.includes(hash) && hash !== resolvePage(hash, views)) {
      cleanHash(resolvePage(hash, views));
    }
  }, [page, views, cleanHash]);

  // Si aparece un aviso nuevo, vuelve a mostrar el banner.
  useEffect(() => {
    if (ratesNotice) setNoticeHidden(false);
  }, [ratesNotice]);

  const showToast = useCallback((msg) => {
    notify(msg);
  }, [notify]);

  const reuseAmount = useCallback((value) => {
    setConverterSeed({ value, nonce: Date.now() });
  }, []);

  return (
    <div className="app-shell">
      <Sidebar current={page} onNavigate={navigate} views={views} />

      <div className={`main-area${page === 'tasas' ? ' main-area--fill' : ''}${page === 'inicio' ? ' main-area--home' : ''}`}>
        <div className="mobile-top">
          <MobileHeader />
        </div>
        <TopBar />

        {ratesNotice && !noticeHidden ? (
          <div className="notice-bar" role="status">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ flexShrink: 0 }}>
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-1-13h2v6h-2V7zm0 8h2v2h-2v-2z" />
            </svg>
            <span className="notice-bar__text">{ratesNotice}</span>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => syncRates()}
              disabled={isRefreshingRates}
            >
              {isRefreshingRates ? 'Reintentando…' : 'Reintentar'}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              aria-label="Descartar aviso"
              onClick={() => setNoticeHidden(true)}
            >
              Cerrar
            </button>
          </div>
        ) : null}

        {page === 'inicio' ? (
          <HomePage onNavigate={navigate} externalAmount={converterSeed} />
        ) : null}
        {page === 'cartera' ? <WalletPage showToast={showToast} /> : null}
        {page === 'cartera-bs' ? <BsWalletPage showToast={showToast} /> : null}
        {page === 'listas' ? <ListsPage showToast={showToast} /> : null}
        {page === 'historial' ? (
          <HistoryPage showToast={showToast} onReuseAmount={reuseAmount} onNavigate={navigate} />
        ) : null}
        {page === 'tasas' ? (
          <RatesPage
            onNavigate={navigate}
            onEditRates={() => setEditRates(true)}
            onAddCustom={() => setAddCustom(true)}
          />
        ) : null}
        {page === 'configuracion' ? <SettingsPage showToast={showToast} /> : null}
      </div>

      <BottomNav current={page} onNavigate={navigate} views={views} />

      {editRates ? <EditRatesModal onClose={() => setEditRates(false)} /> : null}
      {addCustom ? <CustomRateModal onClose={() => setAddCustom(false)} /> : null}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppProvider>
        <DialogProvider>
          <Shell />
        </DialogProvider>
      </AppProvider>
    </ThemeProvider>
  );
}
