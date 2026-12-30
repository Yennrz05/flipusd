import Icon from '../components/Icon';
import { useApp } from '../context/AppContext';

const OPTIONAL_VIEWS = [
  {
    id: 'cartera',
    label: 'Cartera USDT',
    description: 'Controla tu saldo en USDT y organízalo por subdivisiones.',
    icon: 'wallet',
  },
  {
    id: 'cartera-bs',
    label: 'Cartera Bs',
    description: 'Controla tu saldo en bolívares por banco y su pérdida por devaluación.',
    icon: 'cash',
  },
  {
    id: 'listas',
    label: 'Listas',
    description: 'Crea listas de precios y presupuestos para tus compras.',
    icon: 'list',
  },
  {
    id: 'historial',
    label: 'Historial',
    description: 'Consulta conversiones guardadas y administra tus respaldos.',
    icon: 'history',
  },
];

/** Configuración: activar o desactivar las secciones opcionales de la app. */
export default function SettingsPage({ showToast }) {
  const { views, setViewVisible } = useApp();

  const toggleView = (view, enabled) => {
    setViewVisible(view.id, enabled);
    showToast?.(`${view.label} ${enabled ? 'visible' : 'oculta'}`);
  };

  return (
    <div className="settings-page">
      <header className="settings-head">
        <h1 className="t-headline">Configuración</h1>
        <p className="t-body t-muted">
          Elige qué secciones quieres ver en la app. Puedes cambiarlo cuando quieras.
        </p>
      </header>

      <section className="card settings-card" aria-label="Secciones visibles">
        <div className="card__head">
          <div className="card__titles">
            <h2 className="t-title">Secciones</h2>
            <span className="t-label-sm t-muted">Inicio y Tasas siempre están visibles</span>
          </div>
        </div>

        <div className="settings-list">
          {OPTIONAL_VIEWS.map((view) => {
            const enabled = Boolean(views?.[view.id]);
            return (
              <label key={view.id} className="settings-row" htmlFor={`view-toggle-${view.id}`}>
                <span className="settings-row__icon" aria-hidden="true">
                  <Icon name={view.icon} size={20} />
                </span>
                <span className="settings-row__text">
                  <strong>{view.label}</strong>
                  <small>{view.description}</small>
                </span>
                <span className="view-switch">
                  <input
                    id={`view-toggle-${view.id}`}
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => toggleView(view, e.target.checked)}
                  />
                  <span className="view-switch__track" aria-hidden="true">
                    <span className="view-switch__thumb" />
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </section>

      <p className="settings-note">
        Las secciones ocultas conservan su información. Actívalas cuando las necesites.
      </p>
    </div>
  );
}
