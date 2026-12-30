import { fmtDateTime, fmtNum, fmtPct } from '../utils/format';

function hasPositive(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0;
}

function ChangePct({ value }) {
  if (value == null || !Number.isFinite(Number(value))) return null;
  const n = Number(value);
  return (
    <span
      className={`usdt-p2p__change num ${
        n > 0 ? 'is-up' : n < 0 ? 'is-down' : 'is-flat'
      }`}
    >
      {fmtPct(n)}
    </span>
  );
}

/**
 * Detalle compacto de los promedios Binance P2P (compra/venta) que usa USDT.
 * La tasa activa del conversor sigue siendo el promedio de ambos.
 */
export function UsdtP2pDetails({ rates, className = '' }) {
  const sell = Number(rates?.usdtSell);
  const buy = Number(rates?.usdtBuy);
  const hasSell = hasPositive(sell);
  const hasBuy = hasPositive(buy);
  if (!hasSell && !hasBuy) return null;

  const stale = rates?.usdtSource === 'cache' || rates?.usdtSource === 'mock';
  const stamp = rates?.usdtFetchedAt ?? rates?.usdtUpdatedAt ?? null;
  const average = Number(rates?.usdt);
  const hasAverage = hasPositive(average);

  return (
    <div
      className={`usdt-p2p${stale ? ' is-stale' : ''}${className ? ` ${className}` : ''}`}
      aria-label="Tasas Binance P2P de USDT"
    >
      <div className="usdt-p2p__grid">
        {hasBuy ? (
          <div className="usdt-p2p__item" title="buyAverage">
            <span className="usdt-p2p__label">Compra</span>
            <span className="usdt-p2p__value num">{fmtNum(buy)} Bs</span>
            <ChangePct value={rates?.usdtBuyChangePct} />
          </div>
        ) : null}
        {hasSell ? (
          <div className="usdt-p2p__item" title="sellAverage">
            <span className="usdt-p2p__label">Venta</span>
            <span className="usdt-p2p__value num">{fmtNum(sell)} Bs</span>
            <ChangePct value={rates?.usdtSellChangePct} />
          </div>
        ) : null}
      </div>
      <div className="usdt-p2p__meta">
        <span>
          Binance P2P{hasAverage ? ` · promedio ${fmtNum(average)} Bs` : ''}
        </span>
        {stamp ? (
          <span>
            {stale ? 'Última consulta' : 'Actualizado'} {fmtDateTime(stamp)}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** Línea breve para mostrar compra/venta junto a la fila USDT del conversor. */
export function UsdtP2pInline({ rates }) {
  const sell = Number(rates?.usdtSell);
  const buy = Number(rates?.usdtBuy);
  const hasSell = hasPositive(sell);
  const hasBuy = hasPositive(buy);
  if (!hasSell && !hasBuy) return null;

  return (
    <span className="usdt-p2p-inline num">
      {hasBuy ? <span>Compra {fmtNum(buy)} Bs</span> : null}
      {hasBuy && hasSell ? <span className="usdt-p2p-inline__sep">·</span> : null}
      {hasSell ? <span>Venta {fmtNum(sell)} Bs</span> : null}
    </span>
  );
}
