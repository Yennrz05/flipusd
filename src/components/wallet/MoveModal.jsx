import { useMemo, useState } from 'react';
import Modal from '../Modal';
import NumInput from '../NumInput';
import { useApp } from '../../context/AppContext';
import { dayKey, fmtNum } from '../../utils/format';
import { getWalletSummary, roundMoney, toCents } from '../../utils/wallet';
import { WalletAmount, WalletEquivalents } from './WalletAmount';

/**
 * Transferencia entre subdivisiones (no cambia el total) o retiro/egreso
 * desde una subdivisión específica.
 */
export default function MoveModal({ mode = 'transfer', initialBucketId = null, onClose, onSaved }) {
  const { wallet, rates, addWalletTransfer, addWalletWithdraw } = useApp();
  const isTransfer = mode === 'transfer';
  const summary = useMemo(() => getWalletSummary(wallet), [wallet]);

  const fundedBuckets = useMemo(
    () => wallet.buckets.filter((bucket) => toCents(summary.balances[bucket.id] ?? 0) > 0),
    [wallet.buckets, summary],
  );
  const initialSource =
    initialBucketId && fundedBuckets.some((bucket) => bucket.id === initialBucketId)
      ? initialBucketId
      : (fundedBuckets[0]?.id ?? '');

  const [sourceId, setSourceId] = useState(initialSource);
  const [targetId, setTargetId] = useState(
    () => wallet.buckets.find((bucket) => bucket.id !== initialSource)?.id ?? '',
  );
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState(() => dayKey());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const usdtRate = Number(rates?.usdt) || 0;
  const bcvRate = Number(rates?.bcv) || 0;
  const sourceBucket = wallet.buckets.find((bucket) => bucket.id === sourceId) ?? null;
  const targetOptions = wallet.buckets.filter((bucket) => bucket.id !== sourceId);
  const targetBucket = targetOptions.find((bucket) => bucket.id === targetId) ?? null;
  const available = sourceBucket ? Math.max(0, summary.balances[sourceBucket.id] ?? 0) : 0;
  const amountCents = Math.max(0, toCents(amount));
  const amountValue = amountCents / 100;

  const changeSource = (nextId) => {
    setSourceId(nextId);
    setError('');
    if (nextId === targetId) {
      const alternative = wallet.buckets.find((bucket) => bucket.id !== nextId);
      setTargetId(alternative?.id ?? '');
    }
  };

  const fillAvailable = () => {
    setAmount(roundMoney(available));
    setError('');
  };

  const submit = () => {
    setError('');
    if (!sourceBucket) {
      setError('Selecciona una subdivisión válida.');
      return;
    }
    if (isTransfer && (!targetBucket || targetBucket.id === sourceBucket.id)) {
      setError('Elige una subdivisión de destino distinta.');
      return;
    }
    if (amountCents <= 0) {
      setError('El monto debe ser mayor a 0 USDT.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Indica una fecha válida.');
      return;
    }
    if (amountCents > toCents(available)) {
      setError('El monto supera el saldo disponible en esta subdivisión.');
      return;
    }

    const result = isTransfer
      ? addWalletTransfer({
          amount: amountValue,
          fromBucketId: sourceBucket.id,
          toBucketId: targetBucket.id,
          date,
          note,
        })
      : addWalletWithdraw({
          amount: amountValue,
          bucketId: sourceBucket.id,
          date,
          note,
        });
    if (!result.ok) {
      setError(result.error || 'No se pudo guardar el movimiento.');
      return;
    }
    onSaved?.(isTransfer ? 'Transferencia registrada' : 'Retiro registrado');
    onClose?.();
  };

  return (
    <Modal
      title={isTransfer ? 'Transferir entre subdivisiones' : 'Registrar retiro'}
      badge={isTransfer ? 'Transferencia' : 'Retiro'}
      className="wallet-sheet wallet-sheet--move"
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
            disabled={!sourceBucket || (isTransfer && !targetBucket)}
          >
            {isTransfer ? 'Transferir' : 'Registrar retiro'}
          </button>
        </>
      }
    >
      <div className="field">
        <label className="field__label" htmlFor="wallet-move-source">
          {isTransfer ? 'Desde' : 'Subdivisión'}
        </label>
        <select
          id="wallet-move-source"
          className="input"
          value={sourceId}
          onChange={(e) => changeSource(e.target.value)}
        >
          {fundedBuckets.map((bucket) => (
            <option key={bucket.id} value={bucket.id}>
              {bucket.name}
            </option>
          ))}
        </select>
      </div>

      {isTransfer ? (
        <div className="field">
          <label className="field__label" htmlFor="wallet-move-target">
            Hacia
          </label>
          <select
            id="wallet-move-target"
            className="input"
            value={targetBucket?.id ?? ''}
            onChange={(e) => {
              setTargetId(e.target.value);
              setError('');
            }}
          >
            {targetOptions.map((bucket) => (
              <option key={bucket.id} value={bucket.id}>
                {bucket.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {sourceBucket ? (
        <div className="wallet-move-available">
          <span className="wallet-move-available__label">
            Saldo disponible en {sourceBucket.name}
          </span>
          <WalletAmount amount={available} rates={rates} size="sm" />
        </div>
      ) : null}

      <div className="modal-row">
        <div className="field" style={{ flex: '1 1 190px' }}>
          <div className="field__top">
            <label className="field__label" htmlFor="wallet-move-amount">
              {isTransfer ? 'Monto a transferir' : 'Monto a retirar'}
            </label>
            <button
              type="button"
              className="wallet-inline-link"
              onClick={fillAvailable}
              disabled={toCents(available) <= 0}
            >
              Usar todo
            </button>
          </div>
          <NumInput
            id="wallet-move-amount"
            value={amount}
            onChange={(next) => {
              setAmount(next);
              setError('');
            }}
            unit="USDT"
            placeholder="0,00"
            autoFocus
          />
        </div>
        <div className="field" style={{ flex: '1 1 150px' }}>
          <label className="field__label" htmlFor="wallet-move-date">
            Fecha
          </label>
          <input
            id="wallet-move-date"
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

      <div className="wallet-preview">
        <div className="wallet-preview__head">
          <span className="wallet-preview__label">
            {isTransfer ? 'Monto de la transferencia' : 'Monto del retiro'}
          </span>
          <span className="wallet-preview__usdt num">{fmtNum(amountValue)} USDT</span>
        </div>
        <WalletEquivalents amount={amountValue} rates={rates} variant="tiles" />
        <p className="wallet-preview__hint num">
          Con las tasas actuales: 1 USDT = {fmtNum(usdtRate)} Bs (USDT) · 1 USD = {fmtNum(bcvRate)}{' '}
          Bs (BCV).
        </p>
      </div>

      <div className="field">
        <label className="field__label" htmlFor="wallet-move-note">
          Nota (opcional)
        </label>
        <input
          id="wallet-move-note"
          className="input"
          value={note}
          maxLength={240}
          onChange={(e) => setNote(e.target.value)}
          placeholder={isTransfer ? 'Ej. Mover a ahorro' : 'Ej. Retiro para gastos'}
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
