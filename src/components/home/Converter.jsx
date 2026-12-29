import { useEffect, useMemo, useState } from 'react';
import Icon from '../Icon';
import NumInput from '../NumInput';
import ShareModal from '../ShareModal';
import { useApp } from '../../context/AppContext';
import { CURRENCY_INFO, equivalences, brechaBcvUsdt, brechaBcvEur } from '../../utils/calc';
import { fmtCopy, fmtNum } from '../../utils/format';

function parseAmount(str) {
  const n = Number(String(str).replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

export default function Converter({ onOpenCalc, onOpenSplit, onTaxChange, taxState, externalAmount }) {
  const { rates, customRate } = useApp();
  const [base, setBase] = useState('BCV');
  const [amount, setAmount] = useState(1);
  const [copiedKey, setCopiedKey] = useState(null);
  const [iva, setIva] = useState(false);
  const [igtf, setIgtf] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const hasPropia = Boolean(customRate?.value);

  // Monto inyectado desde Historial / calculadora externa.
  useEffect(() => {
    if (externalAmount?.value != null) setAmount(Number(externalAmount.value) || 0);
  }, [externalAmount?.nonce]);

  const ratesWithPropia = useMemo(
    () => ({ ...rates, propia: customRate?.value || 0 }),
    [rates, customRate],
  );

  const multiplier = (iva ? 1.16 : 1) * (igtf ? 1.03 : 1);

  const eqs = useMemo(
    () => equivalences(amount, base, ratesWithPropia, { multiplier }),
    [amount, base, ratesWithPropia, multiplier],
  );

  // BCV primero, Bs al final.
  const bases = ['BCV', 'EUR', 'USDT', 'BS'].concat(hasPropia ? ['PROPIA'] : []);
  const baseLabels = {
    BS: 'Bs',
    BCV: 'BCV',
    EUR: 'EUR',
    USDT: 'USDT',
    PROPIA: customRate?.name || 'Personalizada',
  };

  const visibleRows = ['BS', 'BCV', 'EUR', 'USDT', 'PROPIA'].filter(
    (k) => k !== base && (k !== 'PROPIA' || hasPropia || base === 'PROPIA'),
  );

  const info = CURRENCY_INFO[base];
  const labelMonto = base === 'BS' ? 'Monto en Bs' : `Monto en ${info.label}`;

  const toggleIva = () => {
    setIva((v) => {
      onTaxChange?.({ iva: !v, igtf });
      return !v;
    });
  };
  const toggleIgtf = () => {
    setIgtf((v) => {
      onTaxChange?.({ iva, igtf: !v });
      return !v;
    });
  };

  const copy = async (key, value) => {
    const clean = fmtCopy(value);
    try {
      await navigator.clipboard.writeText(clean);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = clean;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1200);
  };

  /** Bloques seleccionables para el editor de mensaje de WhatsApp. */
  const shareItems = [
    { id: 'title', label: 'Encabezado', locked: true, hidden: true, text: '*FlipUSD · Conversión*' },
    {
      id: 'amount',
      label: 'Monto convertido',
      defaultSelected: true,
      text: `Monto: ${fmtNum(amount)} ${info.unit} (${info.label})`,
    },
    ...(iva || igtf
      ? [
          {
            id: 'taxes',
            label: 'Impuestos',
            defaultSelected: false,
            text: `Impuestos: ${[iva ? 'IVA 16%' : '', igtf ? 'IGTF 3%' : ''].filter(Boolean).join(' + ')}`,
          },
        ]
      : []),
    ...visibleRows.map((key, index) => {
      const row = CURRENCY_INFO[key];
      const label = key === 'PROPIA' ? customRate?.name || 'Personalizada' : row.label;
      return {
        id: `row-${key}`,
        label: `Equivalente en ${label}`,
        defaultSelected: true,
        gapBefore: index === 0,
        text: `• ${label}: ${fmtNum(eqs[key])} ${row.unit}`,
      };
    }),
    {
      id: 'gap-usdt',
      label: 'Brecha BCV/USDT',
      defaultSelected: false,
      gapBefore: true,
      text: `Brecha BCV/USDT: ${fmtNum(brechaBcvUsdt(rates), 2)}%`,
    },
    {
      id: 'gap-eur',
      label: 'Brecha BCV/EUR',
      defaultSelected: false,
      text: `Brecha BCV/EUR: ${fmtNum(brechaBcvEur(rates), 2)}%`,
    },
  ];

  /** Abre el editor para elegir y editar el resumen antes de enviarlo por WhatsApp. */
  const shareConversion = () => setShareOpen(true);

  return (
    <>
    <section className="card card--elevated" aria-label="Conversor simultáneo">
      <div className="card__head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--gutter-sm)', flexWrap: 'wrap' }}>
          <h1 className="t-headline">Conversor simultáneo</h1>
          {base === 'PROPIA' && hasPropia ? (
            <span className="chip chip--tint-propia num">
              <Icon name="star" size={13} />
              <span>
                {customRate.name || 'Personalizada'} · {fmtNum(customRate.value)} Bs
              </span>
            </span>
          ) : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--gutter-sm)', flexWrap: 'wrap' }}>
          {iva || igtf ? (
            <span className="chip chip--accent num">
              {iva ? 'IVA 16%' : ''}
              {iva && igtf ? ' + ' : ''}
              {igtf ? 'IGTF 3%' : ''}
            </span>
          ) : null}
          <button type="button" className="btn btn--soft" onClick={shareConversion}>
            <Icon name="share" size={16} />
            <span>Compartir</span>
          </button>
        </div>
      </div>

      <div className="pill-tabs" role="tablist" aria-label="Seleccionar moneda base">
        {bases.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={base === key}
            className={`pill-tab${base === key ? ' is-active' : ''}`}
            onClick={() => setBase(key)}
          >
            {baseLabels[key]}
          </button>
        ))}
      </div>

      <label className="field">
        <span className="field__label">{labelMonto}</span>
        <NumInput
          className="amount-big"
          value={amount}
          onChange={setAmount}
          unit={info.symbol}
          aria-label={labelMonto}
        />
      </label>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--gutter-md)' }} aria-live="polite">
        {visibleRows.map((key) => {
          const row = CURRENCY_INFO[key];
          return (
            <article key={key} className="eq-row">
              <span className={`coin coin--${row.coin}`} aria-hidden="true">
                {key === 'PROPIA' ? (
                  <Icon name="star" size={15} />
                ) : key === 'BS' ? (
                  'Bs'
                ) : key === 'EUR' ? (
                  '€'
                ) : key === 'USDT' ? (
                  '₮'
                ) : (
                  '$'
                )}
              </span>
              <div className="eq-row__body">
                <div className="eq-row__label">
                  <span className={`dot dot--xs dot--${row.dot}`} />
                  <span>{key === 'PROPIA' ? customRate?.name || 'Personalizada' : row.label}</span>
                </div>
                <div className="eq-row__value">
                  {fmtNum(eqs[key])} {row.unit}
                </div>
                {key === 'EUR' || key === 'USDT' ? (
                  <div className="eq-row__gap num">
                    <Icon name="trending" size={12} />
                    <span>
                      Brecha BCV/{key}:{' '}
                      {fmtNum(key === 'EUR' ? brechaBcvEur(rates) : brechaBcvUsdt(rates), 2)}%
                    </span>
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                className={`copy-btn${copiedKey === key ? ' is-copied' : ''}`}
                onClick={() => copy(key, eqs[key])}
                aria-label={`Copiar monto en ${row.label}`}
              >
                <Icon name={copiedKey === key ? 'check' : 'copy'} size={16} />
                <span>{copiedKey === key ? 'Copiado' : 'Copiar'}</span>
              </button>
            </article>
          );
        })}
      </div>

      {/* Acciones rápidas: herramientas arriba (tiles grandes) e impuestos abajo */}
      <div className="quick-actions">
        <div className="quick-tools">
          <button
            type="button"
            className="tool-tile"
            onClick={() => onOpenCalc?.({ onSend: setAmount })}
          >
            <span className="tool-tile__icon">
              <Icon name="calc" size={22} />
            </span>
            <span className="tool-tile__label">Calculadora</span>
          </button>
          <button type="button" className="tool-tile" onClick={() => onOpenSplit?.('split')}>
            <span className="tool-tile__icon">
              <Icon name="plus_minus" size={22} />
            </span>
            <span className="tool-tile__label">Dividir / Pago mixto</span>
          </button>
        </div>

        <div className="tax-toggles" role="group" aria-label="Impuestos">
          <button
            type="button"
            className={`tax-toggle${iva ? ' is-active' : ''}`}
            aria-pressed={iva}
            onClick={toggleIva}
            title={iva ? 'Quitar IVA (16%)' : 'Sumar IVA (16%)'}
          >
            <span className="tax-toggle__badge" aria-hidden="true">
              <Icon name={iva ? 'check' : 'add'} size={15} />
            </span>
            <span className="tax-toggle__text">
              <span className="tax-toggle__title">IVA (16%)</span>
              <span className="tax-toggle__state">{iva ? 'Aplicado' : 'Sin aplicar'}</span>
            </span>
          </button>
          <button
            type="button"
            className={`tax-toggle${igtf ? ' is-active' : ''}`}
            aria-pressed={igtf}
            onClick={toggleIgtf}
            title={igtf ? 'Quitar IGTF (3%)' : 'Sumar IGTF (3%)'}
          >
            <span className="tax-toggle__badge" aria-hidden="true">
              <Icon name={igtf ? 'check' : 'add'} size={15} />
            </span>
            <span className="tax-toggle__text">
              <span className="tax-toggle__title">IGTF (3%)</span>
              <span className="tax-toggle__state">{igtf ? 'Aplicado' : 'Sin aplicar'}</span>
            </span>
          </button>
        </div>
      </div>
    </section>
    {shareOpen ? (
      <ShareModal
        title="Compartir conversión"
        items={shareItems}
        onClose={() => setShareOpen(false)}
      />
    ) : null}
    </>
  );
}

export { parseAmount };
