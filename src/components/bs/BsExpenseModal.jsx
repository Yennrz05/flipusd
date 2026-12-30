import { useMemo, useState } from 'react';
import Modal from '../Modal';
import NumInput from '../NumInput';
import BankLogo from './BankLogo';
import { getFundedBsAccounts } from './bsAccounts';
import { useApp } from '../../context/AppContext';
import { dayKey, fmtNum } from '../../utils/format';
import { roundMoney, toCents } from '../../utils/wallet';

/**
 * Salida rápida de dinero para gastos: monto, cuenta de origen y nota opcional.
 * Se registra con la fecha de hoy y sin más pasos.
 */
export default function BsExpenseModal({
  initialBankId = '',
  initialBucketId = '',
  onClose,
  onSaved,
}) {
  const { bsWallet, rates, addBsExpense } = useApp();
  const accounts = useMemo(() => getFundedBsAccounts(bsWallet), [bsWallet]);
  const initialAccount =
    accounts.find(
      (account) => account.bankId === initialBankId && account.bucketId === initialBucketId,
    ) ??
    accounts.find((account) => account.bankId === initialBankId) ??
    accounts[0] ??
    null;

  const [accountKey, setAccountKey] = useState(initialAccount?.key ?? '');
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const account =
    accounts.find((entry) => entry.key === accountKey) ?? accounts[0] ?? null;
  const bcvRate = Number(rates?.bcv) || 0;
  const available = account?.balance ?? 0;
  const amountCents = Math.max(0, toCents(amount));
  const amountValue = amountCents / 100;
  const excessCents = account ? amountCents - toCents(available) : 0;

  const fillAvailable = () => {
    if (!account) return;
    setAmount(roundMoney(available));
    setError('');
  };

  const submit = () => {
    setError('');
    if (!account) {
      setError('No hay saldo disponible para sacar.');
      return;
    }
    if (amountCents <= 0) {
      setError('Escribe un monto mayor a 0 Bs.');
      return;
    }
    if (amountCents > toCents(available)) {
      setError('El monto supera el saldo disponible.');
      return;
    }
    const result = addBsExpense({
      bankId: account.bankId,
      bucketId: account.bucketId,
      amount: amountValue,
      date: dayKey(),
      note,
    });
    if (!result.ok) {
      setError(result.error || 'No se pudo registrar la salida.');
      return;
    }
    onSaved?.(`Salida registrada: ${fmtNum(amountValue)} Bs`);
    onClose?.();
  };

  return (
    <Modal
      title="Sacar dinero"
      badge="Gasto"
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
            disabled={!account}
          >
            Sacar dinero
          </button>
        </>
      }
    >
      {account ? (
        <>
          <div className="bs-quick-account">
            <BankLogo bank={account.bank} size="md" />
            <div className="field" style={{ flex: 1, minWidth: 0 }}>
              <label className="field__label" htmlFor="bs-expense-account">
                ¿De dónde sale el dinero?
              </label>
              <select
                id="bs-expense-account"
                className="input"
                value={account.key}
                onChange={(e) => {
                  setAccountKey(e.target.value);
                  setError('');
                }}
              >
                {accounts.map((entry) => (
                  <option key={entry.key} value={entry.key}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="wallet-move-available">
            <span className="wallet-move-available__label">Saldo disponible</span>
            <div className="bs-quick-available num">
              {fmtNum(available)} Bs
              <span>
                ≈ {fmtNum(bcvRate > 0 ? available / bcvRate : 0)} $ (BCV)
              </span>
            </div>
          </div>

          <div className="field">
            <div className="field__top">
              <label className="field__label" htmlFor="bs-expense-amount">
                Monto a sacar
              </label>
              <button type="button" className="wallet-inline-link" onClick={fillAvailable}>
                Usar todo
              </button>
            </div>
            <NumInput
              id="bs-expense-amount"
              value={amount}
              onChange={(next) => {
                setAmount(next);
                setError('');
              }}
              unit="Bs"
              placeholder="0,00"
              autoFocus
            />
            {excessCents > 0 ? (
              <span className="bs-quick-warn num">
                Supera el saldo por {fmtNum(excessCents / 100)} Bs
              </span>
            ) : null}
          </div>

          <div className="field">
            <label className="field__label" htmlFor="bs-expense-note">
              Nota (opcional)
            </label>
            <input
              id="bs-expense-note"
              className="input"
              value={note}
              maxLength={240}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Mercado, pasaje, pago…"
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
            <p>Registra primero un ingreso en Cartera Bs para poder sacar dinero.</p>
          </div>
        </div>
      )}
    </Modal>
  );
}
