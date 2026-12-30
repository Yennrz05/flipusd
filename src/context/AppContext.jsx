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
import { dayKey, fmtNum } from '../utils/format';
import { BANK_MAP } from '../data/banks';
import {
  bsBucketHasReferences,
  bsWalletBalanceCents,
  bsWalletHasNegativeBalance,
  getBsBucket,
  getBsSummary,
} from '../utils/bsWallet';
import {
  fromCents,
  GENERAL_BUCKET_ID,
  getWalletAccounts,
  getWalletSummary,
  roundMoney,
  toCents,
  walletBucketHasReferences,
  walletHasNegativeBalance,
} from '../utils/wallet';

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

const EXTRA_VIEWS = ['cartera', 'cartera-bs', 'listas', 'historial'];

const EMPTY_VIEWS = {
  cartera: false,
  'cartera-bs': false,
  listas: false,
  historial: false,
};

const EMPTY_STATE = {
  rates: { bcv: 948.46, eur: 1015.21, usdt: 1080.5, updatedAt: new Date().toISOString() },
  customRate: { name: 'Personalizada', value: 0, active: false },
  lists: [],
  activeListId: null,
  history: [],
  wallet: { buckets: [], movements: [] },
  bsWallet: { buckets: [], movements: [], banks: [] },
  views: EMPTY_VIEWS,
};

/** Secciones opcionales: ocultas por defecto hasta que el usuario las active. */
function normalizeViews(raw) {
  const src = isObject(raw) ? raw : {};
  return EXTRA_VIEWS.reduce(
    (acc, key) => ({ ...acc, [key]: Boolean(src[key]) }),
    { ...EMPTY_VIEWS },
  );
}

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
    iva: Boolean(raw.iva),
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

/** Deja la cartera con una forma segura aunque el dato guardado esté dañado o viejo. */
function normalizeWallet(raw) {
  const src = isObject(raw) ? raw : {};
  const now = new Date().toISOString();

  const buckets = [];
  const usedBucketIds = new Set();
  const rawBuckets = Array.isArray(src.buckets) ? src.buckets : [];
  for (const entry of rawBuckets) {
    if (!isObject(entry)) continue;
    let id = asStringId(entry.id) ?? uid('bucket');
    if (id === GENERAL_BUCKET_ID) id = uid('bucket');
    while (usedBucketIds.has(id)) id = uid('bucket');
    usedBucketIds.add(id);
    const name =
      typeof entry.name === 'string' && entry.name.trim()
        ? entry.name.trim().slice(0, 60)
        : 'Subdivisión';
    buckets.push({ id, name, createdAt: asIsoDate(entry.createdAt, now) });
  }
  const bucketIds = new Set(buckets.map((bucket) => bucket.id));
  const isKnownAccount = (id) => id === GENERAL_BUCKET_ID || bucketIds.has(id);

  const movements = [];
  const usedMovementIds = new Set();
  const rawMovements = Array.isArray(src.movements) ? src.movements : [];
  for (const entry of rawMovements) {
    if (!isObject(entry)) continue;
    let id = asStringId(entry.id) ?? uid('mov');
    while (usedMovementIds.has(id)) id = uid('mov');
    const date = asDateKey(entry.date) ?? dayKey(now);
    const note = typeof entry.note === 'string' ? entry.note.trim().slice(0, 240) : '';
    const createdAt = asIsoDate(entry.createdAt, `${date}T12:00:00.000Z`);

    if (entry.type === 'income') {
      const method =
        entry.method === 'bpay'
          ? 'bpay'
          : entry.method === 'compra'
            ? 'compra'
            : entry.method === 'binance'
              ? 'binance'
              : null;
      if (!method) continue;
      const rawAllocations = Array.isArray(entry.allocations) ? entry.allocations : [];
      const merged = new Map();
      for (const alloc of rawAllocations) {
        if (!isObject(alloc)) continue;
        const bucketId = asStringId(alloc.bucketId);
        if (!bucketId || !isKnownAccount(bucketId)) continue;
        const cents = toCents(alloc.amount);
        if (cents <= 0) continue;
        merged.set(bucketId, (merged.get(bucketId) ?? 0) + cents);
      }
      const allocations = [...merged.entries()]
        .map(([bucketId, cents]) => ({
          bucketId,
          amount: fromCents(cents),
        }))
        .sort(
          (a, b) =>
            Number(a.bucketId === GENERAL_BUCKET_ID) - Number(b.bucketId === GENERAL_BUCKET_ID),
        );
      const totalCents = [...merged.values()].reduce((sum, cents) => sum + cents, 0);
      if (totalCents <= 0) continue;
      const amount = fromCents(totalCents);
      const price = method === 'compra' ? toNullablePositive(entry.price) : null;
      const movement = {
        id,
        type: 'income',
        method,
        amount,
        price: price == null ? null : roundMoney(price),
        totalBs: price == null ? null : roundMoney(amount * price),
        date,
        note,
        createdAt,
        allocations,
      };
      // Conversiones desde la Cartera Bs: conservan cuántos Bs se usaron.
      if (method === 'binance') {
        const bsAmount = toNullablePositive(entry.bsAmount);
        if (bsAmount != null) {
          movement.bsAmount = roundMoney(bsAmount);
          movement.bsBankId =
            typeof entry.bsBankId === 'string' && entry.bsBankId
              ? entry.bsBankId.slice(0, 80)
              : null;
          movement.bsConvertId = asStringId(entry.bsConvertId);
          const bsRate = toNullablePositive(entry.bsRate);
          if (bsRate != null) movement.bsRate = roundMoney(bsRate);
        }
      }
      movements.push(movement);
      usedMovementIds.add(id);
    } else if (entry.type === 'transfer') {
      const fromBucketId = asStringId(entry.fromBucketId);
      const toBucketId = asStringId(entry.toBucketId);
      const amount = roundMoney(entry.amount);
      if (!fromBucketId || !toBucketId || fromBucketId === toBucketId) continue;
      if (!isKnownAccount(fromBucketId) || !isKnownAccount(toBucketId)) continue;
      if (toCents(amount) <= 0) continue;
      movements.push({
        id,
        type: 'transfer',
        amount,
        fromBucketId,
        toBucketId,
        date,
        note,
        createdAt,
      });
      usedMovementIds.add(id);
    } else if (entry.type === 'withdraw') {
      const bucketId = asStringId(entry.bucketId);
      const amount = roundMoney(entry.amount);
      if (!bucketId || !isKnownAccount(bucketId) || toCents(amount) <= 0) continue;
      movements.push({ id, type: 'withdraw', amount, bucketId, date, note, createdAt });
      usedMovementIds.add(id);
    }
  }

  return { buckets, movements };
}

const CUSTOM_BANK_COLORS = ['#0f766e', '#1d4ed8', '#7c3aed', '#b45309', '#be123c', '#0369a1', '#4d7c0f'];

function customBankColor(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return CUSTOM_BANK_COLORS[hash % CUSTOM_BANK_COLORS.length];
}

function customBankShort(name) {
  return name.length > 18 ? `${name.slice(0, 17).trim()}…` : name;
}

/** Deja la Cartera Bs con una forma segura aunque el dato guardado esté dañado o viejo. */
function normalizeBsWallet(raw) {
  const src = isObject(raw) ? raw : {};
  const now = new Date().toISOString();

  const rawMovementBankIds = [];
  if (Array.isArray(src.movements)) {
    for (const entry of src.movements) {
      if (!isObject(entry)) continue;
      for (const key of ['bankId', 'fromBankId', 'toBankId']) {
        const id = asStringId(entry[key]);
        if (id) rawMovementBankIds.push(id);
      }
    }
  }

  const banks = [];
  const usedBankIds = new Set();
  const usedBankNames = new Set();
  const pushCatalogBank = (catalogId) => {
    const catalog = BANK_MAP[catalogId];
    if (!catalog || usedBankIds.has(catalogId)) return false;
    usedBankIds.add(catalogId);
    usedBankNames.add(catalog.name.trim().toLowerCase());
    banks.push({
      id: catalog.id,
      name: catalog.name,
      short: catalog.short,
      type: catalog.type,
      kind: catalog.kind,
      logo: catalog.logo,
      color: catalog.color,
    });
    return true;
  };
  const rawBanks = Array.isArray(src.banks) ? src.banks : [];
  for (const entry of rawBanks) {
    if (!isObject(entry)) continue;
    const rawId = asStringId(entry.id);
    if (rawId && BANK_MAP[rawId]) {
      pushCatalogBank(rawId);
      continue;
    }
    const name =
      typeof entry.name === 'string' ? entry.name.trim().replace(/\s+/g, ' ').slice(0, 48) : '';
    if (!name) continue;
    const lower = name.toLowerCase();
    if (usedBankNames.has(lower)) continue;
    let id = rawId && !BANK_MAP[rawId] && !usedBankIds.has(rawId) ? rawId : uid('bank');
    while (usedBankIds.has(id)) id = uid('bank');
    const color =
      typeof entry.color === 'string' && /^#[0-9a-f]{6}$/i.test(entry.color)
        ? entry.color
        : customBankColor(name);
    usedBankIds.add(id);
    usedBankNames.add(lower);
    banks.push({
      id,
      name,
      short:
        typeof entry.short === 'string' && entry.short.trim()
          ? entry.short.trim().slice(0, 24)
          : customBankShort(name),
      type: 'custom',
      kind: '',
      logo: '',
      color,
      custom: true,
    });
  }
  // Compatibilidad: ingresos viejos de bancos del catálogo siguen funcionando.
  for (const id of rawMovementBankIds) {
    if (BANK_MAP[id]) pushCatalogBank(id);
  }
  const knownBankIds = new Set(banks.map((bank) => bank.id));

  const buckets = [];
  const usedBucketIds = new Set();
  const rawBuckets = Array.isArray(src.buckets) ? src.buckets : [];
  for (const entry of rawBuckets) {
    if (!isObject(entry)) continue;
    let id = asStringId(entry.id) ?? uid('bucket');
    if (id === GENERAL_BUCKET_ID) id = uid('bucket');
    while (usedBucketIds.has(id)) id = uid('bucket');
    usedBucketIds.add(id);
    const name =
      typeof entry.name === 'string' && entry.name.trim()
        ? entry.name.trim().slice(0, 60)
        : 'Subdivisión';
    buckets.push({ id, name, createdAt: asIsoDate(entry.createdAt, now) });
  }
  const bucketIds = new Set(buckets.map((bucket) => bucket.id));
  const isKnownAccount = (id) => id === GENERAL_BUCKET_ID || bucketIds.has(id);

  const movements = [];
  const usedMovementIds = new Set();
  const rawMovements = Array.isArray(src.movements) ? src.movements : [];
  for (const entry of rawMovements) {
    if (!isObject(entry)) continue;
    let id = asStringId(entry.id) ?? uid('mov');
    while (usedMovementIds.has(id)) id = uid('mov');
    const date = asDateKey(entry.date) ?? dayKey(now);
    const note = typeof entry.note === 'string' ? entry.note.trim().slice(0, 240) : '';
    const createdAt = asIsoDate(entry.createdAt, `${date}T12:00:00.000Z`);

    if (entry.type === 'income') {
      const bankId = asStringId(entry.bankId);
      if (!bankId || !knownBankIds.has(bankId)) continue;
      const rawAllocations = Array.isArray(entry.allocations) ? entry.allocations : [];
      const merged = new Map();
      for (const alloc of rawAllocations) {
        if (!isObject(alloc)) continue;
        const bucketId = asStringId(alloc.bucketId);
        if (!bucketId || !isKnownAccount(bucketId)) continue;
        const cents = toCents(alloc.amount);
        if (cents <= 0) continue;
        merged.set(bucketId, (merged.get(bucketId) ?? 0) + cents);
      }
      let totalCents = [...merged.values()].reduce((sum, cents) => sum + cents, 0);
      if (totalCents <= 0) {
        const declaredCents = toCents(entry.amount);
        if (declaredCents <= 0) continue;
        merged.set(GENERAL_BUCKET_ID, declaredCents);
        totalCents = declaredCents;
      }
      const allocations = [...merged.entries()]
        .map(([bucketId, cents]) => ({
          bucketId,
          amount: fromCents(cents),
        }))
        .sort(
          (a, b) =>
            Number(a.bucketId === GENERAL_BUCKET_ID) - Number(b.bucketId === GENERAL_BUCKET_ID),
        );
      const rate = toNullablePositive(entry.bcvRate);
      movements.push({
        id,
        type: 'income',
        bankId,
        amount: fromCents(totalCents),
        bcvRate: rate == null ? null : roundMoney(rate),
        date,
        note,
        createdAt,
        allocations,
      });
      usedMovementIds.add(id);
    } else if (entry.type === 'transfer') {
      const fromBankId = asStringId(entry.fromBankId);
      const toBankId = asStringId(entry.toBankId);
      const fromBucketId = asStringId(entry.fromBucketId);
      const toBucketId = asStringId(entry.toBucketId);
      const amount = roundMoney(entry.amount);
      if (!fromBankId || !toBankId || !knownBankIds.has(fromBankId) || !knownBankIds.has(toBankId)) {
        continue;
      }
      if (
        !fromBucketId ||
        !toBucketId ||
        !isKnownAccount(fromBucketId) ||
        !isKnownAccount(toBucketId)
      ) {
        continue;
      }
      if (fromBankId === toBankId && fromBucketId === toBucketId) continue;
      if (toCents(amount) <= 0) continue;
      movements.push({
        id,
        type: 'transfer',
        amount,
        fromBankId,
        fromBucketId,
        toBankId,
        toBucketId,
        date,
        note,
        createdAt,
      });
      usedMovementIds.add(id);
    } else if (entry.type === 'expense') {
      const bankId = asStringId(entry.bankId);
      const bucketId = asStringId(entry.bucketId);
      const amount = roundMoney(entry.amount);
      if (!bankId || !knownBankIds.has(bankId) || !bucketId || !isKnownAccount(bucketId)) continue;
      if (toCents(amount) <= 0) continue;
      movements.push({ id, type: 'expense', amount, bankId, bucketId, date, note, createdAt });
      usedMovementIds.add(id);
    } else if (entry.type === 'convert') {
      const bankId = asStringId(entry.bankId);
      const bucketId = asStringId(entry.bucketId);
      const amountBs = roundMoney(entry.amountBs);
      const usdtAmount = roundMoney(entry.usdtAmount);
      const rate = toNullablePositive(entry.rate);
      if (!bankId || !knownBankIds.has(bankId) || !bucketId || !isKnownAccount(bucketId)) continue;
      if (toCents(amountBs) <= 0 || toCents(usdtAmount) <= 0 || rate == null) continue;
      const movement = {
        id,
        type: 'convert',
        amountBs,
        usdtAmount,
        rate: roundMoney(rate),
        bankId,
        bucketId,
        date,
        note,
        createdAt,
      };
      const usdtMovementId = asStringId(entry.usdtMovementId);
      if (usdtMovementId) movement.usdtMovementId = usdtMovementId;
      movements.push(movement);
      usedMovementIds.add(id);
    }
  }

  return { buckets, movements, banks };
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
  const wallet = normalizeWallet(raw.wallet);
  const bsWallet = normalizeBsWallet(raw.bsWallet);
  const views = normalizeViews(raw.views);
  const nextBcv = normalizeNextBcv(raw.nextBcv);
  const promoted = promoteNextIntoRates(rates, nextBcv, vetDayKey());
  return {
    rates: promoted.rates,
    customRate,
    lists,
    activeListId,
    history,
    wallet,
    bsWallet,
    views,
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
    wallet: store.load('wallet', null),
    bsWallet: store.load('bsWallet', null),
    views: store.load('views', null),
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
    store.save('wallet', state.wallet);
    store.save('bsWallet', state.bsWallet);
    store.save('views', state.views);
    store.save('nextBcv', state.nextBcv);
  }, [state]);

  const setViewVisible = useCallback((viewId, visible) => {
    if (!EXTRA_VIEWS.includes(viewId)) return;
    setState((s) => ({
      ...s,
      views: { ...s.views, [viewId]: Boolean(visible) },
    }));
  }, []);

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

  /* ---------------- Cartera USDT ---------------- */

  const addWalletBucket = useCallback((rawName) => {
    const name = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
    if (!name) return { ok: false, error: 'Escribe un nombre para la subdivisión.' };
    const wallet = stateRef.current.wallet;
    const lower = name.toLowerCase();
    if (wallet.buckets.some((bucket) => bucket.name.toLowerCase() === lower)) {
      return { ok: false, error: 'Ya existe una subdivisión con ese nombre.' };
    }
    const bucket = { id: uid('bucket'), name, createdAt: new Date().toISOString() };
    setState((s) => ({
      ...s,
      wallet: { ...s.wallet, buckets: [...s.wallet.buckets, bucket] },
    }));
    return { ok: true, bucket };
  }, []);

  const renameWalletBucket = useCallback((bucketId, rawName) => {
    const name = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
    if (!name) return { ok: false, error: 'Escribe un nombre para la subdivisión.' };
    const wallet = stateRef.current.wallet;
    const target = wallet.buckets.find((bucket) => bucket.id === bucketId);
    if (!target) return { ok: false, error: 'La subdivisión ya no existe.' };
    const lower = name.toLowerCase();
    if (wallet.buckets.some((bucket) => bucket.id !== bucketId && bucket.name.toLowerCase() === lower)) {
      return { ok: false, error: 'Ya existe una subdivisión con ese nombre.' };
    }
    if (target.name === name) return { ok: true };
    setState((s) => ({
      ...s,
      wallet: {
        ...s.wallet,
        buckets: s.wallet.buckets.map((bucket) =>
          bucket.id === bucketId ? { ...bucket, name } : bucket,
        ),
      },
    }));
    return { ok: true };
  }, []);

  const deleteWalletBucket = useCallback((bucketId) => {
    const wallet = stateRef.current.wallet;
    const bucket = wallet.buckets.find((entry) => entry.id === bucketId);
    if (!bucket) return { ok: false, error: 'La subdivisión ya no existe.' };
    const summary = getWalletSummary(wallet);
    if (toCents(summary.balances[bucketId] ?? 0) !== 0) {
      return {
        ok: false,
        error: 'Mueve o retira su saldo antes de eliminar la subdivisión.',
      };
    }
    if (walletBucketHasReferences(wallet, bucketId)) {
      return {
        ok: false,
        error: 'No se puede eliminar: la subdivisión tiene movimientos en el historial.',
      };
    }
    setState((s) => ({
      ...s,
      wallet: {
        ...s.wallet,
        buckets: s.wallet.buckets.filter((entry) => entry.id !== bucketId),
      },
    }));
    return { ok: true };
  }, []);

  const addWalletIncome = useCallback((payload) => {
    const wallet = stateRef.current.wallet;
    const method =
      payload?.method === 'bpay'
        ? 'bpay'
        : payload?.method === 'compra'
          ? 'compra'
          : payload?.method === 'binance'
            ? 'binance'
            : null;
    if (!method) return { ok: false, error: 'Selecciona el método del ingreso.' };

    const amountCents = toCents(payload?.amount);
    if (amountCents <= 0) return { ok: false, error: 'El monto debe ser mayor a 0 USDT.' };

    const merged = new Map();
    const rawAllocations = Array.isArray(payload?.allocations) ? payload.allocations : [];
    for (const alloc of rawAllocations) {
      if (!alloc) continue;
      const bucketId = alloc.bucketId;
      if (bucketId !== GENERAL_BUCKET_ID && !wallet.buckets.some((entry) => entry.id === bucketId)) {
        return { ok: false, error: 'Una subdivisión del reparto ya no existe.' };
      }
      const cents = toCents(alloc.amount);
      if (cents <= 0) {
        return { ok: false, error: 'Cada subdivisión del reparto debe tener un monto mayor a 0 USDT.' };
      }
      merged.set(bucketId, (merged.get(bucketId) ?? 0) + cents);
    }
    const allocatedCents = [...merged.values()].reduce((sum, cents) => sum + cents, 0);
    if (allocatedCents > amountCents) {
      return { ok: false, error: 'El reparto no puede superar el monto del ingreso.' };
    }
    // Lo que no se reparte entre subdivisiones queda en el saldo general.
    const generalCents = amountCents - allocatedCents;
    if (generalCents > 0) {
      merged.set(GENERAL_BUCKET_ID, (merged.get(GENERAL_BUCKET_ID) ?? 0) + generalCents);
    }

    let price = null;
    let totalBs = null;
    if (method === 'compra') {
      const priceCents = toCents(payload?.price);
      if (priceCents <= 0) {
        return { ok: false, error: 'Indica el precio por USDT de la compra.' };
      }
      price = fromCents(priceCents);
      totalBs = roundMoney(fromCents(amountCents) * price);
    }

    const amount = fromCents(amountCents);
    const allocations = [...merged.entries()]
      .map(([bucketId, cents]) => ({
        bucketId,
        amount: fromCents(cents),
      }))
      .sort(
        (a, b) =>
          Number(a.bucketId === GENERAL_BUCKET_ID) - Number(b.bucketId === GENERAL_BUCKET_ID),
      );
    const movement = {
      id: uid('mov'),
      type: 'income',
      method,
      amount,
      price,
      totalBs,
      date: asDateKey(payload?.date) ?? dayKey(),
      note: typeof payload?.note === 'string' ? payload.note.trim().slice(0, 240) : '',
      createdAt: new Date().toISOString(),
      allocations,
    };
    setState((s) => ({
      ...s,
      wallet: { ...s.wallet, movements: [movement, ...s.wallet.movements] },
    }));
    return { ok: true, movement };
  }, []);

  const addWalletTransfer = useCallback((payload) => {
    const wallet = stateRef.current.wallet;
    const accounts = getWalletAccounts(wallet);
    const from = accounts.find((bucket) => bucket.id === payload?.fromBucketId);
    const to = accounts.find((bucket) => bucket.id === payload?.toBucketId);
    if (!from || !to) return { ok: false, error: 'Selecciona cuentas válidas.' };
    if (from.id === to.id) {
      return { ok: false, error: 'Elige un destino distinto.' };
    }
    const amountCents = toCents(payload?.amount);
    if (amountCents <= 0) return { ok: false, error: 'El monto debe ser mayor a 0 USDT.' };
    const summary = getWalletSummary(wallet);
    const availableCents = toCents(summary.balances[from.id] ?? 0);
    if (amountCents > availableCents) {
      return {
        ok: false,
        error: `Saldo insuficiente en ${from.name}. Disponible: ${fmtNum(fromCents(Math.max(0, availableCents)))} USDT.`,
      };
    }
    const movement = {
      id: uid('mov'),
      type: 'transfer',
      amount: fromCents(amountCents),
      fromBucketId: from.id,
      toBucketId: to.id,
      date: asDateKey(payload?.date) ?? dayKey(),
      note: typeof payload?.note === 'string' ? payload.note.trim().slice(0, 240) : '',
      createdAt: new Date().toISOString(),
    };
    setState((s) => ({
      ...s,
      wallet: { ...s.wallet, movements: [movement, ...s.wallet.movements] },
    }));
    return { ok: true, movement };
  }, []);

  const addWalletWithdraw = useCallback((payload) => {
    const wallet = stateRef.current.wallet;
    const bucket = getWalletAccounts(wallet).find((entry) => entry.id === payload?.bucketId);
    if (!bucket) return { ok: false, error: 'Selecciona una cuenta válida.' };
    const amountCents = toCents(payload?.amount);
    if (amountCents <= 0) return { ok: false, error: 'El monto debe ser mayor a 0 USDT.' };
    const summary = getWalletSummary(wallet);
    const availableCents = toCents(summary.balances[bucket.id] ?? 0);
    if (amountCents > availableCents) {
      return {
        ok: false,
        error: `Saldo insuficiente en ${bucket.name}. Disponible: ${fmtNum(fromCents(Math.max(0, availableCents)))} USDT.`,
      };
    }
    const movement = {
      id: uid('mov'),
      type: 'withdraw',
      amount: fromCents(amountCents),
      bucketId: bucket.id,
      date: asDateKey(payload?.date) ?? dayKey(),
      note: typeof payload?.note === 'string' ? payload.note.trim().slice(0, 240) : '',
      createdAt: new Date().toISOString(),
    };
    setState((s) => ({
      ...s,
      wallet: { ...s.wallet, movements: [movement, ...s.wallet.movements] },
    }));
    return { ok: true, movement };
  }, []);

  const removeWalletMovement = useCallback((movementId) => {
    const snapshot = stateRef.current;
    const wallet = snapshot.wallet;
    const target = wallet.movements.find((movement) => movement.id === movementId);
    if (!target) return { ok: false, error: 'El movimiento ya no existe.' };
    const nextWallet = {
      ...wallet,
      movements: wallet.movements.filter((movement) => movement.id !== movementId),
    };
    if (walletHasNegativeBalance(nextWallet)) {
      return {
        ok: false,
        error:
          'No se puede eliminar: algún saldo quedaría negativo. Ajusta o elimina primero los movimientos posteriores.',
      };
    }
    // Si el ingreso vino de convertir Bs, se elimina también la conversión en Cartera Bs.
    let nextBsWallet = snapshot.bsWallet;
    let removedLinkedBs = false;
    if (target.type === 'income' && target.bsConvertId) {
      const linked = snapshot.bsWallet.movements.find(
        (movement) => movement.id === target.bsConvertId,
      );
      if (linked) {
        const candidate = {
          ...snapshot.bsWallet,
          movements: snapshot.bsWallet.movements.filter((movement) => movement.id !== linked.id),
        };
        if (bsWalletHasNegativeBalance(candidate)) {
          return {
            ok: false,
            error:
              'No se puede eliminar: la Cartera Bs quedaría con saldo negativo. Ajusta primero los movimientos posteriores en Cartera Bs.',
          };
        }
        nextBsWallet = candidate;
        removedLinkedBs = true;
      }
    }
    setState((s) => ({
      ...s,
      wallet: {
        ...s.wallet,
        movements: s.wallet.movements.filter((movement) => movement.id !== movementId),
      },
      bsWallet: removedLinkedBs ? nextBsWallet : s.bsWallet,
    }));
    return { ok: true, removedLinkedBs };
  }, []);

  /* ---------------- Cartera Bs ---------------- */

  const addBsBank = useCallback((payload) => {
    const bsWallet = stateRef.current.bsWallet;
    const catalogId = asStringId(payload?.bankId);
    if (catalogId) {
      const catalog = BANK_MAP[catalogId];
      if (!catalog) return { ok: false, error: 'Ese banco no está disponible.' };
      const existing = bsWallet.banks.find((bank) => bank.id === catalog.id);
      if (existing) return { ok: true, bank: existing, existing: true };
      const bank = {
        id: catalog.id,
        name: catalog.name,
        short: catalog.short,
        type: catalog.type,
        kind: catalog.kind,
        logo: catalog.logo,
        color: catalog.color,
      };
      setState((s) => ({
        ...s,
        bsWallet: { ...s.bsWallet, banks: [...s.bsWallet.banks, bank] },
      }));
      return { ok: true, bank, existing: false };
    }
    const name =
      typeof payload?.name === 'string'
        ? payload.name.trim().replace(/\s+/g, ' ').slice(0, 48)
        : '';
    if (!name) return { ok: false, error: 'Escribe el nombre del banco.' };
    if (name.length < 2) return { ok: false, error: 'El nombre del banco es muy corto.' };
    const lower = name.toLowerCase();
    if (bsWallet.banks.some((bank) => bank.name.toLowerCase() === lower)) {
      return { ok: false, error: 'Ya tienes un banco registrado con ese nombre.' };
    }
    const bank = {
      id: uid('bank'),
      name,
      short: customBankShort(name),
      type: 'custom',
      kind: '',
      logo: '',
      color: customBankColor(name),
      custom: true,
    };
    setState((s) => ({
      ...s,
      bsWallet: { ...s.bsWallet, banks: [...s.bsWallet.banks, bank] },
    }));
    return { ok: true, bank, existing: false };
  }, []);

  const removeBsBank = useCallback((bankId) => {
    const bsWallet = stateRef.current.bsWallet;
    const target = bsWallet.banks.find((bank) => bank.id === bankId);
    if (!target) return { ok: false, error: 'El banco ya no está registrado.' };
    const hasReferences = bsWallet.movements.some(
      (movement) =>
        movement.bankId === bankId ||
        movement.fromBankId === bankId ||
        movement.toBankId === bankId,
    );
    if (hasReferences) {
      return {
        ok: false,
        error: 'No se puede quitar: el banco tiene movimientos en el historial.',
      };
    }
    setState((s) => ({
      ...s,
      bsWallet: {
        ...s.bsWallet,
        banks: s.bsWallet.banks.filter((bank) => bank.id !== bankId),
      },
    }));
    return { ok: true };
  }, []);

  const addBsBucket = useCallback((rawName) => {
    const name = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
    if (!name) return { ok: false, error: 'Escribe un nombre para la subdivisión.' };
    const bsWallet = stateRef.current.bsWallet;
    const lower = name.toLowerCase();
    if (bsWallet.buckets.some((bucket) => bucket.name.toLowerCase() === lower)) {
      return { ok: false, error: 'Ya existe una subdivisión con ese nombre.' };
    }
    const bucket = { id: uid('bucket'), name, createdAt: new Date().toISOString() };
    setState((s) => ({
      ...s,
      bsWallet: { ...s.bsWallet, buckets: [...s.bsWallet.buckets, bucket] },
    }));
    return { ok: true, bucket };
  }, []);

  const renameBsBucket = useCallback((bucketId, rawName) => {
    const name = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
    if (!name) return { ok: false, error: 'Escribe un nombre para la subdivisión.' };
    const bsWallet = stateRef.current.bsWallet;
    const target = bsWallet.buckets.find((bucket) => bucket.id === bucketId);
    if (!target) return { ok: false, error: 'La subdivisión ya no existe.' };
    const lower = name.toLowerCase();
    if (
      bsWallet.buckets.some(
        (bucket) => bucket.id !== bucketId && bucket.name.toLowerCase() === lower,
      )
    ) {
      return { ok: false, error: 'Ya existe una subdivisión con ese nombre.' };
    }
    if (target.name === name) return { ok: true };
    setState((s) => ({
      ...s,
      bsWallet: {
        ...s.bsWallet,
        buckets: s.bsWallet.buckets.map((bucket) =>
          bucket.id === bucketId ? { ...bucket, name } : bucket,
        ),
      },
    }));
    return { ok: true };
  }, []);

  const deleteBsBucket = useCallback((bucketId) => {
    const bsWallet = stateRef.current.bsWallet;
    const bucket = bsWallet.buckets.find((entry) => entry.id === bucketId);
    if (!bucket) return { ok: false, error: 'La subdivisión ya no existe.' };
    const summary = getBsSummary(bsWallet);
    const hasBalance = Object.values(summary.balances).some(
      (accounts) => toCents(accounts?.[bucketId] ?? 0) !== 0,
    );
    if (hasBalance) {
      return {
        ok: false,
        error: 'Mueve o retira su saldo antes de eliminar la subdivisión.',
      };
    }
    if (bsBucketHasReferences(bsWallet, bucketId)) {
      return {
        ok: false,
        error: 'No se puede eliminar: la subdivisión tiene movimientos en el historial.',
      };
    }
    setState((s) => ({
      ...s,
      bsWallet: {
        ...s.bsWallet,
        buckets: s.bsWallet.buckets.filter((entry) => entry.id !== bucketId),
      },
    }));
    return { ok: true };
  }, []);

  const addBsIncome = useCallback((payload) => {
    const bsWallet = stateRef.current.bsWallet;
    const bankId = asStringId(payload?.bankId);
    if (!bankId || !bsWallet.banks.some((bank) => bank.id === bankId)) {
      return { ok: false, error: 'Selecciona o registra el banco donde ingresaste el dinero.' };
    }
    const amountCents = toCents(payload?.amount);
    if (amountCents <= 0) return { ok: false, error: 'El monto debe ser mayor a 0 Bs.' };
    const rate = toNullablePositive(payload?.bcvRate);
    if (rate == null) return { ok: false, error: 'Indica la tasa BCV del ingreso.' };

    const merged = new Map();
    const rawAllocations = Array.isArray(payload?.allocations) ? payload.allocations : [];
    for (const alloc of rawAllocations) {
      if (!alloc) continue;
      const bucketId = alloc.bucketId;
      if (
        bucketId !== GENERAL_BUCKET_ID &&
        !bsWallet.buckets.some((entry) => entry.id === bucketId)
      ) {
        return { ok: false, error: 'Una subdivisión del reparto ya no existe.' };
      }
      const cents = toCents(alloc.amount);
      if (cents <= 0) {
        return {
          ok: false,
          error: 'Cada subdivisión del reparto debe tener un monto mayor a 0 Bs.',
        };
      }
      merged.set(bucketId, (merged.get(bucketId) ?? 0) + cents);
    }
    const allocatedCents = [...merged.values()].reduce((sum, cents) => sum + cents, 0);
    if (allocatedCents > amountCents) {
      return { ok: false, error: 'El reparto no puede superar el monto del ingreso.' };
    }
    const generalCents = amountCents - allocatedCents;
    if (generalCents > 0) {
      merged.set(GENERAL_BUCKET_ID, (merged.get(GENERAL_BUCKET_ID) ?? 0) + generalCents);
    }

    const allocations = [...merged.entries()]
      .map(([bucketId, cents]) => ({
        bucketId,
        amount: fromCents(cents),
      }))
      .sort(
        (a, b) =>
          Number(a.bucketId === GENERAL_BUCKET_ID) - Number(b.bucketId === GENERAL_BUCKET_ID),
      );
    const movement = {
      id: uid('mov'),
      type: 'income',
      bankId,
      amount: fromCents(amountCents),
      bcvRate: roundMoney(rate),
      date: asDateKey(payload?.date) ?? dayKey(),
      note: typeof payload?.note === 'string' ? payload.note.trim().slice(0, 240) : '',
      createdAt: new Date().toISOString(),
      allocations,
    };
    setState((s) => ({
      ...s,
      bsWallet: { ...s.bsWallet, movements: [movement, ...s.bsWallet.movements] },
    }));
    return { ok: true, movement };
  }, []);

  const addBsTransfer = useCallback((payload) => {
    const bsWallet = stateRef.current.bsWallet;
    const fromBankId = asStringId(payload?.fromBankId);
    const toBankId = asStringId(payload?.toBankId);
    const fromBucketId = asStringId(payload?.fromBucketId);
    const toBucketId = asStringId(payload?.toBucketId);
    const fromBank = bsWallet.banks.find((bank) => bank.id === fromBankId);
    const toBank = bsWallet.banks.find((bank) => bank.id === toBankId);
    if (!fromBank || !toBank) {
      return { ok: false, error: 'Selecciona bancos registrados.' };
    }
    if (!getBsBucket(bsWallet, fromBucketId) || !getBsBucket(bsWallet, toBucketId)) {
      return { ok: false, error: 'Selecciona cuentas válidas.' };
    }
    if (fromBankId === toBankId && fromBucketId === toBucketId) {
      return { ok: false, error: 'Elige un destino distinto.' };
    }
    const amountCents = toCents(payload?.amount);
    if (amountCents <= 0) return { ok: false, error: 'El monto debe ser mayor a 0 Bs.' };
    const availableCents = toCents(
      bsWalletBalanceCents(bsWallet)?.[fromBankId]?.[fromBucketId] ?? 0,
    );
    if (amountCents > availableCents) {
      return {
        ok: false,
        error: `Saldo insuficiente en ${fromBank.name}. Disponible: ${fmtNum(
          fromCents(Math.max(0, availableCents)),
        )} Bs.`,
      };
    }
    const movement = {
      id: uid('mov'),
      type: 'transfer',
      amount: fromCents(amountCents),
      fromBankId,
      fromBucketId,
      toBankId,
      toBucketId,
      date: asDateKey(payload?.date) ?? dayKey(),
      note: typeof payload?.note === 'string' ? payload.note.trim().slice(0, 240) : '',
      createdAt: new Date().toISOString(),
    };
    setState((s) => ({
      ...s,
      bsWallet: { ...s.bsWallet, movements: [movement, ...s.bsWallet.movements] },
    }));
    return { ok: true, movement };
  }, []);

  const addBsExpense = useCallback((payload) => {
    const bsWallet = stateRef.current.bsWallet;
    const bankId = asStringId(payload?.bankId);
    const bucketId = asStringId(payload?.bucketId);
    const bank = bsWallet.banks.find((entry) => entry.id === bankId);
    if (!bank || !getBsBucket(bsWallet, bucketId)) {
      return { ok: false, error: 'Selecciona una cuenta válida.' };
    }
    const amountCents = toCents(payload?.amount);
    if (amountCents <= 0) return { ok: false, error: 'El monto debe ser mayor a 0 Bs.' };
    const availableCents = toCents(bsWalletBalanceCents(bsWallet)?.[bankId]?.[bucketId] ?? 0);
    if (amountCents > availableCents) {
      return {
        ok: false,
        error: `Saldo insuficiente en ${bank.name}. Disponible: ${fmtNum(
          fromCents(Math.max(0, availableCents)),
        )} Bs.`,
      };
    }
    const movement = {
      id: uid('mov'),
      type: 'expense',
      amount: fromCents(amountCents),
      bankId,
      bucketId,
      date: asDateKey(payload?.date) ?? dayKey(),
      note: typeof payload?.note === 'string' ? payload.note.trim().slice(0, 240) : '',
      createdAt: new Date().toISOString(),
    };
    setState((s) => ({
      ...s,
      bsWallet: { ...s.bsWallet, movements: [movement, ...s.bsWallet.movements] },
    }));
    return { ok: true, movement };
  }, []);

  const addBsConvert = useCallback((payload) => {
    const snapshot = stateRef.current;
    const bsWallet = snapshot.bsWallet;
    const bankId = asStringId(payload?.bankId);
    const bucketId = asStringId(payload?.bucketId);
    const bank = bsWallet.banks.find((entry) => entry.id === bankId);
    if (!bank || !getBsBucket(bsWallet, bucketId)) {
      return { ok: false, error: 'Selecciona una cuenta válida.' };
    }
    const amountCents = toCents(payload?.amountBs);
    if (amountCents <= 0) return { ok: false, error: 'El monto en Bs debe ser mayor a 0.' };
    const availableCents = toCents(bsWalletBalanceCents(bsWallet)?.[bankId]?.[bucketId] ?? 0);
    if (amountCents > availableCents) {
      return {
        ok: false,
        error: `Saldo insuficiente en ${bank.name}. Disponible: ${fmtNum(
          fromCents(Math.max(0, availableCents)),
        )} Bs.`,
      };
    }
    const rate = toNullablePositive(payload?.rate);
    if (rate == null) return { ok: false, error: 'Indica la tasa de conversión (Bs por USDT).' };
    const amountBs = fromCents(amountCents);
    const rawUsdt = payload?.usdtAmount;
    const usdtAmount = roundMoney(
      rawUsdt != null && rawUsdt !== '' ? rawUsdt : amountBs / rate,
    );
    if (toCents(usdtAmount) <= 0) {
      return { ok: false, error: 'El monto en USDT a recibir debe ser mayor a 0.' };
    }
    const date = asDateKey(payload?.date) ?? dayKey();
    const note = typeof payload?.note === 'string' ? payload.note.trim().slice(0, 240) : '';
    const nowIso = new Date().toISOString();
    const usdtMovementId = uid('mov');
    const bsMovementId = uid('mov');
    const bsMovement = {
      id: bsMovementId,
      type: 'convert',
      amountBs,
      usdtAmount,
      rate: roundMoney(rate),
      bankId,
      bucketId,
      date,
      note,
      createdAt: nowIso,
      usdtMovementId,
    };
    const usdtMovement = {
      id: usdtMovementId,
      type: 'income',
      method: 'binance',
      amount: usdtAmount,
      price: null,
      totalBs: null,
      date,
      note,
      createdAt: nowIso,
      allocations: [{ bucketId: GENERAL_BUCKET_ID, amount: usdtAmount }],
      bsAmount: amountBs,
      bsBankId: bankId,
      bsRate: roundMoney(rate),
      bsConvertId: bsMovementId,
    };
    setState((s) => ({
      ...s,
      bsWallet: { ...s.bsWallet, movements: [bsMovement, ...s.bsWallet.movements] },
      wallet: { ...s.wallet, movements: [usdtMovement, ...s.wallet.movements] },
    }));
    return { ok: true, movement: bsMovement, usdtMovement };
  }, []);

  const removeBsMovement = useCallback((movementId) => {
    const snapshot = stateRef.current;
    const bsWallet = snapshot.bsWallet;
    const target = bsWallet.movements.find((movement) => movement.id === movementId);
    if (!target) return { ok: false, error: 'El movimiento ya no existe.' };
    const nextBsWallet = {
      ...bsWallet,
      movements: bsWallet.movements.filter((movement) => movement.id !== movementId),
    };
    if (bsWalletHasNegativeBalance(nextBsWallet)) {
      return {
        ok: false,
        error:
          'No se puede eliminar: algún saldo quedaría negativo. Ajusta o elimina primero los movimientos posteriores.',
      };
    }
    // Si era una conversión, se elimina también el ingreso vinculado en Cartera USDT.
    let nextUsdtWallet = snapshot.wallet;
    let removedLinkedUsdt = false;
    if (target.type === 'convert' && target.usdtMovementId) {
      const linked = snapshot.wallet.movements.find(
        (movement) => movement.id === target.usdtMovementId,
      );
      if (linked) {
        const candidate = {
          ...snapshot.wallet,
          movements: snapshot.wallet.movements.filter((movement) => movement.id !== linked.id),
        };
        if (walletHasNegativeBalance(candidate)) {
          return {
            ok: false,
            error:
              'No se puede eliminar: la Cartera USDT quedaría con saldo negativo. Ajusta primero los movimientos posteriores en Cartera USDT.',
          };
        }
        nextUsdtWallet = candidate;
        removedLinkedUsdt = true;
      }
    }
    setState((s) => ({
      ...s,
      bsWallet: {
        ...s.bsWallet,
        movements: s.bsWallet.movements.filter((movement) => movement.id !== movementId),
      },
      wallet: removedLinkedUsdt ? nextUsdtWallet : s.wallet,
    }));
    return { ok: true, removedLinkedUsdt };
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
      addWalletBucket,
      renameWalletBucket,
      deleteWalletBucket,
      addWalletIncome,
      addWalletTransfer,
      addWalletWithdraw,
      removeWalletMovement,
      addBsBank,
      removeBsBank,
      addBsBucket,
      renameBsBucket,
      deleteBsBucket,
      addBsIncome,
      addBsTransfer,
      addBsExpense,
      addBsConvert,
      removeBsMovement,
      setViewVisible,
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
      addWalletBucket,
      renameWalletBucket,
      deleteWalletBucket,
      addWalletIncome,
      addWalletTransfer,
      addWalletWithdraw,
      removeWalletMovement,
      addBsBank,
      removeBsBank,
      addBsBucket,
      renameBsBucket,
      deleteBsBucket,
      addBsIncome,
      addBsTransfer,
      addBsExpense,
      addBsConvert,
      removeBsMovement,
      setViewVisible,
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
