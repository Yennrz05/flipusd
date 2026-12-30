import { useEffect, useMemo, useRef, useState } from 'react';
import Modal from '../Modal';
import Icon from '../Icon';
import NumInput from '../NumInput';
import BankLogo from './BankLogo';
import { useApp } from '../../context/AppContext';
import { FEATURED_BANKS, bankSubtitle, getBank } from '../../data/banks';
import * as ratesService from '../../services/ratesService';
import { dayKey, fmtNum } from '../../utils/format';
import { fromCents, GENERAL_BUCKET_ID, roundMoney, toCents } from '../../utils/wallet';

/**
 * Registro de ingreso en bolívares: banco, monto, tasa BCV del día (se busca
 * la histórica si la fecha es anterior) y reparto opcional en subdivisiones.
 * El resto del monto queda en el saldo general del banco.
 */
export default function BsIncomeModal({ initialBankId = '', onClose, onSaved }) {
  const { rates, bsWallet, addBsIncome, addBsBank } = useApp();
  const buckets = bsWallet.buckets;
  const banks = bsWallet.banks ?? [];
  const today = dayKey();
  const currentBcv = roundMoney(rates?.bcv || 0);

  const [bankId, setBankId] = useState(() => {
    if (banks.some((bank) => bank.id === initialBankId)) return initialBankId;
    if (banks.length === 1) return banks[0].id;
    return '';
  });
  const [addingBank, setAddingBank] = useState(false);
  const [newBankName, setNewBankName] = useState('');
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(() => dayKey());
  const [rate, setRate] = useState(() => roundMoney(rates?.bcv || 0));
  const rateTouchedRef = useRef(false);
  const [rateStatus, setRateStatus] = useState('');
  const [note, setNote] = useState('');
  const [split, setSplit] = useState(false);
  const [autoFill, setAutoFill] = useState(true);
  const [rows, setRows] = useState(() =>
    buckets.length ? [{ key: 'alloc-0', bucketId: buckets[0].id, amount: 0 }] : [],
  );
  const [error, setError] = useState('');
  const rowKeyRef = useRef(1);

  const selectedBank = bankId ? getBank(bankId, banks) : null;

  const chooseCatalogBank = (catalogId) => {
    const result = addBsBank({ bankId: catalogId });
    if (!result.ok) {
      setError(result.error || 'No se pudo registrar el banco.');
      return;
    }
    setBankId(result.bank.id);
    setError('');
  };

  const registerCustomBank = () => {
    const result = addBsBank({ name: newBankName });
    if (!result.ok) {
      setError(result.error || 'No se pudo registrar el banco.');
      return;
    }
    setBankId(result.bank.id);
    setAddingBank(false);
    setNewBankName('');
    setError('');
  };
  const amountCents = Math.max(0, toCents(amount));
  const amountValue = fromCents(amountCents);
  const rateValue = Math.max(0, roundMoney(rate));
  const validRate = toCents(rate) > 0;
  const valueUsd = validRate ? roundMoney(amountValue / rateValue) : 0;

  const allocatedCents = split
    ? rows.reduce((sum, row) => sum + Math.max(0, toCents(row.amount)), 0)
    : 0;
  const remainingCents = amountCents - allocatedCents;
  const remainingAbs = fromCents(Math.abs(remainingCents));
  const isOver = remainingCents < 0;
  const allRowsPositive = rows.length > 0 && rows.every((row) => toCents(row.amount) > 0);
  const isExact = amountCents > 0 && split && remainingCents === 0 && allRowsPositive;

  const usedBucketIds = useMemo(() => new Set(rows.map((row) => row.bucketId)), [rows]);
  const nextFreeBucket = buckets.find((bucket) => !usedBucketIds.has(bucket.id)) ?? null;
  const canAddRow = Boolean(nextFreeBucket) && rows.length > 0;

  // Tasa BCV histórica cuando la fecha del ingreso es anterior a hoy.
  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date === today) return undefined;
    let cancelled = false;
    ratesService
      .getRatesForDay(date)
      .then((day) => {
        if (cancelled) return;
        const value = Number(day?.bcv);
        if (Number.isFinite(value) && value > 0) {
          if (!rateTouchedRef.current) setRate(roundMoney(value));
          setRateStatus('ok');
        } else {
          setRateStatus('error');
        }
      })
      .catch(() => {
        if (!cancelled) setRateStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [date, today]);

  const changeAmount = (next) => {
    setAmount(next);
    setError('');
    if (autoFill && rows.length === 1) {
      setRows((prev) =>
        prev.length === 1 ? [{ ...prev[0], amount: Math.max(0, Number(next) || 0) }] : prev,
      );
    }
  };

  const updateRow = (key, patch) => {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
    setError('');
  };

  const toggleSplit = (next) => {
    setSplit(next);
    setError('');
    if (!next || !buckets.length) return;
    if (!rows.length) {
      setAutoFill(true);
      setRows([{ key: 'alloc-0', bucketId: buckets[0].id, amount: amountValue }]);
      return;
    }
    if (rows.length === 1 && toCents(rows[0].amount) === 0) {
      setAutoFill(true);
      setRows([{ ...rows[0], amount: amountValue }]);
    }
  };

  const addRow = () => {
    if (!canAddRow || !nextFreeBucket) return;
    setAutoFill(false);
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
    setAutoFill(true);
    updateRow(rows[0].key, { amount: amountValue });
  };

  const useCurrentRate = () => {
    rateTouchedRef.current = true;
    setRate(currentBcv);
    setError('');
  };

  const submit = () => {
    setError('');
    if (!selectedBank) {
      setError('Selecciona el banco donde ingresaste el dinero.');
      return;
    }
    if (amountCents <= 0) {
      setError('Escribe un monto mayor a 0 Bs.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Indica una fecha válida.');
      return;
    }
    if (toCents(rate) <= 0) {
      setError('Indica la tasa BCV del ingreso.');
      return;
    }

    let allocations = [];
    if (split) {
      if (!rows.length) {
        setError('Elige una subdivisión para repartir el ingreso.');
        return;
      }
      if (!allRowsPositive) {
        setError('Cada subdivisión del reparto debe tener un monto mayor a 0 Bs.');
        return;
      }
      if (isOver) {
        setError(`El reparto excede el ingreso en ${fmtNum(fromCents(-remainingCents))} Bs.`);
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
      if (remainingCents > 0) {
        allocations.push({
          bucketId: GENERAL_BUCKET_ID,
          amount: fromCents(remainingCents),
        });
      }
    }

    const result = addBsIncome({
      bankId: selectedBank.id,
      amount: amountValue,
      bcvRate: rateValue,
      date,
      note,
      allocations,
    });
    if (!result.ok) {
      setError(result.error || 'No se pudo registrar el ingreso.');
      return;
    }
    onSaved?.(`Ingreso registrado en ${selectedBank.name}`);
    onClose?.();
  };

  const remainderLabel =
    amountCents <= 0 && remainingCents === 0
      ? 'Escribe el monto para repartirlo'
      : isOver
        ? 'Excede el ingreso por'
        : isExact
          ? 'Reparto completo'
          : 'Queda sin subdividir';

  const rateHint =
    rateStatus === 'loading'
      ? 'Buscando la tasa BCV de esa fecha…'
      : rateStatus === 'ok'
        ? `Tasa BCV histórica del ${date}`
        : rateStatus === 'error'
          ? 'No se encontró la tasa BCV de ese día; usa la actual o edítala.'
          : date === today
            ? 'Tasa BCV actual'
            : '';

  return (
    <Modal
      title="Registrar ingreso en Bs"
      badge="Cartera Bs"
      className="wallet-sheet"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn--soft btn--block" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn--primary btn--block" onClick={submit}>
            Guardar ingreso
          </button>
        </>
      }
    >
      {/* 1. Banco */}
      <div className="field">
        <label className="field__label" htmlFor="bs-income-bank">
          Banco donde ingresaste el dinero
        </label>
        {banks.length ? (
          <select
            id="bs-income-bank"
            className="input"
            value={bankId}
            onChange={(e) => {
              setBankId(e.target.value);
              setError('');
            }}
          >
            <option value="">Selecciona un banco</option>
            <optgroup label="Mis bancos">
              {banks.map((bank) => (
                <option key={bank.id} value={bank.id}>
                  {bank.name}
                </option>
              ))}
            </optgroup>
          </select>
        ) : (
          <p className="bs-bank-empty-hint">
            Aún no tienes bancos registrados. Toca uno de los más usados o registra el tuyo.
          </p>
        )}

        <div className="bs-bank-quick" role="group" aria-label="Bancos más usados">
          {FEATURED_BANKS.map((bank) => {
            const registered = banks.some((entry) => entry.id === bank.id);
            const active = bankId === bank.id;
            return (
              <button
                key={bank.id}
                type="button"
                className={`bs-bank-quick__btn${active ? ' is-active' : ''}`}
                aria-pressed={active}
                title={registered ? `Usar ${bank.name}` : `Registrar ${bank.name}`}
                onClick={() => chooseCatalogBank(bank.id)}
              >
                <BankLogo bank={bank} size="xs" />
                <span>{bank.short}</span>
                {!registered ? <Icon name="add" size={13} /> : null}
              </button>
            );
          })}
          <button
            type="button"
            className={`bs-bank-quick__btn bs-bank-quick__btn--custom${addingBank ? ' is-active' : ''}`}
            aria-expanded={addingBank}
            onClick={() => {
              setAddingBank((prev) => !prev);
              setError('');
            }}
          >
            <Icon name="add" size={14} />
            <span>Otro banco</span>
          </button>
        </div>

        {addingBank ? (
          <div className="bs-bank-register">
            <label className="field__label" htmlFor="bs-income-new-bank">
              Nombre del banco a registrar
            </label>
            <div className="bs-bank-register__row">
              <input
                id="bs-income-new-bank"
                className="input"
                value={newBankName}
                maxLength={48}
                placeholder="Ej. Bancaribe, Mi banco…"
                onChange={(e) => {
                  setNewBankName(e.target.value);
                  setError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    registerCustomBank();
                  }
                }}
              />
              <button
                type="button"
                className="btn btn--soft"
                onClick={registerCustomBank}
                disabled={!newBankName.trim()}
              >
                Registrar
              </button>
            </div>
          </div>
        ) : null}

        {selectedBank ? (
          <div className="bs-bank-picked">
            <BankLogo bank={selectedBank} size="sm" />
            <div className="bs-bank-picked__text">
              <strong>{selectedBank.name}</strong>
              <small>{bankSubtitle(selectedBank)}</small>
            </div>
          </div>
        ) : null}
      </div>

      {/* 2. Monto y fecha */}
      <div className="modal-row">
        <div className="field" style={{ flex: '1 1 190px' }}>
          <label className="field__label" htmlFor="bs-income-amount">
            Monto en bolívares
          </label>
          <NumInput
            id="bs-income-amount"
            value={amount}
            onChange={changeAmount}
            unit="Bs"
            placeholder="0,00"
            autoFocus
          />
        </div>
        <div className="field" style={{ flex: '1 1 150px' }}>
          <label className="field__label" htmlFor="bs-income-date">
            Fecha
          </label>
          <input
            id="bs-income-date"
            type="date"
            className="input"
            value={date}
            onChange={(e) => {
              const nextDate = e.target.value;
              const validDate = /^\d{4}-\d{2}-\d{2}$/.test(nextDate);
              setDate(nextDate);
              rateTouchedRef.current = false;
              setError('');
              setRateStatus(validDate && nextDate !== today ? 'loading' : '');
              if (nextDate === today) setRate(currentBcv);
            }}
          />
        </div>
      </div>

      {/* 3. Tasa BCV del ingreso */}
      <div className="field">
        <div className="field__top">
          <label className="field__label" htmlFor="bs-income-rate">
            Tasa BCV del día del ingreso
          </label>
          <button
            type="button"
            className="wallet-inline-link"
            onClick={useCurrentRate}
            disabled={!(currentBcv > 0)}
          >
            Usar tasa actual
          </button>
        </div>
        <NumInput
          id="bs-income-rate"
          value={rate}
          onChange={(next) => {
            rateTouchedRef.current = true;
            setRate(next);
            setError('');
          }}
          unit="Bs/USD"
          placeholder="0,00"
        />
        {rateHint ? <span className="bs-rate-hint">{rateHint}</span> : null}
        {amountCents > 0 && validRate ? (
          <span className="bs-rate-conversion num">
            Con esa tasa, {fmtNum(amountValue)} Bs equivalen a {fmtNum(valueUsd)} $ (BCV).
            Si el BCV sube, ese valor se pierde con los días.
          </span>
        ) : null}
      </div>

      {/* 4. Reparto opcional entre subdivisiones */}
      {buckets.length ? (
        <div className="wallet-split-option">
          <div className="wallet-split-option__text">
            <span className="field__label">Repartir en subdivisiones</span>
            <small>
              {split
                ? 'Asigna montos a las subdivisiones que quieras. El resto queda en el saldo general del banco.'
                : 'Opcional. Si no repartes, todo queda en el saldo general de este banco.'}
            </small>
          </div>
          <span className="view-switch">
            <input
              id="bs-income-split"
              type="checkbox"
              checked={split}
              onChange={(e) => toggleSplit(e.target.checked)}
              aria-label="Repartir en subdivisiones"
            />
            <span className="view-switch__track" aria-hidden="true">
              <span className="view-switch__thumb" />
            </span>
          </span>
        </div>
      ) : null}

      {split && buckets.length ? (
        <div className="wallet-split">
          <div className="wallet-split__head">
            <span className="field__label">Subdivisiones</span>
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
            <span>Monto en Bs</span>
            <span />
          </div>

          <div className="wallet-split__rows">
            {rows.map((row, index) => {
              const usedElsewhere = new Set(
                rows.filter((entry) => entry.key !== row.key).map((entry) => entry.bucketId),
              );
              const rowBucket = buckets.find((bucket) => bucket.id === row.bucketId);
              const bucketName = rowBucket?.name ?? 'Subdivisión';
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
                        setAutoFill(false);
                        updateRow(row.key, { amount: next });
                      }}
                      unit="Bs"
                      placeholder="0,00"
                      aria-label={`Monto para ${bucketName}`}
                    />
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
                {fmtNum(remainingAbs)} Bs
              </strong>
            </div>
            {rows.length === 1 && !isOver && Math.abs(remainingCents) > 0 ? (
              <div className="wallet-split__remainder-bottom">
                <button type="button" className="wallet-inline-link" onClick={fillSingleRow}>
                  Asignar todo
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="wallet-general-note">
          <Icon name="wallet" size={18} />
          <span>
            {buckets.length
              ? 'El ingreso completo se guardará en el saldo general de este banco. Podrás subdividirlo después.'
              : 'Se guardará en el saldo general de este banco. Puedes crear subdivisiones en Cartera Bs y repartirlo después.'}
          </span>
        </div>
      )}

      {/* 5. Nota */}
      <div className="field">
        <label className="field__label" htmlFor="bs-income-note">
          Nota (opcional)
        </label>
        <input
          id="bs-income-note"
          className="input"
          value={note}
          maxLength={240}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ej. Pago de cliente, sueldo, venta…"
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
