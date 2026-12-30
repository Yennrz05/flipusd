import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as ratesService from '../services/ratesService';
import * as store from '../services/storageService';
import { isBcvUpdateWindow, vetDayKey } from '../utils/vet';

const AppContext = createContext(null);

let uidCounter = 0;
function uid(prefix = 'id') {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter}`;
}

/**
 * La app antes creaba una "Lista de precios" con 5 ítems de ejemplo.
 * Detectamos esa lista exacta para quitarla en equipos que ya la tengan guardada;
 * cualquier lista creada o editada por el usuario se conserva.
 */
const LEGACY_SEED_SIGNATURE = [
  ['Servicio de internet', 'Mensual', 25, 'BCV', 1, true],
  ['Recarga telefónica', '', 5, 'USDT', 1, true],
  ['Almuerzo', 'Para hoy', 12, 'BCV', 2, false],
  ['Taxi', '', 350, 'BS', 1, true],
  ['Producto variado', '', 7.2, 'EUR', 1, false],
];

function isLegacySeedList(list) {
  if (!list || list.title !== 'Lista de precios' || !Array.isArray(list.items)) return false;
  if (list.items.length !== LEGACY_SEED_SIGNATURE.length) return false;
  return LEGACY_SEED_SIGNATURE.every(([name, note, price, rate, qty, checked], i) => {
    const it = list.items[i];
    return (
      it &&
      it.name === name &&
      it.note === note &&
      it.price === price &&
      it.rate === rate &&
      it.qty === qty &&
      it.checked === checked
    );
  });
}

const EMPTY_STATE = {
  rates: { bcv: 948.46, eur: 1015.21, usdt: 1080.5, updatedAt: new Date().toISOString() },
  customRate: { name: 'Personalizada', value: 0, active: false },
  lists: [],
  activeListId: null,
  history: [],
};

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toPositive(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function toNonNegative(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function toNullablePositive(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function toNullableNumber(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asDateKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function asIsoDate(value, fallback) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : fallback;
}

function asNullableIsoDate(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;
}

function laterIso(a, b) {
  const ta = typeof a === 'string' ? Date.parse(a) : NaN;
  const tb = typeof b === 'string' ? Date.parse(b) : NaN;
  if (!Number.isFinite(ta)) return Number.isFinite(tb) ? b : a;
  if (!Number.isFinite(tb)) return a;
  return tb > ta ? b : a;
}

const USDT_REFRESH_MS = 60 * 60 * 1000;

/**
 * Guarda el valor USDT anterior cuando una consulta en vivo de Alcambio trae
 * una tasa distinta a la última guardada, para mostrar el indicador de cambio.
 * Si la consulta falla (se usa caché) se conserva el indicador existente.
 */
function usdtChangeTracking(prevRates, result) {
  if (result.usdtSource !== 'alcambio') {
    return {
      usdtPrev: prevRates.usdtPrev ?? null,
      usdtChangedAt: prevRates.usdtChangedAt ?? null,
    };
  }
  const prevValue = Number(prevRates.usdt);
  const nextValue = Number(result.usdt);
  const hasReliablePrev =
    Boolean(prevRates.usdtSource) &&
    prevRates.usdtSource !== 'mock' &&
    Number.isFinite(prevValue) &&
    prevValue > 0;
  const changed =
    hasReliablePrev &&
    Number.isFinite(nextValue) &&
    nextValue > 0 &&
    Math.round(prevValue * 100) !== Math.round(nextValue * 100);
  return changed
    ? {
        usdtPrev: prevValue,
        usdtChangedAt: result.usdtFetchedAt ?? new Date().toISOString(),
      }
    : { usdtPrev: null, usdtChangedAt: null };
}

function asStringId(value) {
  if (typeof value === 'string' && value) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

/** Valida las tasas guardadas para que un dato viejo o dañado no rompa la interfaz. */
function normalizeRates(raw) {
  const base = EMPTY_STATE.rates;
  const src = isObject(raw) ? raw : {};
  const rates = {
    bcv: toPositive(src.bcv, base.bcv),
    eur: toPositive(src.eur, base.eur),
    usdt: toPositive(src.usdt, base.usdt),
    bcvDate: asDateKey(src.bcvDate),
    eurDate: asDateKey(src.eurDate),
    updatedAt: asIsoDate(src.updatedAt, base.updatedAt),
    usdtSell: toNullablePositive(src.usdtSell),
    usdtBuy: toNullablePositive(src.usdtBuy),
    usdtSellChangePct: toNullableNumber(src.usdtSellChangePct),
    usdtBuyChangePct: toNullableNumber(src.usdtBuyChangePct),
    usdtChangePct: toNullableNumber(src.usdtChangePct),
    usdtAsset: typeof src.usdtAsset === 'string' ? src.usdtAsset : null,
    usdtPagesUsed: toNullableNumber(src.usdtPagesUsed),
    usdtEffectiveFrom: asNullableIsoDate(src.usdtEffectiveFrom),
    usdtUpdatedAt: asNullableIsoDate(src.usdtUpdatedAt),
    usdtFetchedAt: asNullableIsoDate(src.usdtFetchedAt),
    usdtSource: typeof src.usdtSource === 'string' ? src.usdtSource : null,
    usdtPrev: toNullablePositive(src.usdtPrev),
    usdtChangedAt: asNullableIsoDate(src.usdtChangedAt),
  };
  if (typeof src.source === 'string') rates.source = src.source;
  if (typeof src.manual === 'boolean') rates.manual = src.manual;
  return rates;
}

function normalizeCustomRate(raw) {
  if (!isObject(raw) || !raw.defined) return { ...EMPTY_STATE.customRate };
  return {
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Personalizada',
    value: toPositive(raw.value, 0),
    active: Boolean(raw.active),
    defined: true,
  };
}

function normalizeItem(raw) {
  if (!isObject(raw)) return null;
  return {
    id: asStringId(raw.id) ?? uid('item'),
    name: typeof raw.name === 'string' ? raw.name : 'Concepto',
    note: typeof raw.note === 'string' ? raw.note : '',
    price: toNonNegative(raw.price, 0),
    qty: toPositive(raw.qty, 1),
    rate: typeof raw.rate === 'string' && raw.rate ? raw.rate : 'BCV',
    checked: Boolean(raw.checked),
  };
}

/** Garantiza listas e ítems con la forma esperada por las pantallas. */
function normalizeLists(raw) {
  if (!Array.isArray(raw)) return [];
  const result = [];
  const usedListIds = new Set();
  for (const entry of raw) {
    if (!isObject(entry) || isLegacySeedList(entry)) continue;
    let id = asStringId(entry.id) ?? uid('list');
    while (usedListIds.has(id)) id = uid('list');
    usedListIds.add(id);

    const rawItems = Array.isArray(entry.items) ? entry.items : [];
    const items = [];
    const usedItemIds = new Set();
    for (const rawItem of rawItems) {
      const item = normalizeItem(rawItem);
      if (!item) continue;
      while (usedItemIds.has(item.id)) item.id = uid('item');
      usedItemIds.add(item.id);
      items.push(item);
    }

    const now = new Date().toISOString();
    result.push({
      id,
      title: typeof entry.title === 'string' && entry.title.trim() ? entry.title : 'Nueva lista',
      budget: toPositive(entry.budget, 0),
      createdAt: asIsoDate(entry.createdAt, now),
      updatedAt: asIsoDate(entry.updatedAt, now),
      items,
    });
  }
  return result;
}

function normalizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const result = [];
  const usedIds = new Set();
  for (const entry of raw) {
    if (!isObject(entry)) continue;
    let id = asStringId(entry.id) ?? uid('hist');
    while (usedIds.has(id)) id = uid('hist');
    usedIds.add(id);

    const record = { ...entry, id };
    if (isObject(record.snapshot)) {
      record.snapshot = { ...record.snapshot };
    } else if (record.snapshot != null) {
      delete record.snapshot;
    }
    if (typeof record.createdAt !== 'string' || !record.createdAt) {
      record.createdAt = new Date().toISOString();
    }
    result.push(record);
  }
  return result;
}

/** Limpia y valida la tasa del siguiente día guardada para uso sin conexión. */
function normalizeNextBcv(raw) {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(String(raw.date || ''))) return null;
  const bcv = Number(raw.bcv);
  const eur = Number(raw.eur);
  const hasBcv = Number.isFinite(bcv) && bcv > 0;
  const hasEur = Number.isFinite(eur) && eur > 0;
  if (!hasBcv && !hasEur) return null;
  return {
    date: raw.date,
    bcvDate: raw.bcvDate || (hasBcv ? raw.date : null),
    eurDate: raw.eurDate || (hasEur ? raw.date : null),
    bcv: hasBcv ? bcv : null,
    eur: hasEur ? eur : null,
    fetchedAt: raw.fetchedAt || null,
  };
}

/**
 * Si el día de la tasa del siguiente día ya llegó, la promovemos a tasa
 * vigente (funciona aunque el usuario esté sin conexión).
 */
function promoteNextIntoRates(rates, nextBcv, today) {
  if (!nextBcv || nextBcv.date > today) return { rates, nextBcv };
  const bcvDate = nextBcv.bcvDate || nextBcv.date;
  const eurDate = nextBcv.eurDate || nextBcv.date;
  const promoteBcv = nextBcv.bcv != null && (!rates.bcvDate || bcvDate >= rates.bcvDate);
  const promoteEur = nextBcv.eur != null && (!rates.eurDate || eurDate >= rates.eurDate);
  if (!promoteBcv && !promoteEur) return { rates, nextBcv: null };
  const stamped = new Date(`${nextBcv.date}T00:00:00-04:00`);
  return {
    nextBcv: null,
    rates: {
      ...rates,
      ...(promoteBcv ? { bcv: nextBcv.bcv, bcvDate } : {}),
      ...(promoteEur ? { eur: nextBcv.eur, eurDate } : {}),
      updatedAt: Number.isNaN(stamped.getTime()) ? rates.updatedAt : stamped.toISOString(),
    },
  };
}

/**
 * Lee y sanea todo lo persistido en el dispositivo. Así una lista antigua sin
 * `items`, un historial corrupto o una tasa inválida no dejan la app en blanco.
 */
function normalizeState(raw) {
  const rates = normalizeRates(raw.rates);
  // La tasa propia solo se muestra si fue definida explícitamente por el usuario.
  const customRate = normalizeCustomRate(raw.customRate);
  const lists = normalizeLists(raw.lists);
  const storedActiveId = asStringId(raw.activeListId);
  const activeListId = lists.some((l) => l.id === storedActiveId)
    ? storedActiveId
    : (lists[0]?.id ?? null);
  const history = normalizeHistory(raw.history);
  const nextBcv = normalizeNextBcv(raw.nextBcv);
  const promoted = promoteNextIntoRates(rates, nextBcv, vetDayKey());
  return {
    rates: promoted.rates,
    customRate,
    lists,
    activeListId,
    history,
    nextBcv: promoted.nextBcv,
  };
}

function readPersistedState() {
  return normalizeState({
    rates: store.load('rates', null),
    customRate: store.load('customRate', null),
    lists: store.load('lists', []),
    activeListId: store.load('activeListId', null),
    history: store.load('history', []),
    nextBcv: store.load('nextBcv', null),
  });
}

export function AppProvider({ children }) {
  const [state, setState] = useState(readPersistedState);

  const [isOnline, setIsOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [ratesNotice, setRatesNotice] = useState(null);
  const [ratesSource, setRatesSource] = useState('cache');
  const [isRefreshingRates, setIsRefreshingRates] = useState(false);
  const [showNextBcv, setShowNextBcv] = useState(false);
  const [isCheckingNext, setIsCheckingNext] = useState(false);
  const [vetTick, setVetTick] = useState(() => Date.now());

  // Ref de estado para snapshots en historial sin stale closures.
  const stateRef = useRef(state);
  stateRef.current = state;
  const checkingNextRef = useRef(false);

  // Reloj de Venezuela: abre la ventana de consulta a las 4:00 p. m. y
  // detecta el cambio de día para promover la tasa siguiente.
  useEffect(() => {
    const id = setInterval(() => setVetTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const vetToday = vetDayKey(new Date(vetTick));
  const bcvWindow = isBcvUpdateWindow(new Date(vetTick));
  const bcvNextAvailable = Boolean(state.nextBcv && state.nextBcv.date > vetToday);
  const bcvNextVisible = bcvWindow || bcvNextAvailable;
  const previewingNext = showNextBcv && bcvNextAvailable;
  const previewRates = useMemo(() => {
    if (!previewingNext || !state.nextBcv) return state.rates;
    return {
      ...state.rates,
      bcv: state.nextBcv.bcv ?? state.rates.bcv,
      eur: state.nextBcv.eur ?? state.rates.eur,
    };
  }, [previewingNext, state.nextBcv, state.rates]);

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  // Persistencia reactiva.
  useEffect(() => {
    store.save('rates', state.rates);
    store.save('customRate', state.customRate);
    store.save('lists', state.lists);
    store.save('activeListId', state.activeListId);
    store.save('history', state.history);
    store.save('nextBcv', state.nextBcv);
  }, [state]);

  /** Carga / recarga de tasas: API real con fallback notificado. */
  const syncRates = useCallback(async () => {
    setIsRefreshingRates(true);
    try {
      const result = await ratesService.getRates();
      const today = vetDayKey();
      const usdtPatch = {
        usdt: result.usdt,
        usdtSell: result.usdtSell ?? null,
        usdtBuy: result.usdtBuy ?? null,
        usdtSellChangePct: result.usdtSellChangePct ?? null,
        usdtBuyChangePct: result.usdtBuyChangePct ?? null,
        usdtChangePct: result.usdtChangePct ?? null,
        usdtAsset: result.usdtAsset ?? null,
        usdtPagesUsed: result.usdtPagesUsed ?? null,
        usdtEffectiveFrom: result.usdtEffectiveFrom ?? null,
        usdtUpdatedAt: result.usdtUpdatedAt ?? null,
        usdtFetchedAt: result.usdtFetchedAt ?? null,
        usdtSource: result.usdtSource ?? null,
      };
      setState((s) => {
        const next = s.nextBcv && s.nextBcv.date <= today ? null : s.nextBcv;
        const stateDate = s.rates.bcvDate || '';
        const resultDate = result.bcvDate || '';
        const usdtTracking = usdtChangeTracking(s.rates, result);
        // Si ya tenemos una tasa con fecha más reciente (por ejemplo la promovida
        // al cambiar el día), no retrocedemos BCV/Euro, pero sí actualizamos USDT.
        if (stateDate && (!resultDate || stateDate > resultDate)) {
          return {
            ...s,
            nextBcv: next,
            rates: {
              ...s.rates,
              ...usdtPatch,
              ...usdtTracking,
              updatedAt: laterIso(s.rates.updatedAt, result.updatedAt),
              source: result.source,
            },
          };
        }
        return {
          ...s,
          nextBcv: next,
          rates: {
            ...usdtPatch,
            ...usdtTracking,
            bcv: result.bcv,
            eur: result.eur,
            bcvDate: result.bcvDate ?? s.rates.bcvDate ?? null,
            eurDate: result.eurDate ?? s.rates.eurDate ?? null,
            updatedAt: result.updatedAt,
            source: result.source,
          },
        };
      });
      setRatesSource(result.source);
      setRatesNotice(result.notice ?? null);
      return result;
    } finally {
      setIsRefreshingRates(false);
    }
  }, []);

  useEffect(() => {
    syncRates();
  }, [syncRates]);

  // La tasa USDT se vuelve a consultar cada hora mientras la app esté abierta.
  useEffect(() => {
    const id = setInterval(() => {
      if (navigator.onLine) syncRates();
    }, USDT_REFRESH_MS);
    return () => clearInterval(id);
  }, [syncRates]);

  // Al volver a la app/PWA (pestaña visible) se consulta de nuevo la tasa USDT
  // y las tasas oficiales; si falla la red se conserva la última consulta.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) syncRates();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [syncRates]);

  /**
   * Consulta si el BCV ya publicó la tasa del siguiente día hábil.
   * Sin conexión devuelve la última tasa siguiente guardada (si sigue vigente).
   */
  const checkNextBcv = useCallback(async ({ silent = false } = {}) => {
    if (checkingNextRef.current) {
      const today = vetDayKey();
      const cached = stateRef.current.nextBcv;
      return cached && cached.date > today
        ? { available: true, next: cached, fromCache: true, busy: true }
        : { available: false, busy: true };
    }
    checkingNextRef.current = true;
    if (!silent) setIsCheckingNext(true);
    try {
      const latest = await ratesService.fetchLatestOfficialRates();
      const today = vetDayKey();
      const bcvFuture = latest.bcv != null && latest.bcvDate && latest.bcvDate > today;
      const eurFuture = latest.eur != null && latest.eurDate && latest.eurDate > today;
      if (bcvFuture || eurFuture) {
        const bcvDate = bcvFuture ? latest.bcvDate : null;
        const eurDate = eurFuture ? latest.eurDate : null;
        const next = normalizeNextBcv({
          date: [bcvDate, eurDate].filter(Boolean).sort().pop(),
          bcvDate,
          eurDate,
          bcv: bcvFuture ? latest.bcv : null,
          eur: eurFuture ? latest.eur : null,
          fetchedAt: new Date().toISOString(),
        });
        setState((s) => ({ ...s, nextBcv: next }));
        return { available: true, next, fromCache: false };
      }
      const cached = stateRef.current.nextBcv;
      if (cached && cached.date > today) {
        return { available: true, next: cached, fromCache: true };
      }
      return { available: false, reason: 'pending' };
    } catch {
      const today = vetDayKey();
      const cached = stateRef.current.nextBcv;
      if (cached && cached.date > today) {
        return { available: true, next: cached, fromCache: true };
      }
      return { available: false, reason: 'offline' };
    } finally {
      checkingNextRef.current = false;
      setIsCheckingNext(false);
    }
  }, []);

  // Análisis automático entre las 4:00 p. m. y la medianoche (hora Venezuela).
  useEffect(() => {
    if (!isOnline || !bcvWindow) return undefined;
    checkNextBcv({ silent: true });
    const id = setInterval(() => checkNextBcv({ silent: true }), 120000);
    return () => clearInterval(id);
  }, [isOnline, bcvWindow, checkNextBcv]);

  // Al cambiar el día en Venezuela, la tasa publicada pasa a ser la vigente.
  const prevVetDayRef = useRef(vetToday);
  useEffect(() => {
    if (prevVetDayRef.current === vetToday) return;
    prevVetDayRef.current = vetToday;
    setShowNextBcv(false);
    setState((s) => {
      const promoted = promoteNextIntoRates(s.rates, s.nextBcv, vetToday);
      return { ...s, rates: promoted.rates, nextBcv: promoted.nextBcv };
    });
    syncRates();
  }, [vetToday, syncRates]);

  const updateRates = useCallback((patch, { manual = true } = {}) => {
    const today = vetDayKey();
    const now = new Date().toISOString();
    const editsUsdt = patch.usdt != null && patch.usdtSell == null && patch.usdtBuy == null;
    setState((s) => ({
      ...s,
      rates: {
        ...s.rates,
        ...patch,
        bcvDate: patch.bcv != null ? today : s.rates.bcvDate,
        eurDate: patch.eur != null ? today : s.rates.eurDate,
        ...(editsUsdt
          ? {
              usdtSell: null,
              usdtBuy: null,
              usdtSellChangePct: null,
              usdtBuyChangePct: null,
              usdtChangePct: null,
              usdtAsset: null,
              usdtPagesUsed: null,
              usdtEffectiveFrom: null,
              usdtUpdatedAt: now,
              usdtFetchedAt: null,
              usdtSource: 'manual',
              usdtPrev: null,
              usdtChangedAt: null,
            }
          : {}),
        manual,
        updatedAt: patch.updatedAt ?? now,
      },
    }));
    if (manual) {
      ratesService.setAnchorRates(patch);
      setRatesNotice(null);
      setRatesSource('manual');
    }
  }, []);

  const setCustomRate = useCallback((patch) => {
    setState((s) => ({
      ...s,
      customRate: { ...s.customRate, ...patch },
    }));
  }, []);

  /* ---------------- Listas ---------------- */

  const activeList = useMemo(
    () => state.lists.find((l) => l.id === state.activeListId) ?? state.lists[0] ?? null,
    [state.lists, state.activeListId],
  );

  const setActiveListId = useCallback((id) => setState((s) => ({ ...s, activeListId: id })), []);

  const addList = useCallback((title = 'Nueva lista', items = []) => {
    const list = {
      id: uid('list'),
      title,
      budget: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      items,
    };
    setState((s) => ({ ...s, lists: [list, ...s.lists], activeListId: list.id }));
    return list.id;
  }, []);

  const updateList = useCallback((listId, patch) => {
    setState((s) => ({
      ...s,
      lists: s.lists.map((l) =>
        l.id === listId ? { ...l, ...patch, updatedAt: new Date().toISOString() } : l,
      ),
    }));
  }, []);

  const duplicateList = useCallback((listId) => {
    setState((s) => {
      const src = s.lists.find((l) => l.id === listId);
      if (!src) return s;
      const copy = {
        ...src,
        id: uid('list'),
        title: `${src.title} (copia)`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        items: src.items.map((it) => ({ ...it, id: uid('item') })),
      };
      return { ...s, lists: [copy, ...s.lists], activeListId: copy.id };
    });
  }, []);

  const deleteList = useCallback((listId) => {
    setState((s) => {
      const lists = s.lists.filter((l) => l.id !== listId);
      return {
        ...s,
        lists,
        activeListId: s.activeListId === listId ? (lists[0]?.id ?? null) : s.activeListId,
      };
    });
  }, []);

  const addItem = useCallback((listId, item) => {
    setState((s) => ({
      ...s,
      lists: s.lists.map((l) =>
        l.id === listId
          ? {
              ...l,
              updatedAt: new Date().toISOString(),
              items: [...l.items, { id: uid('item'), checked: false, qty: 1, rate: 'BCV', note: '', ...item }],
            }
          : l,
      ),
    }));
  }, []);

  const updateItem = useCallback((listId, itemId, patch) => {
    setState((s) => ({
      ...s,
      lists: s.lists.map((l) =>
        l.id === listId
          ? {
              ...l,
              updatedAt: new Date().toISOString(),
              items: l.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
            }
          : l,
      ),
    }));
  }, []);

  const removeItem = useCallback((listId, itemId) => {
    setState((s) => ({
      ...s,
      lists: s.lists.map((l) =>
        l.id === listId
          ? {
              ...l,
              updatedAt: new Date().toISOString(),
              items: l.items.filter((it) => it.id !== itemId),
            }
          : l,
      ),
    }));
  }, []);

  /* ---------------- Historial ---------------- */

  const pushHistory = useCallback((entry) => {
    const snap = stateRef.current.rates;
    const record = {
      id: uid('hist'),
      createdAt: new Date().toISOString(),
      snapshot: {
        bcv: snap.bcv,
        eur: snap.eur,
        usdt: snap.usdt,
        propia: stateRef.current.customRate.value,
        propiaName: stateRef.current.customRate.name,
      },
      ...entry,
    };
    setState((s) => ({ ...s, history: [record, ...s.history].slice(0, 300) }));
    return record.id;
  }, []);

  const removeHistory = useCallback((id) => {
    setState((s) => ({ ...s, history: s.history.filter((h) => h.id !== id) }));
  }, []);

  const clearHistory = useCallback(() => setState((s) => ({ ...s, history: [] })), []);

  const importData = useCallback((payload) => {
    const res = store.importAll(payload);
    if (res.ok) setState(readPersistedState());
    return res;
  }, []);

  const exportData = useCallback(() => store.exportAll(), []);

  const value = useMemo(
    () => ({
      ...state,
      isOnline,
      ratesNotice,
      ratesSource,
      isRefreshingRates,
      showNextBcv,
      setShowNextBcv,
      checkNextBcv,
      isCheckingNext,
      bcvNextVisible,
      previewingNext,
      previewRates,
      syncRates,
      updateRates,
      setCustomRate,
      activeList,
      setActiveListId,
      addList,
      updateList,
      duplicateList,
      deleteList,
      addItem,
      updateItem,
      removeItem,
      pushHistory,
      removeHistory,
      clearHistory,
      exportData,
      importData,
    }),
    [
      state,
      isOnline,
      ratesNotice,
      ratesSource,
      isRefreshingRates,
      showNextBcv,
      checkNextBcv,
      isCheckingNext,
      bcvNextVisible,
      previewingNext,
      previewRates,
      syncRates,
      updateRates,
      setCustomRate,
      activeList,
      setActiveListId,
      addList,
      updateList,
      duplicateList,
      deleteList,
      addItem,
      updateItem,
      removeItem,
      pushHistory,
      removeHistory,
      clearHistory,
      exportData,
      importData,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp debe usarse dentro de <AppProvider>');
  return ctx;
}
