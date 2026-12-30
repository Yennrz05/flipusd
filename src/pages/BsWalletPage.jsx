import { useMemo, useState } from 'react';
import Icon from '../components/Icon';
import BankLogo from '../components/bs/BankLogo';
import BsIncomeModal from '../components/bs/BsIncomeModal';
import BsExpenseModal from '../components/bs/BsExpenseModal';
import BsTransferModal from '../components/bs/BsTransferModal';
import BsConvertModal from '../components/bs/BsConvertModal';
import { getFundedBsAccounts } from '../components/bs/bsAccounts';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { FEATURED_BANKS, bankSubtitle, bankTypeLabel, getBank } from '../data/banks';
import { dayKey, fmtDateFull, fmtNum } from '../utils/format';
import {
  bsBucketHasReferences,
  bsDaysBetween,
  bsWalletHasNegativeBalance,
  formatBsAge,
  getBsBuckets,
  getBsSummary,
  getBsValuation,
  sortBsMovements,
} from '../utils/bsWallet';
import { GENERAL_BUCKET_ID, toCents } from '../utils/wallet';

const BS_KIND_META = {
  income: { label: 'Ingreso', icon: 'download' },
  expense: { label: 'Gasto', icon: 'upload' },
  transfer: { label: 'Transferencia', icon: 'exchange' },
  convert: { label: 'Conversión a USDT', icon: 'exchange' },
};

const BS_TABS = [
  { id: 'saldos', label: 'Saldos', icon: 'wallet', controls: 'bs-panel-saldos' },
  { id: 'subdivisiones', label: 'Subdivisiones', icon: 'split', controls: 'bs-panel-subdivisiones' },
  { id: 'movimientos', label: 'Movimientos', icon: 'receipt', controls: 'bs-panel-movimientos' },
  { id: 'bancos', label: 'Bancos', icon: 'bank', controls: 'bs-panel-bancos' },
];

function ageText(days) {
  const label = formatBsAge(days);
  return label === 'Hoy' ? 'Hoy' : `Hace ${label.toLowerCase()}`;
}

function bucketNameOf(buckets, bucketId) {
  if (!bucketId) return '—';
  return buckets.find((bucket) => bucket.id === bucketId)?.name ?? 'Subdivisión';
}

/**
 * Cartera Bs: saldo en bolívares por banco (saldo general o subdivisiones),
 * pérdida de valor por devaluación del BCV desde cada ingreso, salida rápida
 * de dinero para gastos, transferencias y conversión a USDT (Cartera USDT).
 */
export default function BsWalletPage({ showToast }) {
  const dialog = useDialog();
  const {
    rates,
    bsWallet,
    addBsBank,
    removeBsBank,
    addBsBucket,
    renameBsBucket,
    deleteBsBucket,
    removeBsMovement,
  } = useApp();

  const [incomeBank, setIncomeBank] = useState(null); // null cerrado; '' o bankId abierto
  const [action, setAction] = useState(null); // { type, bankId, bucketId, intent }
  const [section, setSection] = useState('saldos');

  const today = dayKey();
  const bcvRate = Number(rates?.bcv) || 0;
  const usdtRate = Number(rates?.usdt) || 0;

  const summary = useMemo(() => getBsSummary(bsWallet), [bsWallet]);
  const valuation = useMemo(
    () => getBsValuation(bsWallet, bcvRate, today),
    [bsWallet, bcvRate, today],
  );
  const movements = useMemo(() => sortBsMovements(bsWallet.movements), [bsWallet.movements]);
  const buckets = useMemo(() => getBsBuckets(bsWallet), [bsWallet]);
  const banks = bsWallet.banks ?? [];
  const fundedAccounts = useMemo(() => getFundedBsAccounts(bsWallet), [bsWallet]);

  const total = summary.total;
  const usdValue = bcvRate > 0 ? total / bcvRate : 0;
  const usdtValue = usdtRate > 0 ? total / usdtRate : 0;
  const totalLossUsd = valuation.lossUsd;
  const hasLoss = total > 0 && totalLossUsd > 0.005;
  const hasGain = total > 0 && totalLossUsd < -0.005;
  const oldestDays = Math.max(
    0,
    ...Object.values(valuation.byIncome).map((entry) => entry.ageDays || 0),
  );

  const fundedBankIds = useMemo(() => {
    const ids = [];
    for (const [bankId, amounts] of Object.entries(summary.balances)) {
      const bankTotalCents = Object.values(amounts).reduce(
        (sum, value) => sum + toCents(value),
        0,
      );
      if (bankTotalCents > 0) ids.push(bankId);
    }
    return ids.sort((a, b) => (summary.bankTotals[b] ?? 0) - (summary.bankTotals[a] ?? 0));
  }, [summary]);

  const canSpend = fundedAccounts.length > 0;
  const firstAccount = fundedAccounts[0] ?? null;
  const generalAccounts = useMemo(
    () => fundedAccounts.filter((account) => account.bucketId === GENERAL_BUCKET_ID),
    [fundedAccounts],
  );
  const generalTotal = useMemo(
    () => generalAccounts.reduce((sum, account) => sum + account.balance, 0),
    [generalAccounts],
  );
  const tabCounts = {
    saldos: fundedBankIds.length,
    subdivisiones: bsWallet.buckets.length,
    movimientos: movements.length,
    bancos: banks.length,
  };

  const registerIncomeBank = (bank) => {
    const result = addBsBank({ bankId: bank.id });
    if (!result.ok) {
      showToast?.(result.error);
      return;
    }
    if (!result.existing) showToast?.(`${result.bank.name} agregado a tus bancos`);
    setIncomeBank(result.bank.id);
  };

  const registerCustomBank = async () => {
    const value = await dialog.prompt({
      title: 'Registrar banco',
      label: 'Nombre del banco (ej. Bancaribe, Mi banco)',
      defaultValue: '',
      confirmLabel: 'Registrar',
    });
    if (value == null) return;
    const result = addBsBank({ name: value });
    if (!result.ok) {
      showToast?.(result.error);
      return;
    }
    showToast?.(`${result.bank.name} registrado`);
    setIncomeBank(result.bank.id);
  };

  const removeBank = async (bank) => {
    const ok = await dialog.confirm({
      title: 'Quitar banco',
      message: `¿Quitar "${bank.name}" de tus bancos?`,
      confirmLabel: 'Quitar',
      danger: true,
    });
    if (!ok) return;
    const result = removeBsBank(bank.id);
    if (!result.ok) {
      showToast?.(result.error);
      return;
    }
    showToast?.('Banco quitado');
  };

  const createBucket = async () => {
    const value = await dialog.prompt({
      title: 'Nueva subdivisión',
      label: 'Nombre de la subdivisión (ej. Ahorro, Gastos, Proyecto)',
      defaultValue: '',
      confirmLabel: 'Crear',
    });
    if (value == null) return;
    const result = addBsBucket(value);
    if (!result.ok) {
      showToast?.(result.error);
      return;
    }
    showToast?.('Subdivisión creada');
  };

  const renameBucket = async (bucket) => {
    const value = await dialog.prompt({
      title: 'Renombrar subdivisión',
      label: 'Nuevo nombre',
      defaultValue: bucket.name,
      confirmLabel: 'Guardar',
    });
    if (value == null) return;
    const result = renameBsBucket(bucket.id, value);
    if (!result.ok) {
      showToast?.(result.error);
      return;
    }
    showToast?.('Subdivisión renombrada');
  };

  const removeBucket = async (bucket) => {
    const hasBalance = Object.values(summary.balances).some(
      (accounts) => toCents(accounts?.[bucket.id] ?? 0) !== 0,
    );
    if (hasBalance) {
      showToast?.('Mueve o retira su saldo antes de eliminar la subdivisión');
      return;
    }
    if (bsBucketHasReferences(bsWallet, bucket.id)) {
      showToast?.('No se puede eliminar: tiene movimientos en el historial');
      return;
    }
    const ok = await dialog.confirm({
      title: 'Eliminar subdivisión',
      message: `¿Eliminar la subdivisión "${bucket.name}"? Se quitará de todos tus bancos.`,
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    const result = deleteBsBucket(bucket.id);
    if (!result.ok) {
      showToast?.(result.error);
      return;
    }
    showToast?.('Subdivisión eliminada');
  };

  const removeMovement = async (movement) => {
    const nextBsWallet = {
      ...bsWallet,
      movements: bsWallet.movements.filter((entry) => entry.id !== movement.id),
    };
    if (bsWalletHasNegativeBalance(nextBsWallet)) {
      showToast?.('No se puede eliminar: algún saldo quedaría negativo');
      return;
    }
    if (movement.type === 'convert') {
      const ok = await dialog.confirm({
        title: 'Eliminar conversión',
        message: `¿Eliminar esta conversión de ${fmtNum(movement.amountBs)} Bs → ${fmtNum(
          movement.usdtAmount,
        )} USDT? También se eliminará el ingreso equivalente en Cartera USDT.`,
        confirmLabel: 'Eliminar',
        danger: true,
      });
      if (!ok) return;
      const result = removeBsMovement(movement.id);
      if (!result.ok) {
        showToast?.(result.error);
        return;
      }
      showToast?.('Conversión eliminada');
      return;
    }
    const label =
      movement.type === 'income'
        ? 'ingreso'
        : movement.type === 'expense'
          ? 'gasto'
          : 'transferencia';
    const ok = await dialog.confirm({
      title: 'Eliminar movimiento',
      message: `¿Eliminar este ${label}? El saldo de la cartera se recalculará.`,
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    const result = removeBsMovement(movement.id);
    if (!result.ok) {
      showToast?.(result.error);
      return;
    }
    showToast?.('Movimiento eliminado');
  };

  const openExpense = (bankId = '', bucketId = '') =>
    setAction({ type: 'expense', bankId, bucketId, intent: '' });
  const openTransfer = (bankId = '', bucketId = '', intent = '') =>
    setAction({ type: 'transfer', bankId, bucketId, intent });
  const openConvert = (bankId = '', bucketId = '') =>
    setAction({ type: 'convert', bankId, bucketId, intent: '' });
  const openSplitGeneral = () => {
    const account = generalAccounts[0];
    if (!account) return;
    setAction({
      type: 'transfer',
      bankId: account.bankId,
      bucketId: GENERAL_BUCKET_ID,
      intent: 'split',
    });
  };

  const noBalanceHint = !canSpend ? 'No hay saldo en Bs disponible' : undefined;

  return (
    <>
      <div className="wallet-page bs-page">
        <header className="wallet-head">
          <div className="wallet-head__titles">
            <h1 className="t-headline">Cartera Bs</h1>
            <p className="t-body t-muted">
              Tus bolívares por banco, lo que pierden con los días y su paso a USDT.
            </p>
          </div>
          <div className="wallet-head__actions bs-head__actions">
            <button
              type="button"
              className={`btn ${canSpend ? 'btn--soft' : 'btn--primary'}`}
              onClick={() => setIncomeBank('')}
            >
              <Icon name="add" size={17} />
              <span>Registrar ingreso</span>
            </button>
            <button
              type="button"
              className={`btn ${canSpend ? 'btn--primary' : 'btn--soft'}`}
              onClick={() => openExpense(firstAccount?.bankId ?? '', firstAccount?.bucketId ?? '')}
              disabled={!canSpend}
              title={noBalanceHint}
            >
              <Icon name="upload" size={16} />
              <span>Sacar dinero</span>
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => openConvert(firstAccount?.bankId ?? '', firstAccount?.bucketId ?? '')}
              disabled={!canSpend}
              title={noBalanceHint}
            >
              <Icon name="exchange" size={16} />
              <span>Convertir a USDT</span>
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() =>
                openTransfer(firstAccount?.bankId ?? '', firstAccount?.bucketId ?? '')
              }
              disabled={!canSpend}
              title={noBalanceHint}
            >
              <Icon name="split" size={16} />
              <span>Transferir</span>
            </button>
          </div>
        </header>

        <section className="card wallet-summary bs-summary" aria-label="Resumen de la cartera en Bs">
          <div className="wallet-summary__main">
            <span className="wallet-summary__label">Saldo total en bolívares</span>
            <div className="wallet-summary__total num">
              {fmtNum(total)} <span>Bs</span>
            </div>
            <div className="wallet-summary__hint num">
              1 USD = {fmtNum(bcvRate)} Bs (BCV) · 1 USDT = {fmtNum(usdtRate)} Bs (USDT)
            </div>
          </div>

          <div className="wallet-eq-tiles wallet-summary__equivs">
            <div className="wallet-eq-tile wallet-eq-tile--bcv">
              <div className="wallet-eq-tile__head">
                <span className="wallet-eq-tile__label">Valor en USD (BCV)</span>
                <span className="wallet-eq-tile__rate num">Tasa: {fmtNum(bcvRate)} Bs</span>
              </div>
              <div className="wallet-eq-tile__value num">
                {fmtNum(usdValue)} <span>$</span>
              </div>
              <div className="wallet-eq-tile__meta">A la tasa BCV oficial de hoy</div>
            </div>
            <div className="wallet-eq-tile wallet-eq-tile--usdt">
              <div className="wallet-eq-tile__head">
                <span className="wallet-eq-tile__label">Equivalente en USDT</span>
                <span className="wallet-eq-tile__rate num">Tasa: {fmtNum(usdtRate)} Bs</span>
              </div>
              <div className="wallet-eq-tile__value num">
                {fmtNum(usdtValue)} <span>USDT</span>
              </div>
              <div className="wallet-eq-tile__meta">Si lo cambias a la tasa USDT actual</div>
            </div>
          </div>

          {total > 0 ? (
            <div
              className={`bs-loss-card${hasLoss ? ' is-loss' : hasGain ? ' is-gain' : ' is-flat'}`}
            >
              <div className="bs-loss-card__icon" aria-hidden="true">
                <Icon name="trending" size={18} />
              </div>
              <div className="bs-loss-card__text">
                <strong>
                  {hasLoss
                    ? 'Pérdida por devaluación'
                    : hasGain
                      ? 'Ganancia por variación del BCV'
                      : 'Sin pérdida por devaluación'}
                </strong>
                <span>
                  {hasLoss || hasGain
                    ? 'Compara la tasa BCV de cada ingreso con la tasa BCV actual'
                    : 'El BCV no ha subido desde tus ingresos'}
                  {oldestDays > 0
                    ? ` · Ingreso más antiguo con saldo: ${ageText(oldestDays).toLowerCase()}`
                    : ''}
                  .
                </span>
              </div>
              {hasLoss || hasGain ? (
                <div className="bs-loss-card__value num">
                  <strong>
                    {hasLoss ? '−' : '+'}
                    {fmtNum(Math.abs(valuation.lossBs))} Bs
                  </strong>
                  <span>
                    {hasLoss ? '−' : '+'}
                    {fmtNum(Math.abs(valuation.lossUsd))} $ ·{' '}
                    {fmtNum(Math.abs(valuation.lossPct))}%
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        <div className="bs-tabs" role="tablist" aria-label="Apartados de Cartera Bs">
          {BS_TABS.map((tab) => {
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                id={`bs-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={tab.controls}
                className={`bs-tab${active ? ' is-active' : ''}`}
                onClick={() => setSection(tab.id)}
              >
                <Icon name={tab.icon} size={16} />
                <span className="bs-tab__label">{tab.label}</span>
                <span className="bs-tab__count num">{tabCounts[tab.id]}</span>
              </button>
            );
          })}
        </div>

        {section === 'saldos' ? (
          <section
            className="card wallet-card bs-panel"
            id="bs-panel-saldos"
            role="tabpanel"
            aria-labelledby="bs-tab-saldos"
            aria-label="Tus bancos con saldo"
          >
            <div className="card__head">
            <div className="card__titles">
              <h2 className="t-title">Tus bancos con saldo</h2>
              <span className="t-label-sm t-muted">
                {fundedBankIds.length
                  ? `${fundedBankIds.length} ${
                      fundedBankIds.length === 1 ? 'banco' : 'bancos'
                    } con dinero en bolívares`
                  : 'Aquí verás el saldo y la pérdida de cada banco'}
              </span>
            </div>
          </div>

          {fundedBankIds.length ? (
            <div className="bs-bank-cards">
              {fundedBankIds.map((bankId) => {
                const bank = getBank(bankId, banks);
                const amounts = summary.balances[bankId] ?? {};
                const bankTotal = summary.bankTotals[bankId] ?? 0;
                const bankVal = valuation.byBank[bankId];
                const rows = buckets
                  .map((bucket) => ({
                    bucket,
                    balance: amounts[bucket.id] ?? 0,
                    cents: toCents(amounts[bucket.id] ?? 0),
                  }))
                  .filter((row) => row.cents !== 0);

                return (
                  <article key={bankId} className="bs-bank-card">
                    <div className="bs-bank-card__head">
                      <BankLogo bank={bank} size="lg" />
                      <div className="bs-bank-card__titles">
                        <h3 className="t-title">{bank.name}</h3>
                        <span className="t-label-sm t-muted">{bankSubtitle(bank)}</span>
                      </div>
                      <div className="bs-bank-card__totals">
                        <div className="bs-bank-card__total num">{fmtNum(bankTotal)} Bs</div>
                        <div className="bs-bank-card__usd num">
                          ≈ {fmtNum(bcvRate > 0 ? bankTotal / bcvRate : 0)} $ (BCV)
                        </div>
                      </div>
                    </div>

                    {bankVal && bankVal.lossUsd > 0.005 ? (
                      <div className="bs-bank-loss num">
                        <Icon name="trending" size={14} />
                        <span>
                          Pérdida por devaluación: −{fmtNum(bankVal.lossBs)} Bs (−
                          {fmtNum(bankVal.lossUsd)} $) · {fmtNum(bankVal.lossPct)}%
                        </span>
                      </div>
                    ) : bankVal && bankVal.lossUsd < -0.005 ? (
                      <div className="bs-bank-loss bs-bank-loss--gain num">
                        <Icon name="trending" size={14} />
                        <span>
                          Ganancia por variación del BCV: +{fmtNum(Math.abs(bankVal.lossBs))} Bs (+
                          {fmtNum(Math.abs(bankVal.lossUsd))} $) ·{' '}
                          {fmtNum(Math.abs(bankVal.lossPct))}%
                        </span>
                      </div>
                    ) : null}

                    <div className="bs-accounts">
                      {rows.map(({ bucket, balance, cents }) => {
                        const isGeneral = bucket.general;
                        return (
                          <div key={bucket.id} className="bs-account-row">
                            <div className="bs-account-row__info">
                              <span className="bs-account-row__name">
                                <span
                                  className={`bs-account-dot${isGeneral ? ' bs-account-dot--general' : ''}`}
                                  aria-hidden="true"
                                />
                                {bucket.name}
                              </span>
                              <span className="bs-account-row__amount num">
                                {fmtNum(balance)} Bs
                                <small>
                                  ≈ {fmtNum(bcvRate > 0 ? balance / bcvRate : 0)} $ (BCV)
                                </small>
                              </span>
                            </div>
                            <div className="bs-account-row__actions">
                              <button
                                type="button"
                                className="wallet-link-btn"
                                disabled={cents <= 0}
                                title={cents <= 0 ? 'Sin saldo para sacar' : undefined}
                                onClick={() => openExpense(bankId, bucket.id)}
                              >
                                <Icon name="upload" size={13} />
                                <span>Sacar</span>
                              </button>
                              <button
                                type="button"
                                className="wallet-link-btn"
                                disabled={cents <= 0}
                                title={cents <= 0 ? 'Sin saldo para convertir' : undefined}
                                onClick={() => openConvert(bankId, bucket.id)}
                              >
                                <Icon name="exchange" size={13} />
                                <span>A USDT</span>
                              </button>
                              <button
                                type="button"
                                className="wallet-link-btn"
                                disabled={cents <= 0}
                                title={cents <= 0 ? 'Sin saldo para transferir' : undefined}
                                onClick={() =>
                                  openTransfer(
                                    bankId,
                                    bucket.id,
                                    isGeneral && bsWallet.buckets.length ? 'split' : '',
                                  )
                                }
                              >
                                <Icon name="split" size={13} />
                                <span>
                                  {isGeneral && bsWallet.buckets.length ? 'Subdividir' : 'Transferir'}
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="wallet-onboarding">
              <div className="wallet-onboarding__icon" aria-hidden="true">
                <Icon name="cash" size={26} />
              </div>
              <h3 className="t-title">Empieza con tu saldo en bolívares</h3>
              <p className="t-body t-muted">
                Elige el banco donde tienes tus Bs. Guardamos la tasa BCV del día para mostrarte
                cuánto valor se pierde mientras pasan los días.
              </p>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setIncomeBank('')}
              >
                <Icon name="add" size={17} />
                <span>Registrar ingreso en Bs</span>
              </button>
            </div>
          )}
          </section>
        ) : null}

        {section === 'subdivisiones' ? (
          <section
            className="card wallet-card bs-subbuckets bs-panel"
            id="bs-panel-subdivisiones"
            role="tabpanel"
            aria-labelledby="bs-tab-subdivisiones"
            aria-label="Subdivisiones"
          >
            <div className="card__head">
              <div className="card__titles">
                <h2 className="t-title">Subdivisiones</h2>
                <span className="t-label-sm t-muted">
                  {bsWallet.buckets.length
                    ? `${bsWallet.buckets.length} ${
                        bsWallet.buckets.length === 1 ? 'subdivisión' : 'subdivisiones'
                      } · se aplican a todos tus bancos`
                    : 'Opcionales: separa tu saldo por uso (Ahorro, Gastos…)'}
                </span>
              </div>
              <button type="button" className="btn btn--soft" onClick={createBucket}>
                <Icon name="add" size={16} />
                <span>Nueva subdivisión</span>
              </button>
            </div>

            {generalAccounts.length > 0 ? (
              <div className="bs-split-callout">
                <span className="bs-split-callout__icon" aria-hidden="true">
                  <Icon name="split" size={18} />
                </span>
                <div className="bs-split-callout__text">
                  <strong>Subdivide tu saldo general</strong>
                  <span className="num">
                    Tienes {fmtNum(generalTotal)} Bs en saldo general
                    {generalAccounts.length === 1
                      ? ` en ${generalAccounts[0].bank.name}`
                      : ` en ${generalAccounts.length} bancos`}
                    .{' '}
                    {bsWallet.buckets.length
                      ? 'Pásalos a una subdivisión sin cambiar el total.'
                      : 'Crea una subdivisión para empezar a separarlo.'}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn--primary bs-split-callout__btn"
                  onClick={bsWallet.buckets.length ? openSplitGeneral : createBucket}
                >
                  <Icon name={bsWallet.buckets.length ? 'split' : 'add'} size={15} />
                  <span>
                    {bsWallet.buckets.length ? 'Subdividir saldo general' : 'Crear subdivisión'}
                  </span>
                </button>
              </div>
            ) : null}

            {bsWallet.buckets.length ? (
              <ul className="bs-bucket-list">
                {bsWallet.buckets.map((bucket) => {
                  const bucketTotal = Object.values(summary.balances).reduce(
                    (sum, accounts) => sum + (Number(accounts?.[bucket.id]) || 0),
                    0,
                  );
                  const holders = fundedBankIds
                    .map((bankId) => ({
                      bank: getBank(bankId, banks),
                      balance: summary.balances[bankId]?.[bucket.id] ?? 0,
                    }))
                    .filter((entry) => toCents(entry.balance) > 0);
                  return (
                    <li
                      key={bucket.id}
                      className={`bs-bucket-item${toCents(bucketTotal) > 0 ? '' : ' is-empty'}`}
                    >
                      <span className="bs-bucket-item__mark" aria-hidden="true">
                        <Icon name="wallet" size={17} />
                      </span>
                      <div className="bs-bucket-item__body">
                        <div className="bs-bucket-item__top">
                          <div className="bs-bucket-item__titles">
                            <strong>{bucket.name}</strong>
                            <small>
                              {holders.length
                                ? `${holders.length} ${
                                    holders.length === 1 ? 'banco' : 'bancos'
                                  } con saldo`
                                : 'Sin saldo asignado'}
                            </small>
                          </div>
                          <div className="bs-bucket-item__amount num">
                            {fmtNum(bucketTotal)} <span>Bs</span>
                            <small>
                              ≈ {fmtNum(bcvRate > 0 ? bucketTotal / bcvRate : 0)} $ (BCV)
                            </small>
                          </div>
                        </div>
                        {holders.length ? (
                          <div className="bs-bucket-item__banks">
                            {holders.map(({ bank, balance }) => (
                              <span key={bank.id} className="bs-bucket-bank-chip">
                                <BankLogo bank={bank} size="xs" />
                                <span>{bank.short || bank.name}</span>
                                <b className="num">{fmtNum(balance)} Bs</b>
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                      <div className="bs-bucket-item__actions">
                        <button
                          type="button"
                          className="btn btn--icon-sm btn--ghost"
                          aria-label={`Renombrar ${bucket.name}`}
                          title="Renombrar"
                          onClick={() => renameBucket(bucket)}
                        >
                          <Icon name="edit" size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn--icon-sm btn--ghost"
                          aria-label={`Eliminar ${bucket.name}`}
                          title="Eliminar"
                          onClick={() => removeBucket(bucket)}
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="bs-bucket-empty">
                <span className="bs-bucket-empty__icon" aria-hidden="true">
                  <Icon name="split" size={21} />
                </span>
                <strong>Sin subdivisiones por ahora</strong>
                <p>
                  Tu saldo se guarda en el saldo general de cada banco. Crea una subdivisión como
                  Ahorro o Gastos y luego pasa dinero desde el saldo general cuando quieras.
                </p>
                <button type="button" className="btn btn--primary" onClick={createBucket}>
                  <Icon name="add" size={16} />
                  <span>Crear primera subdivisión</span>
                </button>
              </div>
            )}
          </section>
        ) : null}

        {section === 'movimientos' ? (
          <section
            className="card wallet-card bs-panel"
            id="bs-panel-movimientos"
            role="tabpanel"
            aria-labelledby="bs-tab-movimientos"
            aria-label="Movimientos en Bs"
          >
            <div className="card__head">
            <div className="card__titles">
              <h2 className="t-title">Movimientos</h2>
              <span className="t-label-sm t-muted">
                {movements.length
                  ? `${movements.length} ${
                      movements.length === 1 ? 'movimiento' : 'movimientos'
                    } · del más reciente al más antiguo`
                  : 'Aquí verás ingresos, gastos, transferencias y conversiones'}
              </span>
            </div>
          </div>

          {movements.length ? (
            <div className="wallet-movements">
              {movements.map((movement) => {
                const meta = BS_KIND_META[movement.type] ?? BS_KIND_META.transfer;
                const isIncome = movement.type === 'income';
                const isExpense = movement.type === 'expense';
                const isTransfer = movement.type === 'transfer';
                const isConvert = movement.type === 'convert';
                const sign = isIncome ? '+' : isExpense || isConvert ? '−' : '';
                const tone = isIncome ? 'in' : isExpense || isConvert ? 'out' : 'neutral';
                const amount = isConvert ? movement.amountBs : movement.amount;
                const bank = movement.bankId ? getBank(movement.bankId, banks) : null;
                const fromBank = isTransfer ? getBank(movement.fromBankId, banks) : null;
                const toBank = isTransfer ? getBank(movement.toBankId, banks) : null;
                const val = isIncome ? valuation.byIncome[movement.id] : null;
                const ageDays = isIncome
                  ? val?.ageDays ?? bsDaysBetween(movement.date, today)
                  : 0;
                const showAllocations =
                  isIncome &&
                  Array.isArray(movement.allocations) &&
                  movement.allocations.some((alloc) => alloc.bucketId !== 'general');

                return (
                  <article key={movement.id} className="wallet-movement bs-movement">
                    <div className="wallet-movement__head">
                      <span className={`wallet-method wallet-method--${movement.type}`}>
                        <Icon name={meta.icon} size={13} />
                        {meta.label}
                      </span>
                      <span className="wallet-movement__date">
                        {fmtDateFull(movement.date)}
                      </span>
                      <button
                        type="button"
                        className="btn btn--icon-sm btn--ghost wallet-movement__del"
                        aria-label="Eliminar movimiento"
                        title="Eliminar movimiento"
                        onClick={() => removeMovement(movement)}
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    </div>

                    {isIncome && bank ? (
                      <div className="bs-movement__bank">
                        <BankLogo bank={bank} size="xs" />
                        <span>
                          <strong>{bank.name}</strong>
                          {bankTypeLabel(bank) ? ` · ${bankTypeLabel(bank)}` : ''}
                        </span>
                      </div>
                    ) : null}

                    <div className={`bs-amount bs-amount--${tone} bs-amount--sm num`}>
                      {sign ? <span className="bs-amount__sign">{sign}</span> : null}
                      {fmtNum(amount)} <span className="bs-amount__unit">Bs</span>
                    </div>

                    {isIncome ? (
                      <>
                        <div className="bs-income-facts">
                          <div className="bs-fact">
                            <span>Tasa BCV al ingresar</span>
                            <b className="num">
                              {movement.bcvRate ? `${fmtNum(movement.bcvRate)} Bs/USD` : '—'}
                            </b>
                          </div>
                          <div className="bs-fact">
                            <span>Tasa BCV actual</span>
                            <b className="num">{fmtNum(bcvRate)} Bs/USD</b>
                          </div>
                          <div className="bs-fact">
                            <span>Antigüedad</span>
                            <b>{ageText(ageDays)}</b>
                          </div>
                          {val ? (
                            <div className="bs-fact">
                              <span>Saldo de este ingreso</span>
                              <b className="num">{fmtNum(val.amount)} Bs</b>
                            </div>
                          ) : (
                            <div className="bs-fact">
                              <span>Estado</span>
                              <b>Usado por completo</b>
                            </div>
                          )}
                        </div>
                        {val && val.lossUsd > 0.005 ? (
                          <div className="bs-loss-inline num">
                            <Icon name="trending" size={13} />
                            <span>
                              Pérdida por devaluación: −{fmtNum(val.lossBs)} Bs (−
                              {fmtNum(val.lossUsd)} $) · {fmtNum(val.lossPct)}%
                            </span>
                          </div>
                        ) : val && val.lossUsd < -0.005 ? (
                          <div className="bs-loss-inline bs-loss-inline--gain num">
                            <Icon name="trending" size={13} />
                            <span>
                              Ganancia por variación del BCV: +
                              {fmtNum(Math.abs(val.lossBs))} Bs (+
                              {fmtNum(Math.abs(val.lossUsd))} $) ·{' '}
                              {fmtNum(Math.abs(val.lossPct))}%
                            </span>
                          </div>
                        ) : val ? (
                          <div className="bs-loss-inline bs-loss-inline--flat">
                            Sin pérdida por devaluación desde este ingreso.
                          </div>
                        ) : null}
                      </>
                    ) : null}

                    {isExpense && bank ? (
                      <div className="wallet-movement__relation">
                        Desde{' '}
                        <strong>
                          {bank.name} · {bucketNameOf(buckets, movement.bucketId)}
                        </strong>
                      </div>
                    ) : null}

                    {isTransfer ? (
                      <div className="wallet-movement__relation">
                        De{' '}
                        <strong>
                          {fromBank?.name} · {bucketNameOf(buckets, movement.fromBucketId)}
                        </strong>{' '}
                        a{' '}
                        <strong>
                          {toBank?.name} · {bucketNameOf(buckets, movement.toBucketId)}
                        </strong>
                      </div>
                    ) : null}

                    {isConvert && bank ? (
                      <div className="bs-convert-fact">
                        <div className="bs-convert-fact__line">
                          <span>Recibiste</span>
                          <strong className="num">{fmtNum(movement.usdtAmount)} USDT</strong>
                        </div>
                        <div className="bs-convert-fact__meta num">
                          {fmtNum(movement.rate)} Bs por USDT · Desde {bank.name} ·{' '}
                          {bucketNameOf(buckets, movement.bucketId)} · Se guardó en Cartera USDT
                          (Binance)
                        </div>
                      </div>
                    ) : null}

                    {showAllocations ? (
                      <div className="bs-alloc-list">
                        <span className="bs-alloc-list__title">Reparto del ingreso</span>
                        <div className="bs-alloc-list__chips">
                          {movement.allocations.map((alloc) => (
                            <span key={alloc.bucketId} className="bs-alloc-chip num">
                              <span>{bucketNameOf(buckets, alloc.bucketId)}</span>
                              <b>{fmtNum(alloc.amount)} Bs</b>
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {movement.note ? (
                      <p className="wallet-movement__note">{movement.note}</p>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="wallet-empty">
              <div className="wallet-empty__icon" aria-hidden="true">
                <Icon name="receipt" size={22} />
              </div>
              <div>
                <strong>Sin movimientos todavía</strong>
                <p>
                  Registra tu primer ingreso en bolívares para ver aquí la tasa BCV del día, su
                  valor actual y cuánto se ha perdido con los días.
                </p>
              </div>
            </div>
          )}
          </section>
        ) : null}

        {section === 'bancos' ? (
          <section
            className="card wallet-card bs-banks-card bs-panel"
            id="bs-panel-bancos"
            role="tabpanel"
            aria-labelledby="bs-tab-bancos"
            aria-label="Bancos de Venezuela"
          >
            <div className="card__head">
              <div className="card__titles">
                <h2 className="t-title">Tus bancos</h2>
                <span className="t-label-sm t-muted">
                  {banks.length
                    ? `${banks.length} ${
                        banks.length === 1 ? 'banco registrado' : 'bancos registrados'
                      } · toca uno para registrar un ingreso`
                    : 'Registra los bancos donde tienes tus bolívares'}
                </span>
              </div>
              <button type="button" className="btn btn--soft" onClick={registerCustomBank}>
                <Icon name="add" size={16} />
                <span>Registrar banco</span>
              </button>
            </div>

            <div className="bs-bank-group">
              <div className="bs-bank-group__head">
                <h3 className="t-label">Más usados</h3>
                <span className="t-label-sm t-muted">BDV · BNC · Bancamiga · Mercantil</span>
              </div>
              <div className="bs-featured-grid">
                {FEATURED_BANKS.map((bank) => {
                  const registered = banks.some((entry) => entry.id === bank.id);
                  const bankTotal = summary.bankTotals[bank.id] ?? 0;
                  return (
                    <button
                      key={bank.id}
                      type="button"
                      className={`bs-bank-tile bs-bank-tile--featured${bankTotal > 0 ? ' has-balance' : ''}${
                        registered ? ' is-registered' : ''
                      }`}
                      onClick={() => registerIncomeBank(bank)}
                      title={
                        registered
                          ? `Registrar ingreso en ${bank.name}`
                          : `Agregar ${bank.name} y registrar un ingreso`
                      }
                      aria-label={
                        bankTotal > 0
                          ? `${bank.name}: saldo ${fmtNum(bankTotal)} Bs. Registrar ingreso`
                          : registered
                            ? `Registrar ingreso en ${bank.name}`
                            : `Agregar ${bank.name} a mis bancos`
                      }
                    >
                      <span className="bs-bank-tile__top">
                        <BankLogo bank={bank} size="md" />
                        <span className="bs-bank-tile__add" aria-hidden="true">
                          <Icon name={registered ? 'check' : 'add'} size={15} />
                        </span>
                      </span>
                      <span className="bs-bank-tile__text">
                        <strong>{bank.name}</strong>
                        <small>{registered ? 'Registrado' : 'Toca para agregar'}</small>
                        {bankTotal > 0 ? (
                          <span className="bs-bank-tile__balance num">
                            {fmtNum(bankTotal)} <small>Bs</small>
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bs-bank-group">
              <div className="bs-bank-group__head">
                <h3 className="t-label">Mis bancos</h3>
                <span className="t-label-sm t-muted">
                  {banks.length
                    ? `${banks.length} ${banks.length === 1 ? 'registrado' : 'registrados'}`
                    : 'Sin bancos registrados'}
                </span>
              </div>
              {banks.length ? (
                <div className="bs-my-banks">
                  {banks.map((bank) => {
                    const bankTotal = summary.bankTotals[bank.id] ?? 0;
                    const hasReferences = bsWallet.movements.some(
                      (movement) =>
                        movement.bankId === bank.id ||
                        movement.fromBankId === bank.id ||
                        movement.toBankId === bank.id,
                    );
                    return (
                      <article key={bank.id} className="bs-my-bank">
                        <BankLogo bank={bank} size="sm" />
                        <div className="bs-my-bank__text">
                          <strong>{bank.name}</strong>
                          <small>
                            {bankTotal > 0
                              ? `${fmtNum(bankTotal)} Bs · ≈ ${fmtNum(
                                  bcvRate > 0 ? bankTotal / bcvRate : 0,
                                )} $ (BCV)`
                              : bankSubtitle(bank)}
                          </small>
                        </div>
                        <button
                          type="button"
                          className="btn btn--soft btn--sm"
                          onClick={() => setIncomeBank(bank.id)}
                        >
                          <Icon name="add" size={14} />
                          <span>Ingresar</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn--icon-sm btn--ghost"
                          aria-label={`Quitar ${bank.name}`}
                          title={
                            hasReferences
                              ? 'Tiene movimientos registrados; no se puede quitar'
                              : 'Quitar banco'
                          }
                          disabled={hasReferences}
                          onClick={() => removeBank(bank)}
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="bs-bucket-empty bs-bank-empty">
                  <span className="bs-bucket-empty__icon" aria-hidden="true">
                    <Icon name="bank" size={21} />
                  </span>
                  <strong>Aún no has registrado bancos</strong>
                  <p>
                    Toca uno de los más usados para agregarlo y registrar tu ingreso, o escribe el
                    nombre del banco que uses.
                  </p>
                  <button type="button" className="btn btn--primary" onClick={registerCustomBank}>
                    <Icon name="add" size={16} />
                    <span>Registrar mi banco</span>
                  </button>
                </div>
              )}
            </div>
          </section>
        ) : null}
      </div>

      {incomeBank !== null ? (
        <BsIncomeModal
          initialBankId={incomeBank || ''}
          onClose={() => setIncomeBank(null)}
          onSaved={(message) => showToast?.(message)}
        />
      ) : null}

      {action?.type === 'expense' ? (
        <BsExpenseModal
          initialBankId={action.bankId}
          initialBucketId={action.bucketId}
          onClose={() => setAction(null)}
          onSaved={(message) => showToast?.(message)}
        />
      ) : null}

      {action?.type === 'transfer' ? (
        <BsTransferModal
          initialBankId={action.bankId}
          initialBucketId={action.bucketId}
          intent={action.intent}
          onClose={() => setAction(null)}
          onSaved={(message) => showToast?.(message)}
        />
      ) : null}

      {action?.type === 'convert' ? (
        <BsConvertModal
          initialBankId={action.bankId}
          initialBucketId={action.bucketId}
          onClose={() => setAction(null)}
          onSaved={(message) => showToast?.(message)}
        />
      ) : null}
    </>
  );
}
