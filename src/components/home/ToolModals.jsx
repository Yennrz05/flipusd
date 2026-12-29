import { useState } from 'react';
import Modal from '../Modal';
import NumInput from '../NumInput';
import Icon from '../Icon';
import ShareModal from '../ShareModal';
import { useApp } from '../../context/AppContext';
import { evalExpression, toBs, fromBs } from '../../utils/calc';
import { fmtNum } from '../../utils/format';

const KEYS = [
  ['7', '8', '9', '÷'],
  ['4', '5', '6', '×'],
  ['1', '2', '3', '−'],
  ['0', ',', '+', '='],
];

/**
 * Calculadora integrada: operadores básicos + envío del resultado
 * a cualquiera de las tasas del conversor.
 */
export function CalculatorModal({ onClose, onSend }) {
  const { rates, customRate, pushHistory } = useApp();
  const [expr, setExpr] = useState('');
  const [result, setResult] = useState(null);

  const current = result != null && !Number.isNaN(result) ? result : evalExpression(expr);

  const press = (k) => {
    if (k === '=') {
      const v = evalExpression(expr);
      setResult(v);
      return;
    }
    setResult(null);
    setExpr((e) => e + k);
  };

  const backspace = () => {
    setResult(null);
    setExpr((e) => e.slice(0, -1));
  };

  const clearAll = () => {
    setExpr('');
    setResult(null);
  };

  const sendTo = (currency) => {
    const value = current;
    if (!Number.isFinite(value) || value === 0) return;
    const ratesAll = { ...rates, propia: customRate?.value };
    // El envío normaliza a la moneda elegida: se interpreta el número tal cual.
    pushHistory({
      type: 'calculation',
      title: `Cálculo ${fmtNum(value)} → ${currency}`,
      expr,
      value,
    });
    onSend?.(value);
    onClose?.();
  };

  return (
    <Modal
      title="Calculadora"
      onClose={onClose}
      className="sheet--calc"
      footer={
        <>
          <button type="button" className="btn btn--soft btn--block" onClick={clearAll}>
            Limpiar
          </button>
          <button type="button" className="btn btn--primary btn--block" onClick={() => sendTo('BCV')}>
            Usar resultado
          </button>
        </>
      }
    >
      <div className="calc-display">
        <div className="calc-display__expr num">{expr || '0'}</div>
        <div className="calc-display__result num">
          {Number.isFinite(current) ? fmtNum(current) : '—'}
        </div>
      </div>

      <div className="calc-keys">
        {KEYS.flat().map((k) => (
          <button
            key={k}
            type="button"
            className={`calc-key${'÷×−+='.includes(k) ? ' calc-key--op' : ''}`}
            onClick={() => press(k)}
          >
            {k}
          </button>
        ))}
        <button type="button" className="calc-key calc-key--op" onClick={backspace} aria-label="Borrar">
          ⌫
        </button>
        <button type="button" className="calc-key calc-key--op" onClick={clearAll}>
          C
        </button>
        <button type="button" className="calc-key" onClick={() => press('(')}>
          (
        </button>
        <button type="button" className="calc-key" onClick={() => press(')')}>
          )
        </button>
      </div>
    </Modal>
  );
}


/** Divisor de cuentas y pago mixto con nombre por pagador y compartir por WhatsApp. */
export function SplitBillModal({ onClose, initialMode = 'split' }) {
  const { rates, customRate, pushHistory } = useApp();
  const [mode, setMode] = useState(initialMode === 'mix' ? 'mix' : 'split');
  const [total, setTotal] = useState(60);
  const [people, setPeople] = useState(3);
  const [payers, setPayers] = useState(['', '', '']);
  const [usdName, setUsdName] = useState('');
  const [bsName, setBsName] = useState('');
  const [usdPart, setUsdPart] = useState(10);
  const [bsPart, setBsPart] = useState(200);
  const [shareOpen, setShareOpen] = useState(false);

  const setPeopleCount = (n) => {
    const count = Math.max(1, Math.min(12, n));
    setPeople(count);
    setPayers((prev) => {
      const next = prev.slice(0, count);
      while (next.length < count) next.push('');
      return next;
    });
  };

  const setPayerName = (idx, name) => {
    setPayers((prev) => prev.map((p, i) => (i === idx ? name : p)));
  };

  const perPerson = people > 0 ? total / people : 0;

  const mixedUsd = fromBs(bsPart, 'USDT', rates) + usdPart;
  const mixedBs = toBs(usdPart, 'USDT', rates) + bsPart;

  /** Bloques seleccionables para el editor de mensaje de WhatsApp. */
  const buildShareItems = () => {
    const items = [];
    if (mode === 'split') {
      items.push(
        { id: 'split-title', label: 'Encabezado', locked: true, hidden: true, text: '*FlipUSD · División de cuenta*' },
        {
          id: 'split-total',
          label: 'Total de la cuenta',
          defaultSelected: true,
          text: `Total: ${fmtNum(total)} $ (BCV)`,
        },
        {
          id: 'split-count',
          label: 'Cantidad de pagadores',
          defaultSelected: true,
          text: `Entre ${people} ${people === 1 ? 'pagador' : 'pagadores'}`,
        },
      );
      payers.slice(0, people).forEach((name, i) => {
        const label = name.trim() || `Pagador ${i + 1}`;
        items.push({
          id: `split-payer-${i}`,
          label: `Parte de ${label}`,
          defaultSelected: true,
          gapBefore: i === 0,
          text: `• ${label}: ${fmtNum(perPerson)} $ ≈ ${fmtNum(toBs(perPerson, 'BCV', rates))} Bs`,
        });
      });
    }
    if (mode === 'mix') {
      const labelUsd = usdName.trim() || 'Pagador 1';
      const labelBs = bsName.trim() || 'Pagador 2';
      items.push(
        {
          id: 'mix-title',
          label: 'Encabezado',
          locked: true,
          hidden: true,
          gapBefore: items.length > 0,
          text: '*FlipUSD · Pago mixto*',
        },
        {
          id: 'mix-usd',
          label: `Parte de ${labelUsd}`,
          defaultSelected: true,
          text: `• ${labelUsd}: ${fmtNum(usdPart)} USDT`,
        },
        {
          id: 'mix-bs',
          label: `Parte de ${labelBs}`,
          defaultSelected: true,
          text: `• ${labelBs}: ${fmtNum(bsPart)} Bs`,
        },
        {
          id: 'mix-total',
          label: 'Total del pago mixto',
          defaultSelected: true,
          gapBefore: true,
          text: `Total: ${fmtNum(mixedUsd)} USDT · ${fmtNum(mixedBs)} Bs`,
        },
      );
    }
    return items;
  };

  const shareWhatsApp = () => setShareOpen(true);

  const save = () => {
    pushHistory({
      type: 'split',
      title:
        mode === 'split'
          ? `Dividir ${fmtNum(total)} entre ${people}`
          : `Pago mixto ${fmtNum(usdPart)} USDT + ${fmtNum(bsPart)} Bs`,
      value: mode === 'split' ? perPerson : mixedUsd,
    });
    onClose?.();
  };

  if (shareOpen) {
    return (
      <ShareModal
        title={mode === 'mix' ? 'Compartir pago mixto' : 'Compartir división de cuenta'}
        prefsKey={mode === 'mix' ? 'split-mix' : 'split'}
        items={buildShareItems()}
        onClose={() => setShareOpen(false)}
      />
    );
  }

  return (
    <Modal
      title={mode === 'mix' ? 'Pago mixto' : 'Dividir cuenta'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn--soft btn--block" onClick={shareWhatsApp}>
            <Icon name="share" size={16} />
            <span>Compartir</span>
          </button>
          <button type="button" className="btn btn--primary btn--block" onClick={save}>
            Guardar
          </button>
        </>
      }
    >
      <div className="pill-tabs" role="tablist" aria-label="Modo">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'split'}
          className={`pill-tab${mode === 'split' ? ' is-active' : ''}`}
          onClick={() => setMode('split')}
        >
          Dividir cuenta
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'mix'}
          className={`pill-tab${mode === 'mix' ? ' is-active' : ''}`}
          onClick={() => setMode('mix')}
        >
          Pago mixto
        </button>
      </div>

      {(mode === 'split' || mode === 'both') && (
        <>
          <div className="modal-row">
            <div className="field" style={{ flex: '1 1 150px' }}>
              <label className="field__label" htmlFor="split-total">
                Total de la cuenta
              </label>
              <NumInput id="split-total" value={total} onChange={setTotal} unit="$" />
            </div>
            <div className="field" style={{ flex: '0 0 auto' }}>
              <span className="field__label">Pagadores</span>
              <div className="stepper">
                <button
                  type="button"
                  className="stepper__btn"
                  aria-label="Menos pagadores"
                  onClick={() => setPeopleCount(people - 1)}
                >
                  −
                </button>
                <span className="stepper__value num">{people}</span>
                <button
                  type="button"
                  className="stepper__btn"
                  aria-label="Más pagadores"
                  onClick={() => setPeopleCount(people + 1)}
                >
                  +
                </button>
              </div>
            </div>
          </div>

          <div className="field">
            <span className="field__label">¿Quién paga?</span>
            <div className="payer-list">
              {payers.slice(0, people).map((name, i) => (
                <div key={i} className="payer-row">
                  <input
                    className="input"
                    value={name}
                    placeholder={`Pagador ${i + 1}`}
                    aria-label={`Nombre del pagador ${i + 1}`}
                    onChange={(e) => setPayerName(i, e.target.value)}
                  />
                  <span className="payer-row__share num">
                    {fmtNum(perPerson)} $ · {fmtNum(toBs(perPerson, 'BCV', rates))} Bs
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {(mode === 'mix' || mode === 'both') && (
        <>
          <div className="field">
            <span className="field__label">Pago mixto: nombra a cada pagador</span>
            <div className="payer-list">
              <div className="payer-row">
                <input
                  className="input"
                  value={usdName}
                  placeholder="Pagador 1"
                  aria-label="Nombre de quien paga en USDT"
                  onChange={(e) => setUsdName(e.target.value)}
                />
                <div style={{ flex: '1 1 155px', minWidth: 150 }}>
                  <NumInput value={usdPart} onChange={setUsdPart} unit="USDT" aria-label="Parte en USDT" />
                </div>
              </div>
              <div className="payer-row">
                <input
                  className="input"
                  value={bsName}
                  placeholder="Pagador 2"
                  aria-label="Nombre de quien paga en Bs"
                  onChange={(e) => setBsName(e.target.value)}
                />
                <div style={{ flex: '1 1 155px', minWidth: 150 }}>
                  <NumInput value={bsPart} onChange={setBsPart} unit="Bs" aria-label="Parte en Bolívares" />
                </div>
              </div>
            </div>
          </div>

          <div className="note-bar">
            <Icon name="calc" size={16} />
            <span className="num">
              Total: {fmtNum(mixedUsd)} USDT · {fmtNum(mixedBs)} Bs
            </span>
          </div>
        </>
      )}
    </Modal>
  );
}
