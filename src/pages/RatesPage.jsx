import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon';
import LineChart from '../components/home/TrendCard';
import BcvNextToggle from '../components/BcvNextToggle';
import { useApp } from '../context/AppContext';
import { getRateHistory, getRatesForDay } from '../services/ratesService';
import { brechaBcvUsdt, brechaBcvEur, variation } from '../utils/calc';
import { fmtNum, fmtPct, fmtDayMonth, monthName, dayKey } from '../utils/format';

const RANGES = [
  { id: '1S', label: '1S' },
  { id: '1M', label: '1M' },
  { id: '3M', label: '3M' },
];



export default function RatesPage({ onNavigate, onEditRates, onAddCustom }) {
  const { rates, nextBcv, previewRates, previewingNext } = useApp();
  const [range, setRange] = useState('1M');
  const [points, setPoints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(dayKey());
  const [fetchedDay, setFetchedDay] = useState(null);
  const [dayLoading, setDayLoading] = useState(false);
  const [monthCursor, setMonthCursor] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    getRateHistory(range)
      .then((pts) => {
        if (!alive) return;
        setPoints(pts);
        setLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [range]);

  const selectedInRange = useMemo(
    () => points.find((p) => p.date === selectedDate) ?? null,
    [points, selectedDate],
  );

  // Si el día elegido en el calendario está fuera del rango cargado, se consulta
  // directamente al histórico por fecha.
  useEffect(() => {
    let alive = true;
    if (loading || !selectedDate) return undefined;
    if (selectedInRange) {
      setFetchedDay(null);
      setDayLoading(false);
      return undefined;
    }
    setDayLoading(true);
    getRatesForDay(selectedDate)
      .then((pt) => {
        if (!alive) return;
        setFetchedDay(pt);
        setDayLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setFetchedDay(null);
        setDayLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [loading, selectedDate, selectedInRange]);

  const selected =
    selectedInRange ?? (fetchedDay?.date === selectedDate ? fetchedDay : null);

  const prevSelected = useMemo(() => {
    const idx = points.findIndex((p) => p.date === selectedDate);
    return idx > 0 ? points[idx - 1] : null;
  }, [points, selectedDate]);

  const series = useMemo(
    () => [
      { key: 'usdt', label: 'USDT', color: 'var(--usdt-dot)', values: points.map((p) => p.usdt) },
      { key: 'euro', label: 'Euro BCV', color: 'var(--euro-dot)', values: points.map((p) => p.eur) },
      { key: 'bcv', label: 'BCV', color: 'var(--primary)', values: points.map((p) => p.bcv) },
    ],
    [points],
  );

  /* Calendario */
  const first = new Date(monthCursor.y, monthCursor.m, 1);
  const daysInMonth = new Date(monthCursor.y, monthCursor.m + 1, 0).getDate();
  // Lunes = 0 … Domingo = 6
  const startOffset = (first.getDay() + 6) % 7;

  const monthPoints = useMemo(() => {
    const map = new Map();
    for (const p of points) map.set(p.date, p);
    return map;
  }, [points]);

  const dayInThisMonth = (day) => {
    return `${monthCursor.y}-${String(monthCursor.m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  };

  const prevVar = (cur, prev) => (prev ? variation(cur, prev) : 0);

  const showNextBcvCard = previewingNext && nextBcv?.bcv != null;
  const showNextEurCard = previewingNext && nextBcv?.eur != null;
  const prevCardBcv = showNextBcvCard ? rates.bcv : points[points.length - 2]?.bcv;
  const prevCardEur = showNextEurCard ? rates.eur : points[points.length - 2]?.eur;
  const shownBcv = showNextBcvCard ? previewRates.bcv : rates.bcv;
  const shownEur = showNextEurCard ? previewRates.eur : rates.eur;

  return (
    <div className="rates-page">
      <div className="rates-head">
        <div className="rates-head__titles">
          <h1 className="t-headline">Tasas, Calendario y Gráficas</h1>
        </div>
        <div className="rates-head__actions">
          <button type="button" className="btn btn--soft" onClick={onAddCustom}>
            <Icon name="add" size={16} style={{ color: 'var(--primary)' }} />
            <span>Agregar tasa</span>
          </button>
          <button type="button" className="btn btn--soft" onClick={onEditRates}>
            <Icon name="edit" size={15} style={{ color: 'var(--primary)' }} />
            <span>Editar tasas</span>
          </button>
        </div>
      </div>

      <BcvNextToggle />

      {/* 3 tarjetas resumen */}
      <div className="summary-cards">
        <article className="rate-summary">
          <div className="rate-summary__top">
            <div className="rate-summary__name">
              <span className="dot dot--bcv" />
              BCV
              {showNextBcvCard ? <span className="rate-summary__tag">Próxima</span> : null}
            </div>
            <span className={`chip ${prevVar(shownBcv, prevCardBcv) >= 0 ? 'chip--tint-bcv' : 'chip--tint-euro'} num`}>
              {fmtPct(prevVar(shownBcv, prevCardBcv))}
            </span>
          </div>
          <div className="rate-summary__value num">{fmtNum(shownBcv)} Bs</div>
          <div className="rate-summary__gaps num">
            <span className="rate-summary__gap">Brecha BCV/USDT: {fmtNum(brechaBcvUsdt(previewRates), 2)}%</span>
            <span className="rate-summary__gap">Brecha BCV/EUR: {fmtNum(brechaBcvEur(previewRates), 2)}%</span>
          </div>
          <div className="rate-summary__prev num">
            {showNextBcvCard ? 'Hoy' : 'Día anterior'}: {fmtNum(prevCardBcv ?? shownBcv)} Bs
          </div>
        </article>

        <article className="rate-summary">
          <div className="rate-summary__top">
            <div className="rate-summary__name">
              <span className="dot dot--euro" />
              Euro BCV
              {showNextEurCard ? <span className="rate-summary__tag">Próxima</span> : null}
            </div>
            <span className={`chip ${prevVar(shownEur, prevCardEur) >= 0 ? 'chip--tint-euro' : 'chip--tint-bcv'} num`}>
              {fmtPct(prevVar(shownEur, prevCardEur))}
            </span>
          </div>
          <div className="rate-summary__value num">{fmtNum(shownEur)} Bs</div>
          <div className="rate-summary__gaps num">
            <span className="rate-summary__gap">Brecha BCV/EUR: {fmtNum(brechaBcvEur(previewRates), 2)}%</span>
          </div>
          <div className="rate-summary__prev num">
            {showNextEurCard ? 'Hoy' : 'Día anterior'}: {fmtNum(prevCardEur ?? shownEur)} Bs
          </div>
        </article>

        <article className="rate-summary">
          <div className="rate-summary__top">
            <div className="rate-summary__name">
              <span className="dot dot--usdt" />
              USDT
            </div>
            <span className={`chip ${prevVar(rates.usdt, points[points.length - 2]?.usdt) >= 0 ? 'chip--tint-usdt' : 'chip--tint-euro'} num`}>
              {fmtPct(prevVar(rates.usdt, points[points.length - 2]?.usdt))}
            </span>
          </div>
          <div className="rate-summary__value num">{fmtNum(rates.usdt)} Bs</div>
          <div className="rate-summary__gaps num">
            <span className="rate-summary__gap">Brecha BCV/USDT: {fmtNum(brechaBcvUsdt(previewRates), 2)}%</span>
          </div>
          <div className="rate-summary__prev num">
            Día anterior: {fmtNum(points[points.length - 2]?.usdt ?? rates.usdt)} Bs
          </div>
        </article>
      </div>

      <div className="page-grid">
        <div className="col-7">
          <section className="card card--elevated" aria-label="Gráfica comparativa">
            <div className="card__head">
              <div className="card__titles">
                <h2 className="t-title">Gráfica comparativa</h2>
                <span className="t-label-sm t-muted">Evolución BCV, Euro y USDT en Bs</span>
              </div>
              <div className="pill-tabs pill-tabs--3" role="tablist" aria-label="Rango de tiempo">
                {RANGES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    role="tab"
                    aria-selected={range === r.id}
                    className={`pill-tab${range === r.id ? ' is-active' : ''}`}
                    onClick={() => setRange(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="chart-wrap">
              <LineChart
                series={series}
                dates={points.map((p) => p.date)}
                height={240}
                loading={loading}
                fill
                ariaLabel="Gráfica comparativa de tasas BCV, Euro y USDT por fecha"
              />
            </div>

            <div className="chart-legend">
              <span className="chart-legend__item chart-legend__item--bcv num">
                <span className="dot dot--xs" style={{ background: 'currentColor' }} />
                BCV: {fmtNum(points[points.length - 1]?.bcv ?? rates.bcv)} Bs
              </span>
              <span className="chart-legend__item chart-legend__item--euro num">
                <span className="dot dot--xs" style={{ background: 'currentColor' }} />
                Euro BCV: {fmtNum(points[points.length - 1]?.eur ?? rates.eur)} Bs
              </span>
              <span className="chart-legend__item chart-legend__item--usdt num">
                <span className="dot dot--xs" style={{ background: 'currentColor' }} />
                USDT: {fmtNum(points[points.length - 1]?.usdt ?? rates.usdt)} Bs
              </span>
            </div>
            <p className="chart-hint">
              Pasa el cursor o toca la gráfica para ver el monto y la variación de cada fecha.
            </p>
          </section>
        </div>

        <div className="col-5">
          <section className="card card--elevated card--calendar" aria-label="Calendario de tasas">
            <div className="cal-head">
              <h2 className="t-title">
                {monthName(monthCursor.m).charAt(0).toUpperCase() + monthName(monthCursor.m).slice(1)}{' '}
                {monthCursor.y}
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--gutter-xs)' }}>
                <button
                  type="button"
                  className="btn btn--icon-sm btn--soft"
                  aria-label="Mes anterior"
                  onClick={() =>
                    setMonthCursor((c) => {
                      const d = new Date(c.y, c.m - 1, 1);
                      return { y: d.getFullYear(), m: d.getMonth() };
                    })
                  }
                >
                  <Icon name="chevron" size={16} style={{ transform: 'scaleX(-1)' }} />
                </button>
                <span className="t-label-sm t-muted">Toca un día</span>
                <button
                  type="button"
                  className="btn btn--icon-sm btn--soft"
                  aria-label="Mes siguiente"
                  onClick={() =>
                    setMonthCursor((c) => {
                      const d = new Date(c.y, c.m + 1, 1);
                      return { y: d.getFullYear(), m: d.getMonth() };
                    })
                  }
                >
                  <Icon name="chevron" size={16} />
                </button>
              </div>
            </div>

            <div className="cal-grid" role="grid">
              {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => (
                <div key={d} className="cal-dow">
                  {d}
                </div>
              ))}
              {Array.from({ length: startOffset }).map((_, i) => (
                <div key={`e${i}`} className="cal-day cal-day--empty" />
              ))}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const day = i + 1;
                const dateStr = dayInThisMonth(day);
                const pt = monthPoints.get(dateStr);
                const isFuture = dateStr > dayKey();
                const isSel = dateStr === selectedDate;
                const missing = Boolean(pt && !pt.published);
                return (
                  <button
                    key={dateStr}
                    type="button"
                    className={`cal-day${isSel ? ' is-selected' : ''}${isFuture ? ' cal-day--future' : ''}${missing && !isFuture ? ' has-missing' : ''}`}
                    onClick={() => setSelectedDate(dateStr)}
                    aria-pressed={isSel}
                    title={missing && !isFuture ? 'Sin publicación oficial (fin de semana o feriado)' : undefined}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            <div className="cal-legend">
              <span className="cal-legend__dot" aria-hidden="true" />
              Día sin publicación oficial
            </div>

            <div className="day-detail">
              <div className="day-detail__head">
                <span className="t-label">{fmtDayMonth(selectedDate)}</span>
                <span className="t-label" style={{ color: 'var(--primary)' }}>
                  {dayLoading
                    ? 'Cargando…'
                    : selected
                      ? selected.published === false
                        ? 'Sin publicación'
                        : 'Publicado'
                      : 'Sin datos'}
                </span>
              </div>
              {dayLoading ? (
                <p className="t-body t-muted">Cargando datos del día…</p>
              ) : selected ? (
                <div className="day-detail__rates">
                  <div className="day-rate day-rate--bcv">
                    <span className="day-rate__name">BCV</span>
                    <span className="day-rate__value">{fmtNum(selected.bcv)}</span>
                  </div>
                  <div className="day-rate day-rate--euro">
                    <span className="day-rate__name">Euro</span>
                    <span className="day-rate__value">{fmtNum(selected.eur)}</span>
                  </div>
                  <div className="day-rate day-rate--usdt">
                    <span className="day-rate__name">USDT</span>
                    <span className="day-rate__value">{fmtNum(selected.usdt)}</span>
                  </div>
                </div>
              ) : (
                <p className="t-body t-muted">
                  No hay datos disponibles para este día. Prueba con otro rango o fecha.
                </p>
              )}
              {selected && prevSelected ? (
                <p className="t-label-sm t-muted num day-detail__vs">
                  vs. día anterior: BCV {fmtPct(variation(selected.bcv, prevSelected.bcv))} · Euro{' '}
                  {fmtPct(variation(selected.eur, prevSelected.eur))} · USDT{' '}
                  {fmtPct(variation(selected.usdt, prevSelected.usdt))}
                </p>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
