/**
 * ratesService — Fuente de datos de tasas (FlipUSD).
 *
 * API real (DolarAPI Venezuela):
 *   - https://ve.dolarapi.com/v1/dolares                  → oficial (BCV) + paralelo (USDT P2P)
 *   - https://ve.dolarapi.com/v1/euros/oficial             → Euro oficial
 *   - https://ve.dolarapi.com/v1/historicos/dolares/{fecha} → histórico diario de dólares
 *   - https://ve.dolarapi.com/v1/historicos/euros/{fecha}   → histórico diario de euros
 *
 * El histórico se consulta día por día (fecha en formato YYYY/MM/DD), se cachea
 * en memoria y en localStorage para que cambiar de rango (1S / 1M / 3M) sea
 * instantáneo y la app siga funcionando sin red. Si la API falla y no hay caché,
 * se usa una serie simulada de respaldo.
 *
 * Contrato de datos:
 *   rates = { bcv, eur, usdt, updatedAt: ISO string }
 *   punto histórico = { date: 'YYYY-MM-DD', bcv, eur, usdt, published }
 */

import { load, save } from './storageService';

const API_DOLLARS = 'https://ve.dolarapi.com/v1/dolares';
const API_EURO = 'https://ve.dolarapi.com/v1/euros/oficial';
// Última tasa publicada, aunque su fecha valor sea del siguiente día hábil.
const API_DOLLAR_LATEST = 'https://ve.dolarapi.com/v1/dolares/oficial/ultimo';
const API_EURO_LATEST = 'https://ve.dolarapi.com/v1/euros/oficial/ultimo';
const API_DOLLAR_HISTORY = 'https://ve.dolarapi.com/v1/historicos/dolares';
const API_EURO_HISTORY = 'https://ve.dolarapi.com/v1/historicos/euros';
const TIMEOUT_MS = 8000;
const CACHE_KEY = 'ratesCache';
const HISTORY_CACHE_KEY = 'historyCache';
const TODAY_TTL_MS = 5 * 60 * 1000;
const HISTORY_CONCURRENCY = 6;
const HISTORY_CACHE_LIMIT = 260;

/** Últimos valores conocidos (mock de respaldo). Se recalcan contra el ancla viva. */
const BASE = {
  bcv: 948.46,
  eur: 1015.21,
  usdt: 1080.5,
};

/** Ancla de la serie histórica de respaldo: se actualiza con cada tasa real recibida. */
let anchor = { ...BASE };

function round2(n) {
  return Math.round(n * 100) / 100;
}

/** Pequeño generador pseudo-aleatorio estable (por índice). */
function seededNoise(i, salt = 1) {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1; // [-1, 1)
}

/* ------------------------------------------------------------------ */
/* Utilidades de fechas locales (YYYY-MM-DD)                           */
/* ------------------------------------------------------------------ */

function keyFromDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseKey(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return Number.isNaN(date.getTime()) ? null : date;
}

function todayKey() {
  return keyFromDate(new Date());
}

function offsetKey(dateStr, deltaDays) {
  const d = parseKey(dateStr);
  if (!d) return null;
  d.setDate(d.getDate() + deltaDays);
  return keyFromDate(d);
}

/* ------------------------------------------------------------------ */
/* Serie simulada de respaldo (solo si la API y la caché fallan)       */
/* ------------------------------------------------------------------ */

export function buildMockHistory(days = 90) {
  const points = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const idx = days - i;
    const t = idx - days; // negativo en el pasado, 0 hoy

    // Deriva suave al alza + volatilidad diaria visible en la gráfica.
    const bcv = round2(anchor.bcv + t * 0.35 + seededNoise(idx, 1) * anchor.bcv * 0.005);
    const eur = round2(anchor.eur + t * 0.42 + seededNoise(idx, 2) * anchor.eur * 0.005);
    const usdt = round2(anchor.usdt + t * 0.52 + seededNoise(idx, 3) * anchor.usdt * 0.006);

    // ~1 de cada 12 días no hubo publicación oficial.
    const published = !(idx % 12 === 5);

    points.push({
      date: keyFromDate(d),
      bcv,
      eur,
      usdt,
      published,
    });
  }

  const last = points[points.length - 1];
  if (last) {
    last.bcv = anchor.bcv;
    last.eur = anchor.eur;
    last.usdt = anchor.usdt;
    last.published = true;
  }
  return points;
}

let fallbackHistory = buildMockHistory(90);

function fallbackFor(days) {
  if (fallbackHistory.length >= days) {
    return fallbackHistory.slice(-days).map((p) => ({ ...p }));
  }
  return buildMockHistory(days);
}

/** Fija el ancla (tasas vivas) y regenera la serie de respaldo. */
export function setAnchorRates(rates) {
  if (!rates) return;
  anchor = {
    bcv: Number(rates.bcv) || anchor.bcv,
    eur: Number(rates.eur) || anchor.eur,
    usdt: Number(rates.usdt) || anchor.usdt,
  };
  fallbackHistory = buildMockHistory(Math.max(90, fallbackHistory.length));
}

/* ------------------------------------------------------------------ */
/* Caché del histórico diario                                          */
/* ------------------------------------------------------------------ */

const historyCache = new Map();
const inflightDays = new Map();

(function hydrateHistoryCache() {
  const stored = load(HISTORY_CACHE_KEY, null);
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return;
  for (const [date, entry] of Object.entries(stored)) {
    if (!parseKey(date) || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const bcv = num(entry.bcv);
    const eur = num(entry.eur);
    const usdt = num(entry.usdt);
    if (!bcv && !eur && !usdt) continue;
    historyCache.set(date, {
      date,
      bcv,
      eur,
      usdt,
      published: entry.published === true,
      partial: Boolean(entry.partial),
      fetchedAt: Number.isFinite(Number(entry.fetchedAt)) ? Number(entry.fetchedAt) : null,
    });
  }
})();

function persistHistoryCache() {
  const entries = [...historyCache.values()]
    .filter((e) => e && parseKey(e.date))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-HISTORY_CACHE_LIMIT);
  const obj = {};
  for (const e of entries) obj[e.date] = e;
  save(HISTORY_CACHE_KEY, obj);
}

/* ------------------------------------------------------------------ */
/* Fetch de la API real con timeout                                    */
/* ------------------------------------------------------------------ */

async function fetchJson(url, timeoutMs = TIMEOUT_MS, { allow404 = false } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (allow404 && res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function pickRate(payload, fuente) {
  const list = Array.isArray(payload) ? payload : payload ? [payload] : [];
  const item = list.find((x) => x?.fuente === fuente);
  return num(item?.promedio);
}

/** Extrae la fecha valor (YYYY-MM-DD) de un campo fechaActualizacion. */
function dateKeyFromStamp(stamp) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(stamp || ''));
  return m ? m[1] : null;
}

function officialItem(payload) {
  const list = Array.isArray(payload) ? payload : payload ? [payload] : [];
  return list.find((x) => x?.fuente === 'oficial') ?? list[0] ?? null;
}

/**
 * Descarga las 3 tasas actuales desde DolarAPI.
 * Lanza error si algo falla (red, CORS, payload inválido).
 */
export async function fetchLiveRates() {
  const [dolares, euro] = await Promise.all([fetchJson(API_DOLLARS), fetchJson(API_EURO)]);

  const list = Array.isArray(dolares) ? dolares : [dolares];
  const oficial = list.find((d) => d?.fuente === 'oficial') ?? list[0];
  const paralelo = list.find((d) => d?.fuente === 'paralelo') ?? null;

  const bcv = num(oficial?.promedio);
  const usdt = num(paralelo?.promedio);
  const eur = num(euro?.promedio);

  if (!bcv || !usdt || !eur) {
    throw new Error('Respuesta de la API incompleta');
  }

  const stamps = [oficial?.fechaActualizacion, paralelo?.fechaActualizacion, euro?.fechaActualizacion]
    .filter(Boolean)
    .map((s) => new Date(s).getTime())
    .filter((t) => Number.isFinite(t));

  return {
    bcv,
    eur,
    usdt,
    bcvDate: dateKeyFromStamp(oficial?.fechaActualizacion),
    eurDate: dateKeyFromStamp(euro?.fechaActualizacion),
    updatedAt: stamps.length ? new Date(Math.max(...stamps)).toISOString() : new Date().toISOString(),
  };
}

/**
 * Consulta la última tasa oficial publicada por el BCV (dólar y euro).
 * Entre las 4:00 y 5:00 p. m. (hora Venezuela) el BCV publica la tasa del
 * siguiente día hábil: estos endpoints la exponen con su fecha valor futura.
 * Devuelve `null` en cada tasa que no esté disponible.
 */
export async function fetchLatestOfficialRates() {
  const [dolarRes, euroRes] = await Promise.allSettled([
    fetchJson(API_DOLLAR_LATEST),
    fetchJson(API_EURO_LATEST),
  ]);

  if (dolarRes.status === 'rejected' && euroRes.status === 'rejected') {
    throw dolarRes.reason ?? new Error('Red no disponible');
  }

  const dolar = dolarRes.status === 'fulfilled' ? officialItem(dolarRes.value) : null;
  const euro = euroRes.status === 'fulfilled' ? officialItem(euroRes.value) : null;

  return {
    bcv: num(dolar?.promedio),
    eur: num(euro?.promedio),
    bcvDate: dateKeyFromStamp(dolar?.fechaActualizacion),
    eurDate: dateKeyFromStamp(euro?.fechaActualizacion),
  };
}

/* ------------------------------------------------------------------ */
/* Histórico real día por día                                          */
/* ------------------------------------------------------------------ */

/**
 * Obtiene (o reutiliza de caché) las cotizaciones de un día concreto usando
 * `/v1/historicos/dolares/{fecha}` y `/v1/historicos/euros/{fecha}`.
 * La fecha viaja como YYYY/MM/DD tal como exige la API.
 */
async function fetchHistoryDay(dateStr) {
  const cached = historyCache.get(dateStr);
  const isToday = dateStr === todayKey();
  const staleToday = isToday && Date.now() - (cached?.fetchedAt ?? 0) > TODAY_TTL_MS;
  // Caché válida: los días pasados no cambian y el día de hoy se refresca cada 5 min.
  if (cached && !cached.partial && !staleToday) return cached;

  const inflight = inflightDays.get(dateStr);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const path = dateStr.replaceAll('-', '/');
      const [dolarRes, euroRes] = await Promise.allSettled([
        fetchJson(`${API_DOLLAR_HISTORY}/${path}`, TIMEOUT_MS, { allow404: true }),
        fetchJson(`${API_EURO_HISTORY}/${path}`, TIMEOUT_MS, { allow404: true }),
      ]);

      if (dolarRes.status === 'rejected' && euroRes.status === 'rejected') {
        throw dolarRes.reason ?? new Error('Red no disponible');
      }

      const dolarData = dolarRes.status === 'fulfilled' ? dolarRes.value : null;
      const euroData = euroRes.status === 'fulfilled' ? euroRes.value : null;

      const bcv = pickRate(dolarData, 'oficial');
      const usdt = pickRate(dolarData, 'paralelo');
      const eur = pickRate(euroData, 'oficial');

      const partial = dolarRes.status === 'rejected' || euroRes.status === 'rejected';
      const entry = {
        date: dateStr,
        bcv: bcv == null ? null : round2(bcv),
        eur: eur == null ? null : round2(eur),
        usdt: usdt == null ? null : round2(usdt),
        published: bcv != null,
        partial,
        fetchedAt: Date.now(),
      };
      historyCache.set(dateStr, entry);
      return entry;
    } catch (err) {
      if (cached) return cached;
      throw err;
    }
  })();

  inflightDays.set(dateStr, promise);
  try {
    return await promise;
  } finally {
    if (inflightDays.get(dateStr) === promise) inflightDays.delete(dateStr);
  }
}

async function safeFetchDay(dateStr) {
  try {
    return await fetchHistoryDay(dateStr);
  } catch {
    return null;
  }
}

async function mapLimit(items, limit, fn) {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(Math.max(limit, 1), items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor;
      cursor += 1;
      await fn(items[i], i);
    }
  });
  await Promise.all(workers);
}

/**
 * Rellena los días sin publicación oficial con el último valor conocido
 * (fines de semana / feriados), manteniendo la línea continua.
 */
function buildPoints(dates) {
  let bcv = anchor.bcv;
  let eur = anchor.eur;
  let usdt = anchor.usdt;

  return dates.map((date) => {
    const day = historyCache.get(date) ?? null;
    if (day?.bcv != null) bcv = day.bcv;
    if (day?.eur != null) eur = day.eur;
    if (day?.usdt != null) usdt = day.usdt;

    return {
      date,
      bcv: round2(bcv),
      eur: round2(eur),
      usdt: round2(usdt),
      published: day?.published ?? false,
    };
  });
}

/**
 * Descarga `count` días terminando en `endKey` (incluido) y devuelve sus puntos.
 * Si el primer día del rango no tuvo publicación oficial, busca hacia atrás
 * (hasta 7 días) para arrastrar la última tasa oficial conocida.
 */
async function fetchPointsEndingAt(endKey, count) {
  const dates = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = offsetKey(endKey, -i);
    if (d) dates.push(d);
  }
  if (!dates.length) return null;

  await mapLimit(dates, HISTORY_CONCURRENCY, async (d) => {
    await safeFetchDay(d);
  });

  const first = historyCache.get(dates[0]);
  const needLookback = !first || first.bcv == null || first.eur == null;
  const lookback = [];
  if (needLookback) {
    for (let k = 1; k <= 7; k++) {
      const d = offsetKey(dates[0], -k);
      if (!d) break;
      const entry = await safeFetchDay(d);
      lookback.unshift(d);
      if (entry && entry.bcv != null && entry.eur != null) break;
    }
  }

  persistHistoryCache();

  const anyReal = dates.some((d) => {
    const e = historyCache.get(d);
    return e && (e.bcv != null || e.eur != null || e.usdt != null);
  });
  if (!anyReal) return null;

  const points = buildPoints([...lookback, ...dates]);
  return points.slice(-count);
}

/* ------------------------------------------------------------------ */
/* Interfaz pública con fallback                                       */
/* ------------------------------------------------------------------ */

function cachedRates() {
  const raw = load(CACHE_KEY, null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const bcv = num(raw.bcv);
  const eur = num(raw.eur);
  const usdt = num(raw.usdt);
  if (!bcv || !eur || !usdt) return null;
  return {
    bcv,
    eur,
    usdt,
    bcvDate: typeof raw.bcvDate === 'string' ? raw.bcvDate : null,
    eurDate: typeof raw.eurDate === 'string' ? raw.eurDate : null,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    fetchedAt: typeof raw.fetchedAt === 'string' ? raw.fetchedAt : null,
  };
}

function persistCache(rates) {
  save(CACHE_KEY, { ...rates, fetchedAt: new Date().toISOString() });
}

/**
 * Tasas actuales: intenta la API real y cae a la última guardada si falla.
 * `notice` trae el mensaje a mostrar al usuario cuando no se pudo actualizar.
 */
export async function getRates() {
  try {
    const live = await fetchLiveRates();
    persistCache(live);
    setAnchorRates(live);
    return { ...live, source: 'api', stale: false, notice: null };
  } catch {
    const cached = cachedRates();
    if (cached?.bcv) {
      setAnchorRates(cached);
      return {
        bcv: cached.bcv,
        eur: cached.eur,
        usdt: cached.usdt,
        bcvDate: cached.bcvDate ?? null,
        eurDate: cached.eurDate ?? null,
        updatedAt: cached.updatedAt ?? cached.fetchedAt ?? new Date().toISOString(),
        source: 'cache',
        stale: true,
        notice:
          'No se pudo contactar la API de tasas. Se usa la última tasa guardada en este dispositivo.',
      };
    }
    const mock = {
      bcv: anchor.bcv,
      eur: anchor.eur,
      usdt: anchor.usdt,
      updatedAt: new Date().toISOString(),
    };
    setAnchorRates(mock);
    return {
      ...mock,
      source: 'mock',
      stale: true,
      notice: 'Sin conexión con la API de tasas y sin respaldo local. Se muestran tasas de referencia.',
    };
  }
}

/** Reintenta la actualización (mismo comportamiento que getRates). */
export async function refreshRates() {
  return getRates();
}

/**
 * Serie histórica real (para gráficas y calendario).
 * @param {'1S'|'1M'|'3M'|number} range
 */
export async function getRateHistory(range = '1M') {
  const days = range === '1S' ? 7 : range === '1M' ? 30 : range === '3M' ? 90 : Math.max(1, Number(range) || 30);
  const pts = await fetchPointsEndingAt(todayKey(), days);
  if (pts && pts.length) return pts;
  return fallbackFor(days);
}

/** Punto de un día concreto (YYYY-MM-DD), consultado a la API si hace falta. */
export async function getRatesForDay(dateStr) {
  if (!parseKey(dateStr)) return null;
  if (dateStr > todayKey()) return null;
  const pts = await fetchPointsEndingAt(dateStr, 1);
  if (pts?.[0]) return pts[0];
  const fb = fallbackHistory.find((p) => p.date === dateStr) ?? null;
  return fb ? { ...fb } : null;
}
