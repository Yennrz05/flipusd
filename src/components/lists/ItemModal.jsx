import { useMemo, useState } from 'react';
import Modal from '../Modal';
import Icon from '../Icon';
import NumInput from '../NumInput';
import { useApp } from '../../context/AppContext';
import { applyTaxes, CURRENCY_INFO, toBs, fromBs } from '../../utils/calc';
import { fmtNum } from '../../utils/format';

const RATE_OPTIONS = [
  { key: 'BCV', label: 'BCV' },
  { key: 'EUR', label: 'EUR' },
  { key: 'USDT', label: 'USDT' },
  { key: 'BS', label: 'Bs' },
  { key: 'PROPIA', label: 'Personalizada' },
];

const QUICK_CHIPS = ['Concepto', 'Servicio', 'Recarga', 'Compra', 'Almuerzo', 'Transporte', 'Regalo', 'Otro'];

/**
 * Alta / edición de un precio en la lista.
 * En móvil se presenta como Bottom Sheet; en web como modal centrado.
 * "Guardar y otro" deja el formulario listo para el siguiente ítem.
 */
export default function ItemModal({ listId, item, onClose, onSaved }) {
  const { addItem, updateItem, rates, customRate } = useApp();
  const [name, setName] = useState(item?.name ?? '');
  const [price, setPrice] = useState(item?.price ?? 0);
  const [rate, setRate] = useState(item?.rate ?? 'BCV');
  const [qty, setQty] = useState(item?.qty ?? 1);
  const [iva, setIva] = useState(Boolean(item?.iva));
  const [note, setNote] = useState(item?.note ?? '');

  const ratesAll = useMemo(() => ({ ...rates, propia: customRate?.value }), [rates, customRate]);
  const symbol = CURRENCY_INFO[rate]?.symbol ?? '';

  const unitBs = toBs(price, rate, ratesAll);
  const subtotalBs = unitBs * qty;
  const totalBs = applyTaxes(subtotalBs, { iva });
  const ivaBs = totalBs - subtotalBs;
  const totalUsdt = fromBs(totalBs, 'USDT', ratesAll);

  const persist = () => {
    if (!name.trim() || !price) return false;
    const payload = { name: name.trim(), note: note.trim(), price, rate, qty, iva };
    if (item) updateItem(listId, item.id, payload);
    else addItem(listId, payload);
    onSaved?.(payload);
    return true;
  };

  const saveAndOther = () => {
    if (!persist()) return;
    setName('');
    setPrice(0);
    setNote('');
    setQty(1);
    setIva(false);
    setRate('BCV');
  };

  return (
    <Modal
      title={item ? 'Editar precio' : 'Sumar precio'}
      badge={item ? 'Modo editar' : undefined}
      onClose={onClose}
      footer={
        item ? (
          <>
            <button type="button" className="btn btn--soft btn--block" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn--primary btn--block"
              onClick={() => {
                if (persist()) onClose?.();
              }}
              disabled={!name.trim() || !price}
            >
              Guardar
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn btn--soft btn--block"
              onClick={saveAndOther}
              disabled={!name.trim() || !price}
            >
              Guardar y otro
            </button>
            <button
              type="button"
              className="btn btn--primary btn--block"
              onClick={() => {
                if (persist()) onClose?.();
              }}
              disabled={!name.trim() || !price}
            >
              Guardar
            </button>
          </>
        )
      }
    >
      {/* 1. Concepto */}
      <div className="field">
        <label className="field__label" htmlFor="item-name">
          Concepto
        </label>
        <input
          id="item-name"
          className="input"
          value={name}
          placeholder="¿Por qué es este precio?"
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
      </div>

      <div className="quick-chips">
        {QUICK_CHIPS.map((c) => (
          <button key={c} type="button" className="chip" onClick={() => setName(c)}>
            {c}
          </button>
        ))}
      </div>

      {/* 2. Moneda / tasa */}
      <div className="field">
        <span className="field__label">En qué moneda lo vas a escribir</span>
        <div className="pill-tabs" role="tablist" aria-label="Tasa del precio">
          {RATE_OPTIONS.filter((r) => r.key !== 'PROPIA' || customRate?.value).map((r) => (
            <button
              key={r.key}
              type="button"
              role="tab"
              aria-selected={rate === r.key}
              className={`pill-tab${rate === r.key ? ' is-active' : ''}`}
              onClick={() => setRate(r.key)}
            >
              {r.key === 'PROPIA' ? (
                <span className="pill-tab__icon-label">
                  <Icon name="star" size={12} />
                  <span>{customRate?.name || 'Personalizada'}</span>
                </span>
              ) : (
                r.label
              )}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Precio + cantidad */}
      <div className="modal-row">
        <div className="field" style={{ flex: '1 1 160px' }}>
          <label className="field__label" htmlFor="item-price">
            Precio unitario
          </label>
          <NumInput id="item-price" value={price} onChange={setPrice} unit={symbol} />
        </div>
        <div className="field" style={{ flex: '0 0 auto' }}>
          <span className="field__label">Cantidad</span>
          <div className="stepper">
            <button type="button" className="stepper__btn" aria-label="Menos cantidad" onClick={() => setQty((q) => Math.max(1, q - 1))}>
              −
            </button>
            <span className="stepper__value num">{qty}</span>
            <button type="button" className="stepper__btn" aria-label="Más cantidad" onClick={() => setQty((q) => q + 1)}>
              +
            </button>
          </div>
        </div>
      </div>

      {/* 4. IVA opcional */}
      <button
        type="button"
        className={`tax-toggle item-iva-toggle${iva ? ' is-active' : ''}`}
        aria-pressed={iva}
        onClick={() => setIva((value) => !value)}
        title={iva ? 'Quitar IVA (16%)' : 'Agregar IVA (16%)'}
      >
        <span className="tax-toggle__badge" aria-hidden="true">
          <Icon name={iva ? 'check' : 'add'} size={15} />
        </span>
        <span className="tax-toggle__text">
          <span className="tax-toggle__title">Agregar IVA (16%)</span>
          <span className="tax-toggle__state">
            {iva ? 'El IVA se suma al total del registro' : 'Sin IVA'}
          </span>
        </span>
      </button>

      {/* 5. Nota */}
      <div className="field">
        <label className="field__label" htmlFor="item-note">
          Nota (opcional)
        </label>
        <input
          id="item-note"
          className="input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Detalle, lugar o marca"
        />
      </div>

      {/* 6. Vista previa en vivo */}
      <div className="note-bar">
        <Icon name="calc" size={16} />
        <span className="num">
          {price ? (
            <>
              {qty > 1 ? `${qty} × ${fmtNum(price)} ${symbol} = ` : ''}
              {iva ? `${fmtNum(subtotalBs)} + IVA ${fmtNum(ivaBs)} = ` : ''}
              {fmtNum(totalBs)} Bs · ~{fmtNum(totalUsdt)} USDT
            </>
          ) : (
            'Escribe un precio para ver el total'
          )}
        </span>
      </div>
    </Modal>
  );
}
