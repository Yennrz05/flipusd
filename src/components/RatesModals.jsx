import { useState } from 'react';
import Modal from './Modal';
import NumInput from './NumInput';
import { useApp } from '../context/AppContext';
import { fmtNum } from '../utils/format';
import { brecha } from '../utils/calc';

/** Edición manual de las 3 tasas principales. */
export function EditRatesModal({ onClose }) {
  const { rates, updateRates } = useApp();
  const [bcv, setBcv] = useState(rates.bcv);
  const [eur, setEur] = useState(rates.eur);
  const [usdt, setUsdt] = useState(rates.usdt);

  const save = () => {
    updateRates({ bcv, eur, usdt });
    onClose?.();
  };

  return (
    <Modal
      title="Editar tasas"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn--soft btn--block" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn--primary btn--block" onClick={save}>
            Guardar
          </button>
        </>
      }
    >
      <p className="t-body t-muted">
        Ajusta los valores del día. Se guardan en este dispositivo y quedan disponibles sin conexión.
      </p>

      <div className="field">
        <label className="field__label" htmlFor="rate-bcv">
          BCV (Bs)
        </label>
        <NumInput id="rate-bcv" value={bcv} onChange={setBcv} unit="Bs" />
      </div>

      <div className="field">
        <label className="field__label" htmlFor="rate-eur">
          Euro BCV (Bs)
        </label>
        <NumInput id="rate-eur" value={eur} onChange={setEur} unit="Bs" />
      </div>

      <div className="field">
        <label className="field__label" htmlFor="rate-usdt">
          USDT P2P (Bs)
        </label>
        <NumInput id="rate-usdt" value={usdt} onChange={setUsdt} unit="Bs" />
      </div>

      <div className="note-bar">
        <span>Brecha BCV/USDT:</span>
        <span className="num">{fmtNum(brecha({ bcv, usdt }), 2)}%</span>
      </div>
    </Modal>
  );
}

/**
 * Configurar / guardar la tasa personalizada (única).
 *
 * Puede quitarse para ocultarla de la interfaz.
 * Atajos: promedio BCV/USDT, igualar a Euro, BCV o USDT.
 */
export function CustomRateModal({ onClose }) {
  const { rates, customRate, setCustomRate } = useApp();
  const [name, setName] = useState(customRate?.name || 'Personalizada');
  const [value, setValue] = useState(customRate?.value || 0);
  const [active, setActive] = useState(customRate?.active ?? true);

  const hasCurrent = Boolean(customRate?.value);

  const applyShortcut = (v, label) => {
    setValue(Math.round(v * 100) / 100);
    if (label) setName(label);
  };

  const avgBcvUsdt = (Number(rates.bcv) + Number(rates.usdt)) / 2;

  const save = () => {
    if (!value) return;
    setCustomRate({ name: name.trim() || 'Personalizada', value, active, defined: true });
    onClose?.();
  };

  const remove = () => {
    setCustomRate({ name: name.trim() || 'Personalizada', value: 0, active: false, defined: false });
    onClose?.();
  };

  return (
    <Modal
      title="Tasa personalizada"
      badge={value ? `${name || 'Personalizada'} · ${fmtNum(value)} Bs` : 'Única tasa personalizada'}
      onClose={onClose}
      footer={
        hasCurrent ? (
          <>
            <button type="button" className="btn btn--soft btn--block" style={{ color: 'var(--error)' }} onClick={remove}>
              Quitar tasa personalizada
            </button>
            <button type="button" className="btn btn--primary btn--block" onClick={save} disabled={!value}>
              Guardar
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn--soft btn--block" onClick={onClose}>
              Cancelar
            </button>
            <button type="button" className="btn btn--primary btn--block" onClick={save} disabled={!value}>
              Guardar
            </button>
          </>
        )
      }
    >
      <div className="field">
        <label className="field__label" htmlFor="custom-name">
          Nombre
        </label>
        <input
          id="custom-name"
          className="input"
          value={name}
          maxLength={24}
          placeholder="Personalizada"
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <div className="field">
        <label className="field__label" htmlFor="custom-value">
          Valor en Bolívares (Bs)
        </label>
        <NumInput id="custom-value" value={value} onChange={setValue} unit="Bs" />
      </div>

      <div className="field">
        <span className="field__label">Atajos</span>
        <div className="quick-chips">
          <button
            type="button"
            className="chip"
            onClick={() => applyShortcut(avgBcvUsdt, 'Promedio BCV/USDT')}
          >
            Promedio BCV/USDT · {fmtNum(avgBcvUsdt)}
          </button>
          <button type="button" className="chip" onClick={() => applyShortcut(rates.eur, 'Igual a Euro')}>
            Igualar a Euro · {fmtNum(rates.eur)}
          </button>
          <button type="button" className="chip" onClick={() => applyShortcut(rates.bcv, 'Igual a BCV')}>
            Igualar a BCV · {fmtNum(rates.bcv)}
          </button>
          <button type="button" className="chip" onClick={() => applyShortcut(rates.usdt, 'Igual a USDT')}>
            Igualar a USDT · {fmtNum(rates.usdt)}
          </button>
        </div>
      </div>

      <label className="check-row">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        <span className="check-box">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
          </svg>
        </span>
        <span>Usar como tasa fija en el conversor</span>
      </label>
    </Modal>
  );
}
