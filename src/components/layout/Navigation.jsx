import Icon from '../Icon';
import InstallAppButton from '../InstallAppButton';
import { useTheme } from '../../context/ThemeContext';

const NAV = [
  { id: 'inicio', label: 'Inicio', icon: 'home' },
  { id: 'cartera', label: 'Cartera USDT', short: 'Cartera', icon: 'wallet', optional: true },
  { id: 'cartera-bs', label: 'Cartera Bs', short: 'Bs', icon: 'cash', optional: true },
  { id: 'listas', label: 'Listas', icon: 'list', optional: true },
  { id: 'historial', label: 'Historial', icon: 'history', optional: true },
  { id: 'tasas', label: 'Tasas / Gráficas', short: 'Tasas', icon: 'chart' },
  { id: 'configuracion', label: 'Configuración', short: 'Ajustes', icon: 'settings' },
];

function navItems(views) {
  return NAV.filter((item) => !item.optional || views?.[item.id]);
}

export function Sidebar({ current, onNavigate, views }) {
  return (
    <aside className="sidebar">
      <div>
        <div className="brand">
          <img className="brand__logo" src={`${import.meta.env.BASE_URL}logo-mark.png`} alt="Logo FlipUSD" />
          <div>
            <div className="brand__name">FlipUSD</div>
          </div>
        </div>

        <nav className="side-nav" aria-label="Navegación principal">
          {navItems(views).map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className={`side-nav__item${current === item.id ? ' is-active' : ''}`}
              aria-current={current === item.id ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(item.id);
              }}
            >
              <Icon name={item.icon} size={20} />
              <span>{item.label}</span>
            </a>
          ))}
        </nav>
      </div>

      <div className="side-foot">
        <InstallAppButton />
        <ThemeToggle />
      </div>
    </aside>
  );
}

export function BottomNav({ current, onNavigate, views }) {
  const items = navItems(views);
  return (
    <nav className="bottom-nav" aria-label="Navegación principal">
      <div
        className="bottom-nav__list"
        data-count={items.length}
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            className={`bottom-nav__item${current === item.id ? ' is-active' : ''}`}
            aria-current={current === item.id ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(item.id);
            }}
          >
            <span className="bottom-nav__icon" aria-hidden="true">
              <Icon name={item.icon} size={21} />
            </span>
            <span className="bottom-nav__label">{item.short ?? item.label}</span>
          </a>
        ))}
      </div>
    </nav>
  );
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <div className="theme-box">
      <span className="t-label-sm t-muted">Tema</span>
      <label className="switch" title={theme === 'dark' ? 'Modo oscuro' : 'Modo claro'}>
        <input
          type="checkbox"
          checked={theme === 'dark'}
          onChange={toggleTheme}
          aria-label="Cambiar entre modo claro y oscuro"
        />
        <span className="switch__track">
          <span className="switch__icon switch__icon--light">
            <Icon name="light" size={14} />
          </span>
          <span className="switch__icon switch__icon--dark">
            <Icon name="dark" size={14} />
          </span>
          <span className="switch__thumb" />
        </span>
      </label>
    </div>
  );
}
