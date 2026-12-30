import { useMemo, useState } from 'react';
import Modal from '../Modal';
import NumInput from '../NumInput';
import { getFundedBsAccounts } from './bsAccounts';
import { useApp } from '../../context/AppContext';
import { dayKey, fmtNum } from '../../utils/format';
import { bsToUsdt } from '../../utils/bsWallet';
import { roundMoney, toCents } from '../../utils/wallet';

/**
 * Convierte bolívares de un banco a USDT: descuenta los Bs de la Cartera Bs
 * y registra el ingreso equivalente en la Cartera USDT (método Binance),
 * mostrando cuántos Bs se usaron y cuántos USDT se recibieron.
 */
export default function BsConvertModal({
  initialBankId = '',
  initialBucketId = '',
  onClose,
  onSaved,
}) {
  const { bsWallet, rates, addBsConvert } = useApp();
  const fundedAccounts = useMemo(() => getFundedBsAccounts(bsWallet), [bsWallet]);
  const initialSource =
    fundedAccounts.find(
      (account) => account.bankId === initialBankId && account.bucketId === initialBucketId,
    ) ??
    fundedAccounts.find((account) => account.bankId === initialBankId) ??
    fundedAccounts[0] ??
    null;

  const currentUsdtRate = roundMoney(rates?.usdt || 0);
  const [sourceKey, setSourceKey] = useState(initialSource?.key ?? '');
  const [amount, setAmount] = useState(0);
  const [rate, setRate] = useState(() => currentUsdtRate);
  const [date, setDate] = useState(() => dayKey());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const sourceAccount =
    fundedAccounts.find((account) => account.key === sourceKey) ?? fundedAccounts[0] ?? null;
  const available = sourceAccount?.balance ?? 0;
  const amountCents = Math.max(0, toCents(amount));
  const amountValue = amountCents / 100;
  const rateValue = Math.max(0, roundMoney(rate));
  const usdtAmount = bsToUsdt(amountValue, rateValue);

  const fillAvailable = () => {
    setAmount(roundMoney(available));
    setError('');
  };

  const submit = () => {
    setError('');
    if (!sourceAccount) {
      setError('Selecciona una cuenta válida.');
      return;
    }
    if (amountCents <= 0) {
      setError('El monto en Bs debe ser mayor a 0.');
      return;
    }
    if (amountCents > toCents(available)) {
      setError('El monto supera el saldo disponible.');
      return;
    }
    if (toCents(rate) <= 0) {
      setError('Indica la tasa de conversión (Bs por USDT).');
      return;
    }
    if (toCents(usdtAmount) <= 0) {
      setError('El monto en Bs es muy bajo para la tasa indicada.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Indica una fecha válida.');
      return;
    }
    const result = addBsConvert({
      bankId: sourceAccount.bankId,
      bucketId: sourceAccount.bucketId,
      amountBs: amountValue,
      usdtAmount,
      rate: rateValue,
      date,
      note,
    });
    if (!result.ok) {
      setError(result.error || 'No se pudo registrar la conversión.');
      return;
    }
    onSaved?.(
      `Conversión registrada: ${fmtNum(amountValue)} Bs → ${fmtNum(usdtAmount)} USDT`,
    );
    onClose?.();
  };

  return (
    <Modal
      title="Convertir Bs a USDT"
      badge="Conversión"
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
            disabled={!sourceAccount}
          >
            Convertir a USDT
          </button>
        </>
      }
    >
      {sourceAccount ? (
        <>
          <div className="field">
            <label className="field__label" htmlFor="bs-convert-source">
              Desde
            </label>
            <select
              id="bs-convert-source"
              className="input"
              value={sourceAccount.key}
              onChange={(e) => {
                setSourceKey(e.target.value);
                setError('');
              }}
            >
              {fundedAccounts.map((account) => (
                <option key={account.key} value={account.key}>
                  {account.label} · {fmtNum(account.balance)} Bs
                </option>
              ))}
            </select>
          </div>

          <div className="wallet-move-available">
            <span className="wallet-move-available__label">
              Saldo disponible en {sourceAccount.label}
            </span>
            <div className="bs-quick-available num">
              {fmtNum(available)} Bs
              <span>
                ≈ {fmtNum(Number(rates?.bcv) > 0 ? available / Number(rates.bcv) : 0)} $ (BCV)
              </span>
            </div>
          </div>

          <div className="modal-row">
            <div className="field" style={{ flex: '1 1 190px' }}>
              <div className="field__top">
                <label className="field__label" htmlFor="bs-convert-amount">
                  Monto a convertir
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
                id="bs-convert-amount"
                value={amount}
                onChange={(next) => {
                  setAmount(next);
                  setError('');
                }}
                unit="Bs"
                placeholder="0,00"
                autoFocus
              />
            </div>
            <div className="field" style={{ flex: '1 1 150px' }}>
              <label className="field__label" htmlFor="bs-convert-date">
                Fecha
              </label>
              <input
                id="bs-convert-date"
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

          <div className="field">
            <div className="field__top">
              <label className="field__label" htmlFor="bs-convert-rate">
                Tasa de conversión (Bs por USDT)
              </label>
              <button
                type="button"
                className="wallet-inline-link"
                onClick={() => {
                  setRate(currentUsdtRate);
                  setError('');
                }}
                disabled={!(currentUsdtRate > 0)}
              >
                Usar tasa actual
              </button>
            </div>
            <NumInput
              id="bs-convert-rate"
              value={rate}
              onChange={(next) => {
                setRate(next);
                setError('');
              }}
              unit="Bs/USDT"
              placeholder="0,00"
            />
          </div>

          <div className="bs-convert-preview">
            <div className="bs-convert-preview__flow">
              <div className="bs-convert-preview__side">
                <small>Entregas en Bs</small>
                <strong className="num">{fmtNum(amountValue)} Bs</strong>
              </div>
              <span className="bs-convert-preview__arrow" aria-hidden="true">
                →
              </span>
              <div className="bs-convert-preview__side bs-convert-preview__side--usdt">
                <small>Recibes en USDT</small>
                <strong className="num">{fmtNum(usdtAmount)} USDT</strong>
              </div>
            </div>
            <p className="bs-convert-preview__hint num">
              {rateValue > 0
                ? `1 USDT = ${fmtNum(rateValue)} Bs · `
                : 'Indica la tasa para calcular el USDT · '}
              Se guarda en Cartera USDT · Binance (saldo general).
            </p>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="bs-convert-note">
              Nota (opcional)
            </label>
            <input
              id="bs-convert-note"
              className="input"
              value={note}
              maxLength={240}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Paso a Binance P2P"
            />
          </div>

          {error ? (
            <p className="wallet-form-error" role="alert">
              {error}
            </p>
          ) : null}
        </>
      ) : (
        <div className="wallet-empty">
          <div className="wallet-empty__icon" aria-hidden="true">
            <span className="bs-empty-mark">Bs</span>
          </div>
          <div>
            <strong>No hay saldo en bolívares</strong>
            <p>Registra primero un ingreso en Cartera Bs para poder convertir a USDT.</p>
          </div>
        </div>
      )}
    </Modal>
  );
}
