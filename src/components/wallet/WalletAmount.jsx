import { fmtNum } from '../../utils/format';

/**
 * Equivalencias claras de un monto en USDT:
 * - Bs (USDT): convertido a la tasa USDT activa.
 * - Bs (BCV): convertido a la tasa oficial BCV.
 * Se etiquetan siempre las dos para que no se confundan.
 */
export function WalletEquivalents({ amount, rates, variant = 'chips' }) {
  const usdt = Number(amount) || 0;
  const usdtRate = Number(rates?.usdt) || 0;
  const bcvRate = Number(rates?.bcv) || 0;
  const usdtBs = usdt * usdtRate;
  const bcvBs = usdt * bcvRate;

  if (variant === 'tiles') {
    return (
      <div className="wallet-eq-tiles">
        <div className="wallet-eq-tile wallet-eq-tile--usdt">
          <div className="wallet-eq-tile__head">
            <span className="wallet-eq-tile__label">Bs (USDT)</span>
            <span className="wallet-eq-tile__rate num">Tasa: {fmtNum(usdtRate)} Bs</span>
          </div>
          <div className="wallet-eq-tile__value num">
            {fmtNum(usdtBs)} <span>Bs</span>
          </div>
          <div className="wallet-eq-tile__meta">Equivalente a la tasa USDT actual</div>
        </div>
        <div className="wallet-eq-tile wallet-eq-tile--bcv">
          <div className="wallet-eq-tile__head">
            <span className="wallet-eq-tile__label">Bs (BCV)</span>
            <span className="wallet-eq-tile__rate num">Tasa: {fmtNum(bcvRate)} Bs</span>
          </div>
          <div className="wallet-eq-tile__value num">
            {fmtNum(bcvBs)} <span>Bs</span>
          </div>
          <div className="wallet-eq-tile__meta">Equivalente a la tasa BCV oficial</div>
        </div>
      </div>
    );
  }

  if (variant === 'inline') {
    return (
      <div className="wallet-eqs wallet-eqs--inline">
        <span className="wallet-eq-line wallet-eq-line--usdt">
          <span className="wallet-eq__label">Bs (USDT):</span>{' '}
          <b className="num">{fmtNum(usdtBs)} Bs</b>
        </span>
        <span className="wallet-eq-line wallet-eq-line--bcv">
          <span className="wallet-eq__label">Bs (BCV):</span>{' '}
          <b className="num">{fmtNum(bcvBs)} Bs</b>
        </span>
      </div>
    );
  }

  return (
    <div className="wallet-eqs">
      <span className="wallet-eq wallet-eq--usdt">
        <span className="wallet-eq__label">Bs (USDT)</span>
        <span className="wallet-eq__value num">{fmtNum(usdtBs)} Bs</span>
      </span>
      <span className="wallet-eq wallet-eq--bcv">
        <span className="wallet-eq__label">Bs (BCV)</span>
        <span className="wallet-eq__value num">{fmtNum(bcvBs)} Bs</span>
      </span>
    </div>
  );
}

/** Monto principal en USDT + sus dos equivalencias en Bs. */
export function WalletAmount({
  amount,
  rates,
  sign = '',
  size = 'md',
  variant = 'chips',
  tone = '',
  className = '',
}) {
  const classes = [
    'wallet-amount',
    `wallet-amount--${size}`,
    tone ? `wallet-amount--${tone}` : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes}>
      <div className="wallet-amount__usdt num">
        {sign ? <span className="wallet-amount__sign">{sign}</span> : null}
        {fmtNum(amount)} <span className="wallet-amount__unit">USDT</span>
      </div>
      <WalletEquivalents amount={amount} rates={rates} variant={variant} />
    </div>
  );
}
