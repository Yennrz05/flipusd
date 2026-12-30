import { useMemo, useState } from 'react';
import Modal from '../Modal';
import NumInput from '../NumInput';
import { getAllBsAccounts, getFundedBsAccounts } from './bsAccounts';
import { useApp } from '../../context/AppContext';
import { dayKey, fmtNum } from '../../utils/format';
import { GENERAL_BUCKET_ID, roundMoney, toCents } from '../../utils/wallet';

/**
 * Transferencia entre cuentas de la Cartera Bs: entre subdivisiones de un
 * mismo banco o de un banco a otro. No cambia el total en bolívares.
 */
export default function BsTransferModal({
  initialBankId = '',
  initialBucketId = '',
  intent = '',
  onClose,
  onSaved,
}) {
  const { bsWallet, rates, addBsTransfer } = useApp();
  const fundedAccounts = useMemo(() => getFundedBsAccounts(bsWallet), [bsWallet]);
  const allAccounts = useMemo(() => getAllBsAccounts(bsWallet), [bsWallet]);
  const isSplit = intent === 'split';

  const sourceAccounts = useMemo(
    () =>
      isSplit
        ? fundedAccounts.filter((account) => account.bucketId === GENERAL_BUCKET_ID)
        : fundedAccounts,
    [fundedAccounts, isSplit],
  );

  const initialSource =
    sourceAccounts.find(
      (account) => account.bankId === initialBankId && account.bucketId === initialBucketId,
    ) ??
    sourceAccounts.find((account) => account.bankId === initialBankId) ??
    sourceAccounts[0] ??
    null;

  const fundedKeys = useMemo(
    () => new Set(fundedAccounts.map((account) => account.key)),
    [fundedAccounts],
  );

  const pickTarget = (sourceKey, preferredBankId = '') => {
    const candidates = allAccounts.filter(
      (account) =>
        account.key !== sourceKey &&
        (!isSplit || account.bucketId !== GENERAL_BUCKET_ID),
    );
    if (isSplit) {
      const sameBankBucket = candidates.find(
        (account) => account.bankId === (preferredBankId || initialBankId),
      );
      if (sameBankBucket) return sameBankBucket.key;
    }
    const fundedOther = candidates.find((account) => fundedKeys.has(account.key));
    return (fundedOther ?? candidates[0])?.key ?? '';
  };

  const [sourceKey, setSourceKey] = useState(initialSource?.key ?? '');
  const [targetKey, setTargetKey] = useState(() =>
    pickTarget(initialSource?.key ?? '', initialSource?.bankId ?? initialBankId),
  );
  const [amount, setAmount] = useState(0);
  const [amountMode, setAmountMode] = useState('bs'); // 'bs' | 'usd' (equivalente a tasa BCV)
  const [date, setDate] = useState(() => dayKey());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const sourceAccount =
    sourceAccounts.find((account) => account.key === sourceKey) ?? sourceAccounts[0] ?? null;
  const targetAccounts = useMemo(
    () =>
      allAccounts.filter(
        (account) =>
          account.key !== sourceAccount?.key &&
          (!isSplit || account.bucketId !== GENERAL_BUCKET_ID),
      ),
    [allAccounts, sourceAccount?.key, isSplit],
  );
  const targetAccount = targetAccounts.find((account) => account.key === targetKey) ?? null;
  const bcvRate = Number(rates?.bcv) || 0;
  const available = sourceAccount?.balance ?? 0;
  const isUsdMode = amountMode === 'usd';
  const amountBsValue = isUsdMode ? roundMoney((Number(amount) || 0) * bcvRate) : roundMoney(amount);
  const amountCents = Math.max(0, toCents(amountBsValue));
  const amountValue = amountCents / 100;
  const amountUsdValue = bcvRate > 0 ? amountValue / bcvRate : 0;

  const targetGroups = useMemo(
    () =>
      (bsWallet.banks ?? [])
        .map((bank) => ({
          bank,
          accounts: targetAccounts.filter((account) => account.bankId === bank.id),
        }))
        .filter((group) => group.accounts.length > 0),
    [bsWallet.banks, targetAccounts],
  );

  const changeSource = (nextKey) => {
    setSourceKey(nextKey);
    setError('');
    if (isSplit) {
      const nextAccount = sourceAccounts.find((account) => account.key === nextKey);
      setTargetKey(pickTarget(nextKey, nextAccount?.bankId ?? ''));
    } else if (nextKey === targetKey) {
      const alt = allAccounts.find((account) => account.key !== nextKey);
      setTargetKey(alt?.key ?? '');
    }
  };

  const fillAvailable = () => {
    if (isUsdMode) {
      let usd = bcvRate > 0 ? Math.floor((available / bcvRate) * 100) / 100 : 0;
      if (usd > 0 && toCents(roundMoney(usd * bcvRate)) > toCents(available)) {
        usd = Math.max(0, roundMoney(usd - 0.01));
      }
      setAmount(usd);
    } else {
      setAmount(roundMoney(available));
    }
    setError('');
  };

  const switchAmountMode = (nextMode) => {
    if (nextMode === amountMode) return;
    const currentBs = amountValue;
    if (nextMode === 'usd') {
      setAmount(bcvRate > 0 ? roundMoney(currentBs / bcvRate) : 0);
    } else {
      setAmount(roundMoney(currentBs));
    }
    setAmountMode(nextMode);
    setError('');
  };

  const submit = () => {
    setError('');
    if (!sourceAccount) {
      setError('Selecciona una cuenta de origen válida.');
      return;
    }
    if (!targetAccount || targetAccount.key === sourceAccount.key) {
      setError('Elige un destino distinto.');
      return;
    }
    if (isUsdMode && !(bcvRate > 0)) {
      setError('No hay tasa BCV disponible para convertir el monto en dólares.');
      return;
    }
    if (amountCents <= 0) {
      setError(isUsdMode ? 'El monto en dólares debe ser mayor a 0.' : 'El monto debe ser mayor a 0 Bs.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Indica una fecha válida.');
      return;
    }
    if (amountCents > toCents(available)) {
      setError('El monto supera el saldo disponible.');
      return;
    }
    const result = addBsTransfer({
      fromBankId: sourceAccount.bankId,
      fromBucketId: sourceAccount.bucketId,
      toBankId: targetAccount.bankId,
      toBucketId: targetAccount.bucketId,
      amount: amountValue,
      date,
      note,
    });
    if (!result.ok) {
      setError(result.error || 'No se pudo guardar la transferencia.');
      return;
    }
    onSaved?.(isSplit ? 'Saldo subdividido' : 'Transferencia registrada');
    onClose?.();
  };

  return (
    <Modal
      title={isSplit ? 'Subdividir saldo general' : 'Transferir saldo en Bs'}
      badge={isSplit ? 'Subdivisión' : 'Transferencia'}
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
            disabled={!sourceAccount || !targetAccount}
          >
            {isSplit ? 'Subdividir' : 'Transferir'}
          </button>
        </>
      }
    >
      <div className="field">
        <label className="field__label" htmlFor="bs-transfer-source">
          {isSplit ? 'Saldo general de origen' : 'Desde'}
        </label>
        <select
          id="bs-transfer-source"
          className="input"
          value={sourceAccount?.key ?? ''}
          onChange={(e) => changeSource(e.target.value)}
        >
          {sourceAccounts.map((account) => (
            <option key={account.key} value={account.key}>
              {account.label} · {fmtNum(account.balance)} Bs
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label className="field__label" htmlFor="bs-transfer-target">
          {isSplit ? 'A la subdivisión' : 'Hacia'}
        </label>
        <select
          id="bs-transfer-target"
          className="input"
          value={targetAccount?.key ?? ''}
          onChange={(e) => {
            setTargetKey(e.target.value);
            setError('');
          }}
        >
          {targetGroups.map((group) => (
            <optgroup key={group.bank.id} label={group.bank.name}>
              {group.accounts.map((account) => (
                <option key={account.key} value={account.key}>
                  {account.bucket.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      {sourceAccount ? (
        <div className="wallet-move-available">
          <span className="wallet-move-available__label">
            Saldo disponible en {sourceAccount.label}
          </span>
          <div className="bs-quick-available num">
            {fmtNum(available)} Bs
            <span>≈ {fmtNum(bcvRate > 0 ? available / bcvRate : 0)} $ (BCV)</span>
          </div>
        </div>
      ) : null}

      <div className="modal-row">
        <div className="field" style={{ flex: '1 1 190px' }}>
          <div className="field__top">
            <label className="field__label" htmlFor="bs-transfer-amount">
              {isSplit ? 'Monto a subdividir' : 'Monto a transferir'}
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
          <div className="bs-amount-mode" role="group" aria-label="Moneda del monto">
            <button
              type="button"
              className={`bs-amount-mode__btn${!isUsdMode ? ' is-active' : ''}`}
              aria-pressed={!isUsdMode}
              onClick={() => switchAmountMode('bs')}
            >
              En Bs
            </button>
            <button
              type="button"
              className={`bs-amount-mode__btn${isUsdMode ? ' is-active' : ''}`}
              aria-pressed={isUsdMode}
              onClick={() => switchAmountMode('usd')}
            >
              En $ (BCV)
            </button>
            {bcvRate > 0 ? (
              <span className="bs-amount-mode__rate num">1 $ = {fmtNum(bcvRate)} Bs</span>
            ) : null}
          </div>
          <NumInput
            id="bs-transfer-amount"
            value={amount}
            onChange={(next) => {
              setAmount(next);
              setError('');
            }}
            unit={isUsdMode ? '$' : 'Bs'}
            placeholder="0,00"
            autoFocus
          />
          {isUsdMode && bcvRate > 0 && amountCents > 0 ? (
            <span className="bs-rate-hint num">
              Equivale a {fmtNum(amountValue)} Bs a la tasa BCV de hoy.
            </span>
          ) : null}
        </div>
        <div className="field" style={{ flex: '1 1 150px' }}>
          <label className="field__label" htmlFor="bs-transfer-date">
            Fecha
          </label>
          <input
            id="bs-transfer-date"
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

      <div className="bs-convert-preview">
        <div className="bs-convert-preview__route">
          <span>
            <small>Desde</small>
            <strong>{sourceAccount?.label ?? '—'}</strong>
          </span>
          <span className="bs-convert-preview__arrow" aria-hidden="true">
            →
          </span>
          <span>
            <small>Hacia</small>
            <strong>{targetAccount?.label ?? '—'}</strong>
          </span>
        </div>
        <div className="bs-convert-preview__amount num">
          {isUsdMode && amountCents > 0 ? (
            <>
              $ {fmtNum(amountUsdValue)}
              <span>= {fmtNum(amountValue)} Bs (BCV)</span>
            </>
          ) : (
            <>
              {fmtNum(amountValue)} Bs
              <span>≈ {fmtNum(amountUsdValue)} $ (BCV)</span>
            </>
          )}
        </div>
      </div>

      <div className="field">
        <label className="field__label" htmlFor="bs-transfer-note">
          Nota (opcional)
        </label>
        <input
          id="bs-transfer-note"
          className="input"
          value={note}
          maxLength={240}
          onChange={(e) => setNote(e.target.value)}
          placeholder={isSplit ? 'Ej. Mover a ahorro' : 'Ej. Pasar a otro banco'}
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
