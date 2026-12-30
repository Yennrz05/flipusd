import { useMemo, useRef, useState } from 'react';
import Modal from '../Modal';
import Icon from '../Icon';
import NumInput from '../NumInput';
import { useApp } from '../../context/AppContext';
import { dayKey, fmtNum } from '../../utils/format';
import { fromCents, roundMoney, toCents } from '../../utils/wallet';
import { WalletEquivalents } from './WalletAmount';

const METHODS = [
  {
    key: 'compra',
    label: 'Compra',
    description: 'Compraste USDT y pagaste en Bs',
    icon: 'download',
  },
  {
    key: 'bpay',
    label: 'BPay',
    description: 'Ingreso directo en USDT',
    icon: 'receipt',
  },
];

/**
 * Registro de ingreso en la Cartera USDT:
 * - Compra: monto en USDT + precio por USDT (precargado con la tasa USDT actual).
 * - BPay: ingreso directo en USDT con referencia o nota opcional.
 * En ambos casos el ingreso se puede repartir entre varias subdivisiones.
 */
export default function IncomeModal({ onClose, onSaved }) {
  const { rates, wallet, addWalletIncome } = useApp();
  const buckets = wallet.buckets;
  const singleBucket = buckets.length === 1 ? buckets[0] : null;

  const [method, setMethod] = useState('compra');
  const [amount, setAmount] = useState(0);
  const [price, setPrice] = useState(() => roundMoney(rates?.usdt || 0));
  const [date, setDate] = useState(() => dayKey());
  const [note, setNote] = useState('');
  const [autoAllocate, setAutoAllocate] = useState(true);
  const [rows, setRows] = useState(() =>
    buckets.length
      ? [{ key: 'alloc-0', bucketId: buckets[0].id, amount: 0 }]
      : [],
  );
  const [error, setError] = useState('');
  const rowKeyRef = useRef(1);

  const usdtRate = Number(rates?.usdt) || 0;
  const bcvRate = Number(rates?.bcv) || 0;
  const amountCents = Math.max(0, toCents(amount));
  const amountValue = fromCents(amountCents);
  const priceValue = Math.max(0, roundMoney(price));
  const totalPaid = roundMoney(amountValue * priceValue);

  const allocatedCents = singleBucket
    ? amountCents
    : rows.reduce((sum, row) => sum + Math.max(0, toCents(row.amount)), 0);
  const remainingCents = amountCents - allocatedCents;
  const remainingAbs = fromCents(Math.abs(remainingCents));
  const isOver = remainingCents < 0;
  const allRowsPositive = rows.length > 0 && rows.every((row) => toCents(row.amount) > 0);
  const isExact =
    amountCents > 0 &&
    remainingCents === 0 &&
    (Boolean(singleBucket) || allRowsPositive);

  const usedBucketIds = useMemo(() => new Set(rows.map((row) => row.bucketId)), [rows]);
  const nextFreeBucket = buckets.find((bucket) => !usedBucketIds.has(bucket.id)) ?? null;
  const canAddRow = !singleBucket && Boolean(nextFreeBucket) && rows.length > 0;

  const changeAmount = (next) => {
    setAmount(next);
    setError('');
    if (autoAllocate && rows.length === 1) {
      setRows((prev) =>
        prev.length === 1 ? [{ ...prev[0], amount: Math.max(0, Number(next) || 0) }] : prev,
      );
    }
  };

  const updateRow = (key, patch) => {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
    setError('');
  };

  const addRow = () => {
    if (!canAddRow || !nextFreeBucket) return;
    setAutoAllocate(false);
    rowKeyRef.current += 1;
    setRows((prev) => [
      ...prev,
      { key: `alloc-${rowKeyRef.current}`, bucketId: nextFreeBucket.id, amount: 0 },
    ]);
    setError('');
  };

  const removeRow = (key) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((row) => row.key !== key));
    setError('');
  };

  const fillSingleRow = () => {
    if (rows.length !== 1) return;
    updateRow(rows[0].key, { amount: amountValue });
  };

  const selectMethod = (next) => {
    setMethod(next);
    setError('');
  };

  const submit = () => {
    setError('');
    if (!buckets.length) {
      setError('Crea primero una subdivisión para asignar el ingreso.');
      return;
    }
    if (amountCents <= 0) {
      setError('Escribe un monto mayor a 0 USDT.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Indica una fecha válida.');
      return;
    }
    if (method === 'compra' && toCents(price) <= 0) {
      setError('Indica el precio por USDT de la compra.');
      return;
    }

    let allocations;
    if (singleBucket) {
      allocations = [{ bucketId: singleBucket.id, amount: amountValue }];
    } else {
      if (!rows.length) {
        setError('Asigna el ingreso a por lo menos una subdivisión.');
        return;
      }
      if (!allRowsPositive) {
        setError('Cada subdivisión del reparto debe tener un monto mayor a 0 USDT.');
        return;
      }
      if (remainingCents > 0) {
        setError(
          `Falta asignar ${fmtNum(fromCents(remainingCents))} USDT para completar el reparto.`,
        );
        return;
      }
      if (remainingCents < 0) {
        setError(
          `El reparto excede el ingreso en ${fmtNum(fromCents(-remainingCents))} USDT.`,
        );
        return;
      }
      const rowBucketIds = new Set(rows.map((row) => row.bucketId));
      if (rowBucketIds.size !== rows.length) {
        setError('Cada subdivisión solo puede aparecer una vez en el reparto.');
        return;
      }
      allocations = rows.map((row) => ({
        bucketId: row.bucketId,
        amount: roundMoney(row.amount),
      }));
    }

    const result = addWalletIncome({
      method,
      amount: amountValue,
      price: method === 'compra' ? priceValue : null,
      date,
      note,
      allocations,
    });
    if (!result.ok) {
      setError(result.error || 'No se pudo registrar el ingreso.');
      return;
    }
    onSaved?.(method === 'compra' ? 'Compra registrada' : 'Ingreso por BPay registrado');
    onClose?.();
  };

  const remainderLabel =
    amountCents <= 0 && remainingCents === 0
      ? 'Escribe el monto para repartirlo'
      : isOver
        ? 'Excede el ingreso por'
        : isExact
          ? 'Reparto completo'
          : remainingCents === 0
            ? 'Sin monto asignado'
            : 'Falta por asignar';

  return (
    <Modal
      title="Registrar ingreso"
      className="wallet-sheet"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn--soft btn--block" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn--primary btn--block"
            onClick={submit}
            disabled={!buckets.length}
          >
            Guardar ingreso
          </button>
        </>
      }
    >
      {/* 1. Método del ingreso */}
      <div className="field">
        <span className="field__label">¿Cómo ingresó el USDT?</span>
        <div className="wallet-method-pick" role="radiogroup" aria-label="Método de ingreso">
          {METHODS.map((option) => {
            const active = method === option.key;
            return (
              <button
                key={option.key}
                type="button"
                role="radio"
                aria-checked={active}
                className={`wallet-method-card wallet-method-card--${option.key}${active ? ' is-active' : ''}`}
                onClick={() => selectMethod(option.key)}
              >
                <span className="wallet-method-card__icon" aria-hidden="true">
                  <Icon name={option.icon} size={18} />
                </span>
                <span className="wallet-method-card__text">
                  <strong>{option.label}</strong>
                  <small>{option.description}</small>
                </span>
                <span className="wallet-method-card__check" aria-hidden="true">
                  <Icon name="check" size={13} />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Monto y fecha */}
      <div className="modal-row">
        <div className="field" style={{ flex: '1 1 190px' }}>
          <label className="field__label" htmlFor="wallet-income-amount">
            Monto del ingreso
          </label>
          <NumInput
            id="wallet-income-amount"
            value={amount}
            onChange={changeAmount}
            unit="USDT"
            placeholder="0,00"
            autoFocus
          />
        </div>
        <div className="field" style={{ flex: '1 1 150px' }}>
          <label className="field__label" htmlFor="wallet-income-date">
            Fecha
          </label>
          <input
            id="wallet-income-date"
            type="date"
            className="input"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setError('');
            }}
          />
        </div>
      </div>

      {/* 3. Compra: precio por USDT y total pagado */}
      {method === 'compra' ? (
        <div className="wallet-buy">
          <div className="wallet-buy__grid">
            <div className="field">
              <div className="field__top">
                <label className="field__label" htmlFor="wallet-income-price">
                  Precio por USDT
                </label>
                <button
                  type="button"
                  className="wallet-inline-link"
                  disabled={!(usdtRate > 0)}
                  onClick={() => {
                    setPrice(roundMoney(usdtRate));
                    setError('');
                  }}
                >
                  Usar tasa actual
                </button>
              </div>
              <NumInput
                id="wallet-income-price"
                value={price}
                onChange={(next) => {
                  setPrice(next);
                  setError('');
                }}
                unit="Bs/USDT"
                placeholder="0,00"
              />
              <span className="field__prev num">
                Tasa USDT actual: {fmtNum(usdtRate)} Bs (USDT)
              </span>
            </div>
            <div className="wallet-buy__total">
              <span className="wallet-buy__total-label">Total pagado en Bs</span>
              <span className="wallet-buy__total-value num">{fmtNum(totalPaid)} Bs</span>
              <span className="wallet-buy__total-meta num">
                {fmtNum(amountValue)} USDT × {fmtNum(priceValue)} Bs por USDT
              </span>
            </div>
          </div>
          <p className="wallet-buy__hint">
            El total pagado es el costo real de tu compra. Las equivalencias de abajo usan las
            tasas actuales.
          </p>
        </div>
      ) : null}

      {/* 4. Vista previa con ambas equivalencias */}
      <div className="wallet-preview">
        <div className="wallet-preview__head">
          <span className="wallet-preview__label">Vista previa del ingreso</span>
          <span className="wallet-preview__usdt num">{fmtNum(amountValue)} USDT</span>
        </div>
        <WalletEquivalents amount={amountValue} rates={rates} variant="tiles" />
        <p className="wallet-preview__hint num">
          Con las tasas actuales: 1 USDT = {fmtNum(usdtRate)} Bs (USDT) · 1 USD = {fmtNum(bcvRate)}{' '}
          Bs (BCV).
        </p>
      </div>

      {/* 5. Reparto entre subdivisiones */}
      {singleBucket ? (
        <div className="wallet-single-assign">
          <span className="wallet-single-assign__icon" aria-hidden="true">
            <Icon name="wallet" size={18} />
          </span>
          <div>
            <span className="field__label">Reparto por subdivisión</span>
            <p className="t-body">
              El ingreso completo se asignará a <strong>{singleBucket.name}</strong>.
            </p>
          </div>
        </div>
      ) : (
        <div className="wallet-split">
          <div className="wallet-split__head">
            <div className="wallet-split__titles">
              <span className="field__label">Reparto por subdivisión</span>
              <span className="wallet-split__hint">
                Divide este ingreso entre una o varias subdivisiones.
              </span>
            </div>
            <button
              type="button"
              className="btn btn--soft wallet-split__add"
              onClick={addRow}
              disabled={!canAddRow}
            >
              <Icon name="add" size={15} />
              <span>Añadir</span>
            </button>
          </div>

          <div className="wallet-split__col-labels" aria-hidden="true">
            <span>Subdivisión</span>
            <span>Monto en USDT</span>
            <span />
          </div>

          <div className="wallet-split__rows">
            {rows.map((row, index) => {
              const usedElsewhere = new Set(
                rows.filter((entry) => entry.key !== row.key).map((entry) => entry.bucketId),
              );
              const rowBucket = buckets.find((bucket) => bucket.id === row.bucketId);
              const bucketName = rowBucket?.name ?? 'Subdivisión';
              const rowAmount = Math.max(0, Number(row.amount) || 0);
              return (
                <div className="wallet-split__row" key={row.key}>
                  <div className="wallet-split__cell">
                    <select
                      className="input wallet-split__select"
                      value={row.bucketId}
                      aria-label={`Subdivisión para la parte ${index + 1}`}
                      onChange={(e) => updateRow(row.key, { bucketId: e.target.value })}
                    >
                      {buckets.map((bucket) => (
                        <option
                          key={bucket.id}
                          value={bucket.id}
                          disabled={usedElsewhere.has(bucket.id)}
                        >
                          {bucket.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="wallet-split__cell wallet-split__cell--amount">
                    <NumInput
                      value={row.amount}
                      onChange={(next) => {
                        setAutoAllocate(false);
                        updateRow(row.key, { amount: next });
                      }}
                      unit="USDT"
                      placeholder="0,00"
                      aria-label={`Monto para ${bucketName}`}
                    />
                    <span className="wallet-split__eq num">
                      Bs (USDT) {fmtNum(rowAmount * usdtRate)} · Bs (BCV){' '}
                      {fmtNum(rowAmount * bcvRate)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn--icon-sm btn--ghost wallet-split__remove"
                    aria-label="Quitar subdivisión del reparto"
                    title="Quitar"
                    disabled={rows.length <= 1}
                    onClick={() => removeRow(row.key)}
                  >
                    <Icon name="close" size={15} />
                  </button>
                </div>
              );
            })}
          </div>

          <div
            className={`wallet-split__remainder${isOver ? ' is-over' : isExact ? ' is-ok' : ''}`}
            role="status"
          >
            <div className="wallet-split__remainder-top">
              <span className="wallet-split__remainder-label">{remainderLabel}</span>
              <strong className="wallet-split__remainder-value num">
                {fmtNum(remainingAbs)} USDT
              </strong>
            </div>
            {Math.abs(remainingCents) > 0 ? (
              <div className="wallet-split__remainder-bottom">
                <span className="wallet-split__remainder-eq num">
                  Bs (USDT) {fmtNum(remainingAbs * usdtRate)} Bs · Bs (BCV){' '}
                  {fmtNum(remainingAbs * bcvRate)} Bs
                </span>
                {rows.length === 1 && !isOver ? (
                  <button type="button" className="wallet-inline-link" onClick={fillSingleRow}>
                    Asignar todo
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* 6. Nota / referencia */}
      <div className="field">
        <label className="field__label" htmlFor="wallet-income-note">
          {method === 'bpay' ? 'Referencia o nota (opcional)' : 'Nota (opcional)'}
        </label>
        <input
          id="wallet-income-note"
          className="input"
          value={note}
          maxLength={240}
          onChange={(e) => setNote(e.target.value)}
          placeholder={
            method === 'bpay'
              ? 'Ej. BPay 4589 · pago de cliente'
              : 'Ej. Compra P2P para ahorro'
          }
        />
      </div>

      {error ? (
        <p className="wallet-form-error" role="alert">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}
