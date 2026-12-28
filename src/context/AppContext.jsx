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

const AppContext = createContext(null);

let uidCounter = 0;
function uid(prefix = 'id') {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter}`;
}

function seedList() {
  return {
    id: uid('list'),
    title: 'Lista de precios',
    budget: 80,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    items: [
      {
        id: uid('item'),
        name: 'Servicio de internet',
        note: 'Mensual',
        price: 25,
        rate: 'BCV',
        qty: 1,
        checked: true,
      },
      {
        id: uid('item'),
        name: 'Recarga telefónica',
        note: '',
        price: 5,
        rate: 'USDT',
        qty: 1,
        checked: true,
      },
      {
        id: uid('item'),
        name: 'Almuerzo',
        note: 'Para hoy',
        price: 12,
        rate: 'BCV',
        qty: 2,
        checked: false,
      },
      {
        id: uid('item'),
        name: 'Taxi',
        note: '',
        price: 350,
        rate: 'BS',
        qty: 1,
        checked: true,
      },
      {
        id: uid('item'),
        name: 'Producto variado',
        note: '',
        price: 7.2,
        rate: 'EUR',
        qty: 1,
        checked: false,
      },
    ],
  };
}

const EMPTY_STATE = {
  rates: { bcv: 948.46, eur: 1015.21, usdt: 1080.5, updatedAt: new Date().toISOString() },
  customRate: { name: 'Personalizada', value: 0, active: false },
  lists: [],
  activeListId: null,
  history: [],
};

export function AppProvider({ children }) {
  const [state, setState] = useState(() => {
    const rates = store.load('rates', null) ?? EMPTY_STATE.rates;
    // La tasa propia solo se muestra si fue definida explícitamente por el usuario.
    const storedCustom = store.load('customRate', null);
    const customRate = storedCustom?.defined ? storedCustom : EMPTY_STATE.customRate;
    let lists = store.load('lists', null);
    let activeListId = store.load('activeListId', null);
    // Solo si nunca hubo datos: una lista vacía ([]) es un estado válido.
    if (!Array.isArray(lists)) {
      const seeded = seedList();
      lists = [seeded];
      activeListId = seeded.id;
    }
    const history = store.load('history', []) ?? [];
    return { rates, customRate, lists, activeListId, history };
  });

  const [isOnline, setIsOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [ratesNotice, setRatesNotice] = useState(null);
  const [ratesSource, setRatesSource] = useState('cache');
  const [isRefreshingRates, setIsRefreshingRates] = useState(false);

  // Ref de estado para snapshots en historial sin stale closures.
  const stateRef = useRef(state);
  stateRef.current = state;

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
  }, [state]);

  /** Carga / recarga de tasas: API real con fallback notificado. */
  const syncRates = useCallback(async () => {
    setIsRefreshingRates(true);
    try {
      const result = await ratesService.getRates();
      setState((s) => ({
        ...s,
        rates: {
          bcv: result.bcv,
          eur: result.eur,
          usdt: result.usdt,
          updatedAt: result.updatedAt,
          source: result.source,
        },
      }));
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

  const updateRates = useCallback((patch, { manual = true } = {}) => {
    setState((s) => ({
      ...s,
      rates: {
        ...s.rates,
        ...patch,
        manual,
        updatedAt: patch.updatedAt ?? new Date().toISOString(),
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
    if (res.ok) {
      const rates = store.load('rates', stateRef.current.rates);
      const customRate = store.load('customRate', stateRef.current.customRate);
      const lists = store.load('lists', stateRef.current.lists);
      const history = store.load('history', stateRef.current.history);
      const activeListId = store.load('activeListId', stateRef.current.activeListId);
      setState({ rates, customRate, lists, history, activeListId });
    }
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
