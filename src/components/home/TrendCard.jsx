import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Icon from '../Icon';
import { fmtNum, fmtPct, fmtShortDate, fmtDateFull } from '../../utils/format';

/** Redondea un paso "bonito" (1, 2, 2.5, 5 o 10 × potencia de 10). */
function niceStep(rough) {
  const safe = Number.isFinite(rough) && rough > 0 ? rough : 1;
  const mag = 10 ** Math.floor(Math.log10(safe));
  const norm = safe / mag;
  let factor;
  if (norm <= 1) factor = 1;
  else if (norm <= 2) factor = 2;
  else if (norm <= 2.5) factor = 2.5;
  else if (norm <= 7) factor = 5;
  else factor = 10;
  return factor * mag;
}

/** Dominio y marcas del eje Y con valores legibles. */
function niceDomain(lo, hi, targetTicks) {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    return { min: 0, max: 1, ticks: [0, 0.5, 1], step: 0.5 };
  }
  let a = lo;
  let b = hi;
  if (a === b) {
    const bump = Math.max(Math.abs(a) * 0.01, 0.5);
    a -= bump;
    b += bump;
  }
  const step = niceStep((b - a) / Math.max(targetTicks, 2));
  const min = Math.floor(a / step) * step;
  const max = Math.ceil(b / step) * step;
  const ticks = [];
  const eps = step * 1e-6;
  for (let v = min; v <= max + eps; v += step) {
    ticks.push(Number(v.toFixed(10)));
    if (ticks.length > 12) break;
  }
  return { min, max, ticks, step };
}

/**
 * Gráfica de líneas SVG ligera (sin librerías) para BCV / Euro / USDT.
 * - Eje Y con montos en Bs y eje X con fechas.
 * - Al pasar el cursor (o tocar) muestra un tooltip con la fecha, el monto de
 *   cada serie, su variación respecto al punto anterior y las brechas.
 *
 * `series`: [{ key, label?, color, values: number[], format?: (v) => string }]
 * `dates`: fechas ISO (YYYY-MM-DD) alineadas con `values`.
 */
export default function LineChart({
  series = [],
  labels = [],
  dates = [],
  height = 220,
  showDots = true,
  showGuides = true,
  fill = false,
  loading = false,
  yTickCount = 4,
  valueUnit = 'Bs',
  ariaLabel = 'Gráfica comparativa de tasas',
}) {
  const rootRef = useRef(null);
  const [box, setBox] = useState({ w: 640, h: height });
  const [active, setActive] = useState(null);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const w = Math.max(240, Math.round(r.width) || 0);
      const h = Math.max(110, Math.round(r.height) || 0);
      setBox((prev) => (Math.abs(prev.w - w) <= 1 && Math.abs(prev.h - h) <= 1 ? prev : { w, h }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [height]);

  const n = series.reduce((max, s) => Math.max(max, s?.values?.length ?? 0), 0);
  const rangeKey = dates.length
    ? `${dates[0]}|${dates[dates.length - 1]}`
    : `${labels[0] ?? ''}|${labels[labels.length - 1] ?? ''}`;

  useEffect(() => {
    setActive(null);
  }, [n, rangeKey]);

  const rootClass = `chart-root${fill ? ' chart-root--fill' : ''}`;
  const rootStyle = fill ? undefined : { height };

  const all = [];
  for (const s of series) {
    for (const v of s?.values ?? []) {
      if (Number.isFinite(v)) all.push(v);
    }
  }

  if (loading) {
    return (
      <div ref={rootRef} className={rootClass} style={rootStyle} aria-busy="true">
        <div className="chart-state" role="status">
          <span className="chart-state__spinner" aria-hidden="true" />
          Cargando historial…
        </div>
      </div>
    );
  }

  if (!all.length || n === 0) {
    return (
      <div ref={rootRef} className={rootClass} style={rootStyle}>
        <div className="chart-state">Sin datos para mostrar en este rango.</div>
      </div>
    );
  }

  const w = box.w;
  const h = box.h;
  const compact = w < 420;
  const padL = compact ? 46 : 56;
  const padR = 14;
  const padT = 16;
  const hasXAxis = dates.length > 0 || labels.length > 0;
  const padB = hasXAxis ? 26 : 12;
  const plotW = Math.max(10, w - padL - padR);
  const plotH = Math.max(10, h - padT - padB);

  const dataMin = Math.min(...all);
  const dataMax = Math.max(...all);
  const rawSpan = dataMax - dataMin;
  const pad = rawSpan > 0 ? rawSpan * 0.08 : Math.max(Math.abs(dataMax) * 0.02, 0.5);
  const { min, max, ticks, step } = niceDomain(dataMin - pad, dataMax + pad, yTickCount);
  const span = max - min || 1;
  const tickDecimals = step >= 10 ? 0 : step >= 1 ? 1 : 2;

  const xAt = (i) => padL + (n <= 1 ? plotW / 2 : (i * plotW) / (n - 1));
  const yAt = (v) => padT + (1 - (v - min) / span) * plotH;

  /* Marcas del eje X espaciadas según el ancho disponible */
  const xSource = dates.length > 0 ? dates : labels;
  const maxXTicks = Math.max(2, Math.floor(plotW / (compact ? 62 : 80)));
  let xTickIndices = [];
  if (xSource.length > 0) {
    if (n <= maxXTicks) {
      xTickIndices = Array.from({ length: n }, (_, i) => i);
    } else {
      const raw = [];
      for (let k = 0; k < maxXTicks; k++) {
        raw.push(Math.round((k * (n - 1)) / (maxXTicks - 1)));
      }
      xTickIndices = [...new Set(raw)];
    }
  }
  const formatXTick = (i) => (dates[i] ? fmtShortDate(dates[i]) : (labels[i] ?? ''));

  /* Interacción: índice activo según la posición del puntero */
  const indexFromClientX = (clientX) => {
    const el = rootRef.current;
    if (!el || n <= 0) return null;
    const rect = el.getBoundingClientRect();
    if (!rect.width) return null;
    const localX = ((clientX - rect.left) / rect.width) * w;
    const ratio = plotW > 0 ? (localX - padL) / plotW : 0;
    const idx = Math.round(ratio * (n - 1));
    return Math.min(n - 1, Math.max(0, idx));
  };

  const handlePointer = (e) => {
    const idx = indexFromClientX(e.clientX);
    if (idx != null) setActive(idx);
  };

  const handlePointerLeave = (e) => {
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') setActive(null);
  };

  const handleKeyDown = (e) => {
    if (n <= 0) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      setActive((cur) => {
        const base = cur == null ? (e.key === 'ArrowLeft' ? n : -1) : cur;
        return Math.min(n - 1, Math.max(0, base + (e.key === 'ArrowRight' ? 1 : -1)));
      });
    } else if (e.key === 'Escape') {
      setActive(null);
    }
  };

  const activeSafe = active != null && active >= 0 && active < n ? active : null;

  let tooltip = null;
  if (activeSafe != null) {
    const rows = series.map((s) => {
      const v = s.values?.[activeSafe];
      const has = Number.isFinite(v);
      const prev = activeSafe > 0 ? s.values?.[activeSafe - 1] : null;
      const delta = has && Number.isFinite(prev) && prev !== 0 ? ((v - prev) / prev) * 100 : null;
      return {
        key: s.key,
        label: s.label ?? s.key,
        color: s.color,
        value: has ? v : null,
        delta,
        format: s.format,
      };
    });

    const byKey = {};
    for (const s of series) {
      if (Number.isFinite(s.values?.[activeSafe])) byKey[s.key] = s.values[activeSafe];
    }
    const extras = [];
    if (byKey.bcv && byKey.usdt) {
      extras.push({
        label: 'Brecha USDT/BCV',
        value: ((byKey.usdt - byKey.bcv) / byKey.bcv) * 100,
      });
    }
    if (byKey.bcv && byKey.euro) {
      extras.push({
        label: 'Brecha Euro/BCV',
        value: ((byKey.euro - byKey.bcv) / byKey.bcv) * 100,
      });
    }

    const rawDate = dates[activeSafe] ?? labels[activeSafe];
    const header = dates[activeSafe]
      ? fmtDateFull(dates[activeSafe])
      : rawDate != null
        ? String(rawDate)
        : `Punto ${activeSafe + 1}`;

    tooltip = { index: activeSafe, header, rows, extras };
  }

  let tooltipStyle;
  if (tooltip) {
    const x = xAt(tooltip.index);
    const pct = (x / w) * 100;
    if (pct < 26) tooltipStyle = { left: `${pct}%` };
    else if (pct > 74) tooltipStyle = { left: `${pct}%`, transform: 'translateX(-100%)' };
    else tooltipStyle = { left: `${pct}%`, transform: 'translateX(-50%)' };
  }

  return (
    <div
      ref={rootRef}
      className={rootClass}
      style={rootStyle}
      tabIndex={0}
      onPointerDown={handlePointer}
      onPointerMove={handlePointer}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={() => setActive(null)}
      onKeyDown={handleKeyDown}
      onBlur={() => setActive(null)}
    >
      <svg
        className="chart-svg"
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={ariaLabel}
        preserveAspectRatio="xMidYMid meet"
      >
        {/* Rejilla y eje Y */}
        {ticks.map((t) => {
          const y = yAt(t);
          const isEdge = t === min || t === max;
          return (
            <g key={`y-${t}`}>
              {showGuides && (
                <line
                  x1={padL}
                  x2={w - padR}
                  y1={y}
                  y2={y}
                  stroke="var(--outline-variant)"
                  strokeDasharray={isEdge ? undefined : '4 6'}
                  strokeWidth="1"
                />
              )}
              <text
                x={padL - 8}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={compact ? 9.5 : 10.5}
                fill="var(--text-muted)"
              >
                {fmtNum(t, tickDecimals)}
              </text>
            </g>
          );
        })}

        {/* Línea vertical guía del punto activo */}
        {tooltip && (
          <line
            x1={xAt(tooltip.index)}
            x2={xAt(tooltip.index)}
            y1={padT}
            y2={padT + plotH}
            stroke="var(--outline)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        )}

        {/* Series */}
        {series.map((s) => {
          const values = s.values ?? [];
          const points = values
            .map((v, i) => (Number.isFinite(v) ? `${xAt(i)},${yAt(v)}` : null))
            .filter(Boolean)
            .join(' ');
          const showDayDots = values.length <= 35;
          let lastI = values.length - 1;
          while (lastI >= 0 && !Number.isFinite(values[lastI])) lastI -= 1;
          return (
            <g key={s.key}>
              <polyline
                points={points}
                fill="none"
                stroke={s.color}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {showDayDots &&
                values.map((v, i) =>
                  Number.isFinite(v) && i !== activeSafe ? (
                    <circle
                      key={i}
                      cx={xAt(i)}
                      cy={yAt(v)}
                      r="2.5"
                      fill={s.color}
                      opacity="0.5"
                    />
                  ) : null,
                )}
              {showDots && lastI >= 0 && (
                <>
                  <circle cx={xAt(lastI)} cy={yAt(values[lastI])} r="8" fill={s.color} opacity="0.16" />
                  <circle
                    cx={xAt(lastI)}
                    cy={yAt(values[lastI])}
                    r="4.5"
                    fill={s.color}
                    stroke="var(--surface-card)"
                    strokeWidth="1.5"
                  />
                </>
              )}
              {tooltip && Number.isFinite(values[tooltip.index]) && (
                <>
                  <circle
                    cx={xAt(tooltip.index)}
                    cy={yAt(values[tooltip.index])}
                    r="8"
                    fill={s.color}
                    opacity="0.18"
                  />
                  <circle
                    cx={xAt(tooltip.index)}
                    cy={yAt(values[tooltip.index])}
                    r="4.5"
                    fill="var(--surface-card)"
                    stroke={s.color}
                    strokeWidth="2.5"
                  />
                </>
              )}
            </g>
          );
        })}

        {/* Eje X */}
        {xTickIndices.map((i) => {
          const txt = formatXTick(i);
          if (!txt) return null;
          const anchor = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
          return (
            <text
              key={`x-${i}`}
              x={xAt(i)}
              y={h - 7}
              textAnchor={anchor}
              fontSize={compact ? 9.5 : 10.5}
              fontWeight="500"
              fill="var(--text-muted)"
            >
              {txt}
            </text>
          );
        })}
      </svg>

      {tooltip && (
        <div className="chart-tooltip" style={tooltipStyle}>
          <div className="chart-tooltip__date">{tooltip.header}</div>
          <div className="chart-tooltip__rows">
            {tooltip.rows.map((row) => (
              <div key={row.key} className="chart-tooltip__row">
                <span className="chart-tooltip__dot" style={{ background: row.color }} />
                <span className="chart-tooltip__label">{row.label}</span>
                <span className="chart-tooltip__value">
                  {row.value == null
                    ? '—'
                    : row.format
                      ? row.format(row.value)
                      : `${fmtNum(row.value)} ${valueUnit}`}
                </span>
                <span
                  className={`chart-tooltip__delta${
                    row.delta == null
                      ? ''
                      : row.delta > 0
                        ? ' chart-tooltip__delta--up'
                        : row.delta < 0
                          ? ' chart-tooltip__delta--down'
                          : ' chart-tooltip__delta--flat'
                  }`}
                >
                  {row.delta == null ? '' : fmtPct(row.delta)}
                </span>
              </div>
            ))}
          </div>
          {tooltip.extras.length > 0 && (
            <div className="chart-tooltip__extras">
              {tooltip.extras.map((x) => (
                <div key={x.label} className="chart-tooltip__extra">
                  <span>{x.label}</span>
                  <b>{fmtPct(x.value)}</b>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Mini-gráfica de tendencia 7 días para el panel derecho de Inicio. */
export function TrendCard({ points, onOpenRates, loading = false }) {
  const { bcvSeries, euroSeries, usdtSeries, dates, delta } = useMemo(() => {
    const p = points ?? [];
    return {
      bcvSeries: p.map((x) => x.bcv),
      euroSeries: p.map((x) => x.eur),
      usdtSeries: p.map((x) => x.usdt),
      dates: p.map((x) => x.date),
      delta:
        p.length >= 2
          ? ((p[p.length - 1].usdt - p[0].usdt) / (p[0].usdt || 1)) * 100
          : 0,
    };
  }, [points]);

  const last = points?.[points.length - 1];
  const prev = points?.[points.length - 2];

  return (
    <section className="card card--elevated" aria-label="Tendencia últimos 7 días">
      <div className="card__head">
        <div className="card__titles">
          <h2 className="t-title">Tendencia 7 días</h2>
          <span className="t-label-sm t-muted">BCV · Euro · USDT (Bs)</span>
        </div>
        <span className="chip chip--tint-usdt num" title="Variación semanal del USDT">
          USDT {delta >= 0 ? '+' : ''}
          {delta.toFixed(1).replace('.', ',')}% sem.
        </span>
      </div>

      <div className="chart-wrap" style={{ padding: 'var(--gutter-sm)' }}>
        <LineChart
          height={150}
          series={[
            { key: 'usdt', label: 'USDT', color: 'var(--usdt-dot)', values: usdtSeries },
            { key: 'euro', label: 'Euro BCV', color: 'var(--euro-dot)', values: euroSeries },
            { key: 'bcv', label: 'BCV', color: 'var(--bcv-dot)', values: bcvSeries },
          ]}
          dates={dates}
          loading={loading}
          yTickCount={2}
          ariaLabel="Tendencia BCV, Euro y USDT de los últimos 7 días"
        />
      </div>

      <div className="chart-legend">
        <span className="chart-legend__item chart-legend__item--bcv num">
          <span className="dot dot--xs dot--bcv" />
          BCV: {last ? fmtNum(last.bcv) : '—'}
        </span>
        <span className="chart-legend__item chart-legend__item--euro num">
          <span className="dot dot--xs dot--euro" />
          Euro: {last ? fmtNum(last.eur) : '—'}
        </span>
        <span className="chart-legend__item chart-legend__item--usdt num">
          <span className="dot dot--xs dot--usdt" />
          USDT: {last ? fmtNum(last.usdt) : '—'}
        </span>
      </div>

      {prev ? (
        <div className="prev-rates" aria-label="Tasas del día anterior">
          <span className="prev-rates__title">
            <Icon name="history" size={14} />
            Día anterior
          </span>
          <div className="prev-rates__list num">
            <span className="prev-rates__item prev-rates__item--bcv">
              <span className="dot dot--xs dot--bcv" />
              BCV {fmtNum(prev.bcv)} Bs
            </span>
            <span className="prev-rates__item prev-rates__item--euro">
              <span className="dot dot--xs dot--euro" />
              Euro {fmtNum(prev.eur)} Bs
            </span>
            <span className="prev-rates__item prev-rates__item--usdt">
              <span className="dot dot--xs dot--usdt" />
              USDT {fmtNum(prev.usdt)} Bs
            </span>
          </div>
        </div>
      ) : null}

      <button type="button" className="btn btn--accent-block" onClick={onOpenRates}>
        <Icon name="chart" size={16} />
        <span>Ver gráficas</span>
        <Icon name="chevron" size={16} />
      </button>
    </section>
  );
}
