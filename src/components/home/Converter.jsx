import { useEffect, useMemo, useState } from 'react';
import Icon from '../Icon';
import NumInput from '../NumInput';
import ShareModal from '../ShareModal';
import BcvNextToggle from '../BcvNextToggle';
import { UsdtP2pDetails, UsdtUpdateDot } from '../UsdtP2pInfo';
import { useApp } from '../../context/AppContext';
import { CURRENCY_INFO, equivalences } from '../../utils/calc';
import { fmtCopy, fmtNum, fmtShareDateTime, fmtShortDate } from '../../utils/format';

function parseAmount(str) {
  const n = Number(String(str).replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

const QUICK_AMOUNTS = [5, 10, 15, 20, 50, 100];

export default function Converter({
  onOpenCalc,
  onOpenSplit,
  onTaxChange,
  taxState,
  externalAmount,
  prevRates,
}) {
  const { previewRates, customRate } = useApp();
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
    () => ({ ...previewRates, propia: customRate?.value || 0 }),
    [previewRates, customRate],
  );

  const multiplier = (iva ? 1.16 : 1) * (igtf ? 1.03 : 1);

  const eqs = useMemo(
    () => equivalences(amount, base, ratesWithPropia, { multiplier }),
    [amount, base, ratesWithPropia, multiplier],
  );

  // BCV, Bs, USDT y Eur siempre al final (la personalizada va antes de Eur).
  const bases = ['BCV', 'BS', 'USDT'].concat(hasPropia ? ['PROPIA'] : []).concat(['EUR']);
  const baseLabels = {
    BS: 'Bs',
    BCV: 'BCV',
    EUR: 'Eur',
    USDT: 'USDT',
    PROPIA: customRate?.name || 'Personalizada',
  };

  // En las vistas USDT y Eur, Bs va primero en las conversiones; luego el resto.
  const rowOrder =
    base === 'USDT' || base === 'EUR'
      ? ['BS', 'BCV', 'USDT', 'PROPIA', 'EUR']
      : ['BCV', 'BS', 'USDT', 'PROPIA', 'EUR'];
  const visibleRows = rowOrder.filter(
    (k) => k !== base && (k !== 'PROPIA' || hasPropia || base === 'PROPIA'),
  );

  const prevDateLabel = prevRates?.date ? fmtShortDate(prevRates.date) : '';
  const prevRateFor = (key) => {
    if (!prevRates) return null;
    const field = key === 'BCV' ? 'bcv' : key === 'EUR' ? 'eur' : key === 'USDT' ? 'usdt' : null;
    if (!field) return null;
    const raw = prevRates[field];
    if (raw == null || raw === '') return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  };
  const prevLabel = (value) =>
    `Día anterior${prevDateLabel ? ` · ${prevDateLabel}` : ''}: ${fmtNum(value)} Bs`;

  const info = CURRENCY_INFO[base];
  const labelMonto = base === 'BS' ? 'Monto en Bs' : `Monto en ${info.label}`;
  const basePrevRate = prevRateFor(base);
  const showQuickAmounts = ['BCV', 'EUR', 'USDT'].includes(base);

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

  /**
   * Bloques seleccionables para el editor de mensaje de WhatsApp.
   * Formato con negritas/emojis: encabezado + fecha y, por cada tasa incluida,
   * su bloque con Tasa y Monto equivalente (USD, USDT, Euro o personalizada).
   * El resto de equivalencias se puede agregar y ShareModal recuerda la selección.
   */
  const taxesShareText = [iva ? 'IVA 16%' : '', igtf ? 'IGTF 3%' : ''].filter(Boolean).join(' + ');
  const customName = customRate?.name || 'Personalizada';
  const shareCurrency = (key) => {
    if (key === 'BCV') return { heading: 'BCV Oficial', unit: '$' };
    if (key === 'USDT') return { heading: 'USDT P2P', unit: 'USDT' };
    if (key === 'EUR') return { heading: 'Euro BCV', unit: '€' };
    return { heading: customName, unit: 'PERS' };
  };
  const rateBlock = (key, rateValue) => {
    const { heading, unit } = shareCurrency(key);
    const currencyAmount = key === base ? amount : eqs[key];
    return `*${heading}*\n💵 *Tasa:* ${fmtNum(rateValue)} Bs\n💰 *Monto:* ${fmtNum(currencyAmount)} ${unit} ➡️ ${fmtNum(eqs.BS)} Bs`;
  };
  const baseRateId =
    base === 'EUR'
      ? 'rate-eur'
      : base === 'USDT'
        ? 'rate-usdt'
        : base === 'PROPIA' && hasPropia
          ? 'rate-propia'
          : 'rate-bcv';

  const shareItems = [
    { id: 'title', label: 'Encabezado', locked: true, hidden: true, text: '*FlipUSD · Conversión*' },
    {
      id: 'datetime',
      label: 'Fecha y hora',
      locked: true,
      hidden: true,
      gapBefore: true,
      text: fmtShareDateTime(),
    },
    {
      id: 'rate-bcv',
      label: 'Tasa y monto BCV (USD)',
      defaultSelected: baseRateId === 'rate-bcv',
      gapBefore: true,
      text: rateBlock('BCV', previewRates.bcv),
    },
    {
      id: 'rate-usdt',
      label: 'Tasa y monto USDT',
      defaultSelected: baseRateId === 'rate-usdt',
      gapBefore: true,
      text: rateBlock('USDT', previewRates.usdt),
    },
    ...(hasPropia
      ? [
          {
            id: 'rate-propia',
            label: `Tasa y monto ${customName}`,
            defaultSelected: baseRateId === 'rate-propia',
            gapBefore: true,
            text: rateBlock('PROPIA', customRate.value),
          },
        ]
      : []),
    {
      id: 'rate-eur',
      label: 'Tasa y monto Euro BCV',
      defaultSelected: baseRateId === 'rate-eur',
      gapBefore: true,
      text: rateBlock('EUR', previewRates.eur),
    },
    ...(taxesShareText
      ? [
          {
            id: 'taxes',
            label: 'Impuestos',
            text: `🧾 *Impuestos:* ${taxesShareText}`,
          },
        ]
      : []),
    ...visibleRows.map((key) => {
      const row = CURRENCY_INFO[key];
      const label = key === 'PROPIA' ? customName : row.label;
      const lineLabel = key === 'BS' ? 'En Bs' : key === 'BCV' ? 'En BCV' : label;
      const emoji = key === 'EUR' ? '💶' : key === 'PROPIA' ? '⭐' : '💵';
      return {
        id: `row-${key}`,
        label: `Equivalente en ${label}`,
        section: 'equivalences',
        sectionTitle: '*Equivalencias*',
        text: `${emoji} *${lineLabel}:* ${fmtNum(eqs[key])} ${row.unit}`,
      };
    }),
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

      <BcvNextToggle />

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
            <span className="pill-tab__label">
              {baseLabels[key]}
              {key === 'USDT' ? <UsdtUpdateDot rates={previewRates} /> : null}
            </span>
          </button>
        ))}
      </div>

      <div className="field">
        <div className="field__top">
          <span className="field__label">{labelMonto}</span>
          {showQuickAmounts ? (
            <span className="amount-quick" role="group" aria-label="Montos rápidos">
              {QUICK_AMOUNTS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`amount-quick__btn num${amount === value ? ' is-active' : ''}`}
                  onClick={() => setAmount(value)}
                  aria-label={`Usar monto ${value}`}
                  aria-pressed={amount === value}
                >
                  {value}
                </button>
              ))}
            </span>
          ) : null}
        </div>
        <NumInput
          className="amount-big"
          value={amount}
          onChange={setAmount}
          unit={info.symbol}
          groupThousands
          aria-label={labelMonto}
        />
        {base === 'USDT' ? <UsdtP2pDetails rates={previewRates} /> : null}
        {basePrevRate != null ? <span className="field__prev num">{prevLabel(basePrevRate)}</span> : null}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--gutter-md)' }} aria-live="polite">
        {visibleRows.map((key) => {
          const row = CURRENCY_INFO[key];
          const prevRate = prevRateFor(key);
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
                  {key === 'USDT' ? <UsdtUpdateDot rates={previewRates} /> : null}
                </div>
                <div className="eq-row__value">
                  <span className="eq-row__amount">
                    {fmtNum(eqs[key])} {row.unit}
                  </span>
                  {iva ? <span className="tax-badge">+ IVA 16%</span> : null}
                  {igtf ? <span className="tax-badge">+ IGTF 3%</span> : null}
                </div>
                {prevRate != null ? <span className="eq-row__prev num">{prevLabel(prevRate)}</span> : null}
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
              <Icon name="calculator" size={24} />
            </span>
            <span className="tool-tile__label">Calculadora</span>
          </button>
          <button type="button" className="tool-tile" onClick={() => onOpenSplit?.('split')}>
            <span className="tool-tile__icon">
              <Icon name="split" size={24} />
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
        prefsKey={`converter-v4-${base}`}
        items={shareItems}
        onClose={() => setShareOpen(false)}
      />
    ) : null}
    </>
  );
}

export { parseAmount };
