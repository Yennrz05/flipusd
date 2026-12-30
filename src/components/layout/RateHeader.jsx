import { useApp } from '../../context/AppContext';
import { useTheme } from '../../context/ThemeContext';
import { useDialog } from '../../context/DialogContext';
import Icon from '../Icon';
import InstallAppButton from '../InstallAppButton';
import { fmtDateTime } from '../../utils/format';

/** Sincroniza tasas y notifica el resultado al usuario. */
function useRefreshRates() {
  const { syncRates } = useApp();
  const { notify } = useDialog();
  return async () => {
    const result = await syncRates();
    if (result?.source === 'api') {
      notify('Tasas actualizadas');
    } else {
      notify(result?.notice ?? 'No se pudo actualizar; se muestran tasas de respaldo');
    }
  };
}

/**
 * Cabecera web minimalista: última actualización (fecha y hora) + botón Actualizar.
 * Las tasas y sus acciones viven en la página "Tasas / Gráficas".
 */
export function TopBar() {
  const { rates, isOnline, ratesSource, isRefreshingRates } = useApp();
  const refreshRates = useRefreshRates();
  const isStale = ratesSource === 'cache' || ratesSource === 'mock' || ratesSource === 'mixed';
  return (
    <header className="topbar">
      <div className="updated-chip">
        <span
          className="dot dot--xs"
          style={{ background: isStale ? 'var(--warning-dot)' : isOnline ? 'var(--success-dot)' : 'var(--error)' }}
        />
        <span>Actualizado {fmtDateTime(rates.updatedAt)}</span>
        {isStale ? <span className="chip chip--warning" style={{ padding: '1px 8px' }}>respaldo</span> : null}
      </div>
      <button
        type="button"
        className="btn btn--soft"
        onClick={refreshRates}
        disabled={isRefreshingRates}
        aria-label="Actualizar"
        title="Actualizar"
      >
        <Icon
          name="exchange"
          size={18}
          style={{ color: 'var(--primary)', opacity: isRefreshingRates ? 0.5 : 1 }}
        />
        <span>Actualizar</span>
      </button>
    </header>
  );
}

/**
 * Cabecera móvil: logo + última actualización (fecha y hora),
 * botón Actualizar y tema.
 */
export function MobileHeader() {
  const { rates, isRefreshingRates, ratesSource } = useApp();
  const { toggleTheme, theme } = useTheme();
  const refreshRates = useRefreshRates();
  const isStale = ratesSource === 'cache' || ratesSource === 'mock' || ratesSource === 'mixed';
  return (
    <header className="mobile-header">
      <div className="mobile-header__brand">
        <img className="brand__logo mobile-header__logo" src={`${import.meta.env.BASE_URL}logo-mark.png`} alt="" />
        <div className="mobile-header__brand-text">
          <div className="brand__name">FlipUSD</div>
          <div className="brand__tag num">
            <span
              className="dot dot--xs"
              style={{ background: isStale ? 'var(--warning-dot)' : 'var(--success-dot)' }}
            />
            <span className="tag-word">Actualizado </span>
            {fmtDateTime(rates.updatedAt)}
          </div>
        </div>
      </div>
      <div className="mobile-header__actions">
        <InstallAppButton compact />
        <button
          type="button"
          className="btn btn--soft"
          onClick={refreshRates}
          disabled={isRefreshingRates}
          aria-label="Actualizar"
          title="Actualizar"
        >
          <Icon
            name="exchange"
            size={18}
            style={{ color: 'var(--primary)', opacity: isRefreshingRates ? 0.5 : 1 }}
          />
          <span>Actualizar</span>
        </button>
        <button
          type="button"
          className="btn btn--icon btn--soft"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
          title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
        >
          <Icon name={theme === 'dark' ? 'light' : 'dark'} size={18} />
        </button>
      </div>
    </header>
  );
}
