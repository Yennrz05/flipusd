import { useMemo, useState } from 'react';
import Icon from '../components/Icon';
import IncomeModal from '../components/wallet/IncomeModal';
import MoveModal from '../components/wallet/MoveModal';
import { WalletAmount, WalletEquivalents } from '../components/wallet/WalletAmount';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { getBank } from '../data/banks';
import { fmtDateFull, fmtNum } from '../utils/format';
import {
  GENERAL_BUCKET_ID,
  getWalletAccounts,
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
  binance: { label: 'Binance', icon: 'wallet', confirm: 'Binance' },
  transfer: { label: 'Transferencia', icon: 'exchange', confirm: 'transferencia' },
  withdraw: { label: 'Retiro', icon: 'upload', confirm: 'retiro' },
};

/**
 * Cartera USDT: saldo total, saldo general sin subdividir, subdivisiones con
 * saldo propio, ingresos por Compra, BPay o Binance (repartibles o no entre
 * subdivisiones), transferencias, retiros e historial. Todos los montos
 * muestran su equivalente en Bs (USDT) y Bs (BCV).
 */
export default function WalletPage({ showToast }) {
  const dialog = useDialog();
  const {
    rates,
    wallet,
    bsWallet,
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
  const general = summary.general ?? 0;
  const generalCents = toCents(general);
  const hasBuckets = wallet.buckets.length > 0;
  const hasGeneral = generalCents > 0;
  const accounts = useMemo(() => getWalletAccounts(wallet), [wallet]);
  const fundedAccounts = useMemo(
    () => accounts.filter((account) => toCents(summary.balances[account.id] ?? 0) > 0),
    [accounts, summary],
  );
  const firstFunded = fundedAccounts[0] ?? null;
  const canWithdraw = fundedAccounts.length > 0;
  const canTransfer = fundedAccounts.length > 0 && accounts.length > 1;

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
      showToast?.('No se puede eliminar: algún saldo quedaría negativo');
      return;
    }
    const isConversion = movement.type === 'income' && movement.bsAmount != null;
    const ok = await dialog.confirm({
      title: isConversion ? 'Eliminar conversión' : 'Eliminar movimiento',
      message: isConversion
        ? `¿Eliminar esta conversión? También se eliminará la salida de ${fmtNum(
            movement.bsAmount,
          )} Bs en Cartera Bs.`
        : `¿Eliminar este movimiento de ${meta.confirm}? El saldo de la cartera se recalculará.`,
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

  const transferHint =
    accounts.length < 2
      ? 'Crea una subdivisión para transferir'
      : !canTransfer
        ? 'No hay saldo disponible para transferir'
        : undefined;
  const withdrawHint = !canWithdraw ? 'No hay saldo disponible para retirar' : undefined;
  const canSplitGeneral = hasGeneral && hasBuckets;

  return (
    <>
      <div className="wallet-page">
        <header className="wallet-head">
          <div className="wallet-head__titles">
            <h1 className="t-headline">Cartera USDT</h1>
            <p className="t-body t-muted">
              Tu saldo, tus subdivisiones y cada movimiento en un solo lugar.
            </p>
          </div>
          <div className="wallet-head__actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => setIncomeOpen(true)}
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

        <section className="card wallet-summary" aria-label="Resumen de la cartera">
          <div className="wallet-summary__main">
            <span className="wallet-summary__label">Saldo total</span>
            <div className="wallet-summary__total num">
              {fmtNum(total)} <span>USDT</span>
            </div>
            <div className="wallet-summary__hint num">
              1 USDT = {fmtNum(usdtRate)} Bs (USDT) · 1 USD = {fmtNum(bcvRate)} Bs (BCV)
            </div>
          </div>

          <div className="wallet-eq-tiles wallet-summary__equivs">
            <div className="wallet-eq-tile wallet-eq-tile--usdt">
              <div className="wallet-eq-tile__head">
                <span className="wallet-eq-tile__label">Total en Bs (USDT)</span>
                <span className="wallet-eq-tile__rate num">Tasa: {fmtNum(usdtRate)} Bs</span>
              </div>
              <div className="wallet-eq-tile__value num">
                {fmtNum(total * usdtRate)} <span>Bs</span>
              </div>
              <div className="wallet-eq-tile__meta">A la tasa USDT actual</div>
            </div>
            <div className="wallet-eq-tile wallet-eq-tile--bcv">
              <div className="wallet-eq-tile__head">
                <span className="wallet-eq-tile__label">Total en Bs (BCV)</span>
                <span className="wallet-eq-tile__rate num">Tasa: {fmtNum(bcvRate)} Bs</span>
              </div>
              <div className="wallet-eq-tile__value num">
                {fmtNum(total * bcvRate)} <span>Bs</span>
              </div>
              <div className="wallet-eq-tile__meta">A la tasa BCV oficial</div>
            </div>
          </div>
        </section>

        <section className="card wallet-card" aria-label="Subdivisiones">
          <div className="card__head">
            <div className="card__titles">
              <h2 className="t-title">Subdivisiones</h2>
              <span className="t-label-sm t-muted">
                {hasBuckets
                  ? `${wallet.buckets.length} ${
                      wallet.buckets.length === 1 ? 'subdivisión' : 'subdivisiones'
                    }${hasGeneral ? ' + saldo general' : ''} · así se reparte tu saldo`
                  : hasGeneral
                    ? 'Tu saldo está en el saldo general, sin subdividir'
                    : 'Crea una subdivisión para empezar a organizar tu saldo'}
              </span>
            </div>
            {hasBuckets || hasGeneral ? (
              <button type="button" className="btn btn--soft" onClick={createBucket}>
                <Icon name="add" size={16} />
                <span>Nueva subdivisión</span>
              </button>
            ) : null}
          </div>

          {hasBuckets || hasGeneral ? (
            <div className="wallet-buckets">
              <article className="wallet-bucket wallet-bucket--general">
                <div className="wallet-bucket__top">
                  <div className="wallet-bucket__title">
                    <span className="wallet-bucket__dot" aria-hidden="true" />
                    <h3 className="wallet-bucket__name">Saldo general</h3>
                    <span className="wallet-bucket__tag">Sin subdividir</span>
                  </div>
                </div>

                <div className="wallet-bucket__amount num">
                  {fmtNum(general)} <span>USDT</span>
                </div>
                <WalletEquivalents amount={general} rates={rates} />

                <div className="wallet-bucket__foot">
                  <span className="wallet-bucket__pct num">
                    {fmtNum(total > 0 ? (general / total) * 100 : 0, 0)}% del total
                  </span>
                  <div className="wallet-bucket__quick">
                    <button
                      type="button"
                      className="wallet-link-btn"
                      disabled={!canSplitGeneral}
                      title={
                        !hasBuckets
                          ? 'Crea una subdivisión para repartir tu saldo'
                          : !hasGeneral
                            ? 'Sin saldo para subdividir'
                            : undefined
                      }
                      onClick={() =>
                        setMove({
                          mode: 'transfer',
                          bucketId: GENERAL_BUCKET_ID,
                          intent: 'split',
                        })
                      }
                    >
                      <Icon name="split" size={13} />
                      <span>Subdividir</span>
                    </button>
                    <button
                      type="button"
                      className="wallet-link-btn"
                      disabled={!hasGeneral}
                      title={!hasGeneral ? 'Sin saldo para retirar' : undefined}
                      onClick={() =>
                        setMove({ mode: 'withdraw', bucketId: GENERAL_BUCKET_ID })
                      }
                    >
                      <Icon name="upload" size={13} />
                      <span>Retirar</span>
                    </button>
                  </div>
                </div>
              </article>

              {wallet.buckets.map((bucket) => {
                const balance = summary.balances[bucket.id] ?? 0;
                const pct = total > 0 ? (balance / total) * 100 : 0;
                const canUse = toCents(balance) > 0;
                const tone = toneByBucket.get(bucket.id) ?? 0;
                return (
                  <article key={bucket.id} className={`wallet-bucket wallet-bucket--${tone}`}>
                    <div className="wallet-bucket__top">
                      <div className="wallet-bucket__title">
                        <span className="wallet-bucket__dot" aria-hidden="true" />
                        <h3 className="wallet-bucket__name">{bucket.name}</h3>
                      </div>
                      <div className="wallet-bucket__actions">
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
                    </div>

                    <div className="wallet-bucket__amount num">
                      {fmtNum(balance)} <span>USDT</span>
                    </div>
                    <WalletEquivalents amount={balance} rates={rates} />

                    <div className="wallet-bucket__foot">
                      <span className="wallet-bucket__pct num">{fmtNum(pct, 0)}% del total</span>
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
                          onClick={() => setMove({ mode: 'transfer', bucketId: bucket.id })}
                        >
                          <Icon name="exchange" size={13} />
                          <span>Transferir</span>
                        </button>
                        <button
                          type="button"
                          className="wallet-link-btn"
                          disabled={!canUse}
                          title={!canUse ? 'Sin saldo para retirar' : undefined}
                          onClick={() => setMove({ mode: 'withdraw', bucketId: bucket.id })}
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
              <h3 className="t-title">Empieza con tu saldo general</h3>
              <p className="t-body t-muted">
                Registra el USDT que ya tienes, por ejemplo en Binance, sin marcarlo como compra.
                Después puedes crear subdivisiones como Ahorro o Gastos y repartirlo cuando quieras.
              </p>
              <button type="button" className="btn btn--primary" onClick={createBucket}>
                <Icon name="add" size={17} />
                <span>Crear subdivisión</span>
              </button>
            </div>
          )}
        </section>

        <section className="card wallet-card" aria-label="Movimientos">
          <div className="card__head">
            <div className="card__titles">
              <h2 className="t-title">Movimientos</h2>
              <span className="t-label-sm t-muted">
                {movements.length
                  ? `${movements.length} ${
                      movements.length === 1 ? 'movimiento' : 'movimientos'
                    } · del más reciente al más antiguo`
                  : 'Aquí verás compras, BPay, Binance, transferencias y retiros'}
              </span>
            </div>
          </div>

          {movements.length ? (
            <div className="wallet-movements">
              {movements.map((movement) => {
                const kind = movement.type === 'income' ? movement.method : movement.type;
                const isConversion = movement.type === 'income' && movement.bsAmount != null;
                const meta = isConversion
                  ? { label: 'Conversión Bs', icon: 'exchange' }
                  : (KIND_META[kind] ?? KIND_META.transfer);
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
                      <span
                        className={`wallet-method wallet-method--${isConversion ? 'convert' : kind}`}
                      >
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

                    {isConversion ? (
                      <div className="wallet-facts">
                        <span className="wallet-fact">
                          <span className="wallet-fact__k">Desde Cartera Bs:</span>
                          <span className="wallet-fact__v num">
                            {fmtNum(movement.bsAmount)} Bs
                          </span>
                        </span>
                        {movement.bsBankId ? (
                          <span className="wallet-fact">
                            <span className="wallet-fact__k">Banco origen:</span>
                            <span className="wallet-fact__v">
                              {getBank(movement.bsBankId, bsWallet.banks).name}
                            </span>
                          </span>
                        ) : null}
                        <span className="wallet-fact wallet-fact--paid">
                          <span className="wallet-fact__k">USDT recibidos:</span>
                          <span className="wallet-fact__v num">
                            {fmtNum(movement.amount)} USDT
                          </span>
                        </span>
                        <span className="wallet-fact">
                          <span className="wallet-fact__k">Tasa de conversión:</span>
                          <span className="wallet-fact__v num">
                            {fmtNum(
                              movement.bsRate ?? movement.bsAmount / (Number(movement.amount) || 1),
                            )}{' '}
                            Bs/USDT
                          </span>
                        </span>
                      </div>
                    ) : null}

                    {isIncome && !isConversion && movement.method === 'compra' ? (
                      <div className="wallet-facts">
                        <span className="wallet-fact">
                          <span className="wallet-fact__k">Precio de compra:</span>
                          <span className="wallet-fact__v num">
                            {fmtNum(movement.price ?? 0)} Bs por USDT
                          </span>
                        </span>
                        <span className="wallet-fact wallet-fact--paid">
                          <span className="wallet-fact__k">Total pagado en Bs:</span>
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
                          const isGeneral = alloc.bucketId === GENERAL_BUCKET_ID;
                          const bucket = isGeneral
                            ? { name: 'Saldo general' }
                            : bucketById.get(alloc.bucketId);
                          const tone = isGeneral
                            ? 'general'
                            : `${toneByBucket.get(alloc.bucketId) ?? 0}`;
                          return (
                            <div
                              key={alloc.bucketId}
                              className={`wallet-alloc__row wallet-bucket--${tone}`}
                            >
                              <div className="wallet-alloc__head">
                                <span className="wallet-alloc__bucket">
                                  <span className="wallet-bucket__dot" aria-hidden="true" />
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
                  Registra una compra, un ingreso por BPay o tu saldo de Binance para ver aquí su
                  reparto y sus equivalencias.
                </p>
              </div>
            </div>
          )}
        </section>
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
          intent={move.intent}
          onClose={() => setMove(null)}
          onSaved={(message) => showToast?.(message)}
        />
      ) : null}
    </>
  );
}

function sourceIdLabel(bucketById, bucketId) {
  if (!bucketId) return '—';
  if (bucketId === GENERAL_BUCKET_ID) return 'Saldo general';
  return bucketById.get(bucketId)?.name ?? 'Subdivisión';
}
