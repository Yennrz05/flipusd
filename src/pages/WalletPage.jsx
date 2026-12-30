import { useMemo, useState } from 'react';
import Icon from '../components/Icon';
import IncomeModal from '../components/wallet/IncomeModal';
import MoveModal from '../components/wallet/MoveModal';
import { WalletAmount, WalletEquivalents } from '../components/wallet/WalletAmount';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { fmtDateFull, fmtNum } from '../utils/format';
import {
  getWalletSummary,
  sortWalletMovements,
  toCents,
  walletBucketHasReferences,
  walletHasNegativeBalance,
} from '../utils/wallet';

const BUCKET_TONES = 5;

const KIND_META = {
  compra: { label: 'Compra', icon: 'download', confirm: 'compra' },
  bpay: { label: 'BPay', icon: 'receipt', confirm: 'BPay' },
  transfer: { label: 'Transferencia', icon: 'exchange', confirm: 'transferencia' },
  withdraw: { label: 'Retiro', icon: 'upload', confirm: 'retiro' },
};

const SOURCES = [
  { key: 'compra', label: 'Compra', icon: 'download' },
  { key: 'bpay', label: 'BPay', icon: 'receipt' },
];

/**
 * Cartera USDT: saldo total, subdivisiones con saldo propio, ingresos por
 * Compra o BPay (repartibles entre subdivisiones), transferencias, retiros e
 * historial. Todos los montos muestran su equivalente en Bs (USDT) y Bs (BCV).
 */
export default function WalletPage({ showToast }) {
  const dialog = useDialog();
  const {
    rates,
    wallet,
    addWalletBucket,
    renameWalletBucket,
    deleteWalletBucket,
    removeWalletMovement,
  } = useApp();

  const [incomeOpen, setIncomeOpen] = useState(false);
  const [move, setMove] = useState(null); // { mode: 'transfer' | 'withdraw', bucketId }

  const summary = useMemo(() => getWalletSummary(wallet), [wallet]);
  const movements = useMemo(() => sortWalletMovements(wallet.movements), [wallet.movements]);
  const bucketById = useMemo(
    () => new Map(wallet.buckets.map((bucket) => [bucket.id, bucket])),
    [wallet.buckets],
  );
  const toneByBucket = useMemo(() => {
    const map = new Map();
    wallet.buckets.forEach((bucket, index) => map.set(bucket.id, index % BUCKET_TONES));
    return map;
  }, [wallet.buckets]);

  const usdtRate = Number(rates?.usdt) || 0;
  const bcvRate = Number(rates?.bcv) || 0;
  const total = summary.total;
  const compra = summary.incomeByMethod.compra;
  const bpay = summary.incomeByMethod.bpay;
  const totalIncome = compra + bpay;
  const hasBuckets = wallet.buckets.length > 0;
  const firstFunded = wallet.buckets.find(
    (bucket) => toCents(summary.balances[bucket.id] ?? 0) > 0,
  );
  const canWithdraw = Boolean(firstFunded);
  const canTransfer = Boolean(firstFunded) && wallet.buckets.length > 1;

  const incomeShare = (value) => (totalIncome > 0 ? (value / totalIncome) * 100 : 0);

  const createBucket = async () => {
    const value = await dialog.prompt({
      title: 'Nueva subdivisión',
      label: 'Nombre de la subdivisión (ej. Ahorro, Gastos, Proyecto)',
      defaultValue: '',
      confirmLabel: 'Crear',
    });
    if (value == null) return;
    const result = addWalletBucket(value);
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
    const result = renameWalletBucket(bucket.id, value);
    if (!result.ok) {
      showToast?.(result.error);
      return;
    }
    showToast?.('Subdivisión renombrada');
  };

  const removeBucket = async (bucket) => {
    const balanceCents = toCents(summary.balances[bucket.id] ?? 0);
    if (balanceCents !== 0) {
      showToast?.('Mueve o retira su saldo antes de eliminar la subdivisión');
      return;
    }
    if (walletBucketHasReferences(wallet, bucket.id)) {
      showToast?.('No se puede eliminar: tiene movimientos en el historial');
      return;
    }
    const ok = await dialog.confirm({
      title: 'Eliminar subdivisión',
      message: `¿Eliminar la subdivisión "${bucket.name}"?`,
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    const result = deleteWalletBucket(bucket.id);
    if (!result.ok) {
      showToast?.(result.error);
      return;
    }
    showToast?.('Subdivisión eliminada');
  };

  const removeMovement = async (movement) => {
    const kind = movement.type === 'income' ? movement.method : movement.type;
    const meta = KIND_META[kind] ?? KIND_META.transfer;
    const nextWallet = {
      ...wallet,
      movements: wallet.movements.filter((entry) => entry.id !== movement.id),
    };
    if (walletHasNegativeBalance(nextWallet)) {
      showToast?.('No se puede eliminar: el saldo de una subdivisión quedaría negativo');
      return;
    }
    const ok = await dialog.confirm({
      title: 'Eliminar movimiento',
      message: `¿Eliminar este movimiento de ${meta.confirm}? El saldo de las subdivisiones se recalculará.`,
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (!ok) return;
    const result = removeWalletMovement(movement.id);
    if (!result.ok) {
      showToast?.(result.error);
      return;
    }
    showToast?.('Movimiento eliminado');
  };

  const transferHint = !hasBuckets
    ? 'Crea primero una subdivisión'
    : wallet.buckets.length < 2
      ? 'Crea otra subdivisión para transferir'
      : !canTransfer
        ? 'No hay saldo disponible para transferir'
        : undefined;
  const withdrawHint = !canWithdraw ? 'No hay saldo disponible para retirar' : undefined;

  return (
    <>
      <div className="wallet-page">
        <header className="wallet-head">
          <div className="wallet-head__title">
            <span className="wallet-head__icon" aria-hidden="true">
              <Icon name="wallet" size={22} />
            </span>
            <div className="wallet-head__titles">
              <h1 className="t-headline">Cartera USDT</h1>
              <p className="t-body t-muted">
                Organiza tu saldo por destino y registra cada compra o ingreso por BPay.
              </p>
            </div>
          </div>
          <div className="wallet-head__actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => setIncomeOpen(true)}
              disabled={!hasBuckets}
              title={!hasBuckets ? 'Crea primero una subdivisión' : undefined}
            >
              <Icon name="add" size={17} />
              <span>Registrar ingreso</span>
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => setMove({ mode: 'transfer', bucketId: firstFunded?.id ?? null })}
              disabled={!canTransfer}
              title={transferHint}
            >
              <Icon name="exchange" size={16} />
              <span>Transferir</span>
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => setMove({ mode: 'withdraw', bucketId: firstFunded?.id ?? null })}
              disabled={!canWithdraw}
              title={withdrawHint}
            >
              <Icon name="upload" size={16} />
              <span>Retirar</span>
            </button>
          </div>
        </header>

        <section className="wallet-hero" aria-label="Resumen de la cartera">
          <div className="wallet-hero__top">
            <div className="wallet-hero__total-block">
              <span className="wallet-hero__label">Saldo total en cartera</span>
              <div className="wallet-hero__total num">
                {fmtNum(total)} <span>USDT</span>
              </div>
              <div className="wallet-hero__hint num">
                1 USDT = {fmtNum(usdtRate)} Bs (USDT) · 1 USD = {fmtNum(bcvRate)} Bs (BCV)
              </div>
            </div>

            <div className="wallet-hero__sources-wrap">
              <span className="wallet-hero__sources-label">Ingresos registrados por método</span>
              <div className="wallet-hero__sources">
                {SOURCES.map((source) => {
                  const value = source.key === 'compra' ? compra : bpay;
                  const share = incomeShare(value);
                  return (
                    <div
                      key={source.key}
                      className={`wallet-source wallet-source--${source.key}`}
                    >
                      <div className="wallet-source__top">
                        <span className={`wallet-method wallet-method--${source.key}`}>
                          <Icon name={source.icon} size={13} />
                          {source.label}
                        </span>
                        <span
                          className="wallet-source__pct num"
                          title="Porcentaje de los ingresos registrados"
                          aria-label={`${fmtNum(share, 0)}% de los ingresos registrados`}
                        >
                          {fmtNum(share, 0)}%
                        </span>
                      </div>
                      <div className="wallet-source__amount num">
                        {fmtNum(value)} <span>USDT</span>
                      </div>
                      <WalletEquivalents amount={value} rates={rates} variant="inline" />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="wallet-hero__equivs">
            <div className="wallet-eq-tile wallet-eq-tile--usdt">
              <div className="wallet-eq-tile__head">
                <span className="wallet-eq-tile__label">Total en Bs (USDT)</span>
                <span className="wallet-eq-tile__rate num">Tasa USDT: {fmtNum(usdtRate)} Bs</span>
              </div>
              <div className="wallet-eq-tile__value num">
                {fmtNum(total * usdtRate)} <span>Bs</span>
              </div>
              <div className="wallet-eq-tile__meta">
                Tu saldo convertido a la tasa USDT actual
              </div>
            </div>
            <div className="wallet-eq-tile wallet-eq-tile--bcv">
              <div className="wallet-eq-tile__head">
                <span className="wallet-eq-tile__label">Total en Bs (BCV)</span>
                <span className="wallet-eq-tile__rate num">Tasa BCV: {fmtNum(bcvRate)} Bs</span>
              </div>
              <div className="wallet-eq-tile__value num">
                {fmtNum(total * bcvRate)} <span>Bs</span>
              </div>
              <div className="wallet-eq-tile__meta">
                Tu saldo convertido a la tasa BCV oficial
              </div>
            </div>
          </div>
        </section>

        <div className="page-grid wallet-grid">
          <div className="col-7">
            <section className="card card--elevated wallet-card" aria-label="Subdivisiones">
              <div className="card__head">
                <div className="card__titles">
                  <h2 className="t-title">Subdivisiones</h2>
                  <span className="t-label-sm t-muted">
                    {hasBuckets
                      ? `${wallet.buckets.length} ${
                          wallet.buckets.length === 1 ? 'subdivisión' : 'subdivisiones'
                        } · el saldo total se reparte entre ellas`
                      : 'Crea una subdivisión para empezar a organizar tu saldo'}
                  </span>
                </div>
                {hasBuckets ? (
                  <button type="button" className="btn btn--soft" onClick={createBucket}>
                    <Icon name="add" size={16} />
                    <span>Nueva subdivisión</span>
                  </button>
                ) : null}
              </div>

              {hasBuckets ? (
                <div className="wallet-buckets">
                  {wallet.buckets.map((bucket) => {
                    const balance = summary.balances[bucket.id] ?? 0;
                    const pct = total > 0 ? (balance / total) * 100 : 0;
                    const canUse = toCents(balance) > 0;
                    const tone = toneByBucket.get(bucket.id) ?? 0;
                    return (
                      <article
                        key={bucket.id}
                        className={`wallet-bucket wallet-bucket--${tone}`}
                      >
                        <div className="wallet-bucket__top">
                          <div className="wallet-bucket__title">
                            <span className="wallet-bucket__dot" aria-hidden="true" />
                            <h3 className="wallet-bucket__name">{bucket.name}</h3>
                          </div>
                          <div className="wallet-bucket__actions">
                            <button
                              type="button"
                              className="btn btn--icon-sm btn--soft"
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
                        </div>

                        <div className="wallet-bucket__amount num">
                          {fmtNum(balance)} <span>USDT</span>
                        </div>
                        <WalletEquivalents amount={balance} rates={rates} />

                        <div className="wallet-bucket__bar" aria-hidden="true">
                          <span
                            style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                          />
                        </div>

                        <div className="wallet-bucket__foot">
                          <span className="wallet-bucket__pct num">
                            {fmtNum(pct, 0)}% del total
                          </span>
                          <div className="wallet-bucket__quick">
                            <button
                              type="button"
                              className="wallet-link-btn"
                              disabled={!canUse || !canTransfer}
                              title={
                                !canTransfer
                                  ? 'Crea otra subdivisión para transferir'
                                  : !canUse
                                    ? 'Sin saldo para transferir'
                                    : undefined
                              }
                              onClick={() =>
                                setMove({ mode: 'transfer', bucketId: bucket.id })
                              }
                            >
                              <Icon name="exchange" size={13} />
                              <span>Transferir</span>
                            </button>
                            <button
                              type="button"
                              className="wallet-link-btn"
                              disabled={!canUse}
                              title={!canUse ? 'Sin saldo para retirar' : undefined}
                              onClick={() =>
                                setMove({ mode: 'withdraw', bucketId: bucket.id })
                              }
                            >
                              <Icon name="upload" size={13} />
                              <span>Retirar</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="wallet-onboarding">
                  <div className="wallet-onboarding__icon" aria-hidden="true">
                    <Icon name="wallet" size={26} />
                  </div>
                  <h3 className="t-title">Empieza creando una subdivisión</h3>
                  <p className="t-body t-muted">
                    Por ejemplo: Ahorro, Gastos o un proyecto. Después registra tus ingresos y
                    repártelos entre ellas.
                  </p>
                  <button type="button" className="btn btn--primary" onClick={createBucket}>
                    <Icon name="add" size={17} />
                    <span>Crear subdivisión</span>
                  </button>
                </div>
              )}
            </section>
          </div>

          <div className="col-5">
            <section
              className="card card--elevated wallet-card wallet-card--movements"
              aria-label="Movimientos"
            >
              <div className="card__head">
                <div className="card__titles">
                  <h2 className="t-title">Movimientos</h2>
                  <span className="t-label-sm t-muted">
                    {movements.length
                      ? `${movements.length} ${
                          movements.length === 1 ? 'movimiento' : 'movimientos'
                        } · del más reciente al más antiguo`
                      : 'Aquí verás compras, BPay, transferencias y retiros'}
                  </span>
                </div>
              </div>

              {movements.length ? (
                <div className="wallet-movements">
                  {movements.map((movement) => {
                    const kind =
                      movement.type === 'income' ? movement.method : movement.type;
                    const meta = KIND_META[kind] ?? KIND_META.transfer;
                    const isIncome = movement.type === 'income';
                    const isTransfer = movement.type === 'transfer';
                    const isWithdraw = movement.type === 'withdraw';
                    const sign = isIncome ? '+' : isWithdraw ? '−' : '';
                    const tone = isIncome ? 'in' : isWithdraw ? 'out' : 'neutral';
                    const sourceName = sourceIdLabel(bucketById, movement.fromBucketId);
                    const targetName = sourceIdLabel(bucketById, movement.toBucketId);
                    const withdrawFrom = sourceIdLabel(bucketById, movement.bucketId);

                    return (
                      <article key={movement.id} className="wallet-movement">
                        <div className="wallet-movement__head">
                          <span className={`wallet-method wallet-method--${kind}`}>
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

                        <WalletAmount
                          amount={movement.amount}
                          rates={rates}
                          sign={sign}
                          tone={tone}
                          size="sm"
                        />

                        {isTransfer ? (
                          <div className="wallet-movement__relation">
                            De <strong>{sourceName}</strong> a <strong>{targetName}</strong>
                          </div>
                        ) : null}
                        {isWithdraw ? (
                          <div className="wallet-movement__relation">
                            Desde <strong>{withdrawFrom}</strong>
                          </div>
                        ) : null}

                        {isIncome && movement.method === 'compra' ? (
                          <div className="wallet-facts">
                            <span className="wallet-fact">
                              <span className="wallet-fact__k">Precio de compra</span>
                              <span className="wallet-fact__v num">
                                {fmtNum(movement.price ?? 0)} Bs por USDT
                              </span>
                            </span>
                            <span className="wallet-fact wallet-fact--paid">
                              <span className="wallet-fact__k">Total pagado en Bs</span>
                              <span className="wallet-fact__v num">
                                {fmtNum(movement.totalBs ?? 0)} Bs
                              </span>
                            </span>
                          </div>
                        ) : null}

                        {isIncome &&
                        Array.isArray(movement.allocations) &&
                        movement.allocations.length ? (
                          <div className="wallet-alloc">
                            <div className="wallet-alloc__title">Reparto del ingreso</div>
                            {movement.allocations.map((alloc) => {
                              const bucket = bucketById.get(alloc.bucketId);
                              const toneIndex = toneByBucket.get(alloc.bucketId) ?? 0;
                              return (
                                <div
                                  key={alloc.bucketId}
                                  className={`wallet-alloc__row wallet-bucket--${toneIndex}`}
                                >
                                  <div className="wallet-alloc__head">
                                    <span className="wallet-alloc__bucket">
                                      <span
                                        className="wallet-bucket__dot"
                                        aria-hidden="true"
                                      />
                                      {bucket?.name ?? 'Subdivisión'}
                                    </span>
                                    <span className="wallet-alloc__usdt num">
                                      {fmtNum(alloc.amount)} USDT
                                    </span>
                                  </div>
                                  <WalletEquivalents
                                    amount={alloc.amount}
                                    rates={rates}
                                    variant="inline"
                                  />
                                </div>
                              );
                            })}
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
                      Registra una compra de USDT o un ingreso por BPay para ver aquí su reparto y
                      sus equivalencias.
                    </p>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>

      {incomeOpen ? (
        <IncomeModal
          onClose={() => setIncomeOpen(false)}
          onSaved={(message) => showToast?.(message)}
        />
      ) : null}
      {move ? (
        <MoveModal
          mode={move.mode}
          initialBucketId={move.bucketId}
          onClose={() => setMove(null)}
          onSaved={(message) => showToast?.(message)}
        />
      ) : null}
    </>
  );
}

function sourceIdLabel(bucketById, bucketId) {
  if (!bucketId) return '—';
  return bucketById.get(bucketId)?.name ?? 'Subdivisión';
}
