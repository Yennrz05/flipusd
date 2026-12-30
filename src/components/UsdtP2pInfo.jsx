import { fmtDateTime, fmtNum } from '../utils/format';

function hasPositive(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0;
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
        <span className="usdt-p2p__item" title="buyAverage">
          <span className="usdt-p2p__label">Compra</span>
          <span className="usdt-p2p__value num">{fmtNum(buy)} Bs</span>
        </span>
      ) : null}
      {hasBuy && hasSell ? <span className="usdt-p2p__sep" aria-hidden="true" /> : null}
      {hasSell ? (
        <span className="usdt-p2p__item" title="sellAverage">
          <span className="usdt-p2p__label">Venta</span>
          <span className="usdt-p2p__value num">{fmtNum(sell)} Bs</span>
        </span>
      ) : null}
    </div>
  );
}
