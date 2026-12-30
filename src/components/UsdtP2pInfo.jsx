import { fmtDateTime, fmtNum } from '../utils/format';

function hasPositive(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0;
}

/** Indica si la última consulta en vivo cambió la tasa USDT respecto a la anterior. */
function hasUsdtChanged(rates) {
  const cur = Number(rates?.usdt);
  const prev = Number(rates?.usdtPrev);
  return (
    Number.isFinite(cur) &&
    cur > 0 &&
    Number.isFinite(prev) &&
    prev > 0 &&
    Math.round(cur * 100) !== Math.round(prev * 100)
  );
}

/** Puntito indicador de que la tasa USDT cambió frente a la consulta anterior. */
export function UsdtUpdateDot({ rates, className = '' }) {
  if (!hasUsdtChanged(rates)) return null;
  const when = rates?.usdtChangedAt ? ` · ${fmtDateTime(rates.usdtChangedAt)}` : '';
  const meta = `Tasa USDT actualizada: antes ${fmtNum(rates.usdtPrev)} Bs${when}`;
  return (
    <span
      className={`usdt-updated-dot${className ? ` ${className}` : ''}`}
      role="img"
      aria-label={meta}
      title={meta}
    />
  );
}

/**
 * Línea compacta con los promedios Binance P2P (compra/venta) que usa USDT.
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
  const meta = `Binance P2P${hasAverage ? ` · promedio ${fmtNum(average)} Bs` : ''}${
    stamp ? ` · ${stale ? 'Última consulta' : 'Actualizado'} ${fmtDateTime(stamp)}` : ''
  }`;

  return (
    <div
      className={`usdt-p2p${stale ? ' is-stale' : ''}${className ? ` ${className}` : ''}`}
      title={meta}
      aria-label={`Compra y venta Binance P2P. ${meta}`}
    >
      {hasBuy ? (
        <span className="usdt-p2p__item usdt-p2p__item--buy" title="buyAverage">
          <span className="usdt-p2p__label">Compra</span>
          <span className="usdt-p2p__value num">{fmtNum(buy)} Bs</span>
        </span>
      ) : null}
      {hasBuy && hasSell ? <span className="usdt-p2p__sep" aria-hidden="true" /> : null}
      {hasSell ? (
        <span className="usdt-p2p__item usdt-p2p__item--sell" title="sellAverage">
          <span className="usdt-p2p__label">Venta</span>
          <span className="usdt-p2p__value num">{fmtNum(sell)} Bs</span>
        </span>
      ) : null}
    </div>
  );
}
