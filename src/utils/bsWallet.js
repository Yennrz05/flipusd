/**
 * Cálculos de la Cartera Bs.
 *
 * Los saldos se derivan de los movimientos y se agrupan por banco + cuenta
 * (saldo general o subdivisión). La pérdida por devaluación se calcula con
 * lotes FIFO: cada ingreso guarda la tasa BCV del momento y, al compararla con
 * la tasa BCV actual, se obtiene cuánto valor se ha perdido con los días.
 */

import { dayKey } from './format';
import {
  fromCents,
  GENERAL_BUCKET_ID,
  GENERAL_BUCKET_NAME,
  roundMoney,
  toCents,
} from './wallet';

export const BS_GENERAL_BUCKET_ID = GENERAL_BUCKET_ID;
export const BS_GENERAL_BUCKET_NAME = GENERAL_BUCKET_NAME;

/** Cuentas disponibles en la cartera: saldo general + subdivisiones. */
export function getBsBuckets(bsWallet) {
  const buckets = Array.isArray(bsWallet?.buckets) ? bsWallet.buckets : [];
  return [
    { id: BS_GENERAL_BUCKET_ID, name: BS_GENERAL_BUCKET_NAME, general: true },
    ...buckets,
  ];
}

export function getBsBucket(bsWallet, bucketId) {
  return getBsBuckets(bsWallet).find((bucket) => bucket.id === bucketId) ?? null;
}

function ensureBankBalances(map, bankId, buckets) {
  if (!bankId) return null;
  if (!map[bankId]) {
    map[bankId] = { [BS_GENERAL_BUCKET_ID]: 0 };
    for (const bucket of buckets) map[bankId][bucket.id] = 0;
  }
  return map[bankId];
}

/** Saldos en céntimos: bankId -> { bucketId: cents }. */
export function bsWalletBalanceCents(bsWallet) {
  const buckets = Array.isArray(bsWallet?.buckets) ? bsWallet.buckets : [];
  const balances = {};
  const movements = Array.isArray(bsWallet?.movements) ? bsWallet.movements : [];

  for (const movement of movements) {
    if (!movement || typeof movement !== 'object') continue;
    if (movement.type === 'income' && Array.isArray(movement.allocations)) {
      const bank = ensureBankBalances(balances, movement.bankId, buckets);
      if (!bank) continue;
      for (const alloc of movement.allocations) {
        if (alloc && Object.prototype.hasOwnProperty.call(bank, alloc.bucketId)) {
          bank[alloc.bucketId] += toCents(alloc.amount);
        }
      }
    } else if (movement.type === 'transfer') {
      const from = ensureBankBalances(balances, movement.fromBankId, buckets);
      const to = ensureBankBalances(balances, movement.toBankId, buckets);
      if (from && Object.prototype.hasOwnProperty.call(from, movement.fromBucketId)) {
        from[movement.fromBucketId] -= toCents(movement.amount);
      }
      if (to && Object.prototype.hasOwnProperty.call(to, movement.toBucketId)) {
        to[movement.toBucketId] += toCents(movement.amount);
      }
    } else if (movement.type === 'expense') {
      const bank = ensureBankBalances(balances, movement.bankId, buckets);
      if (bank && Object.prototype.hasOwnProperty.call(bank, movement.bucketId)) {
        bank[movement.bucketId] -= toCents(movement.amount);
      }
    } else if (movement.type === 'convert') {
      const bank = ensureBankBalances(balances, movement.bankId, buckets);
      if (bank && Object.prototype.hasOwnProperty.call(bank, movement.bucketId)) {
        bank[movement.bucketId] -= toCents(movement.amountBs);
      }
    }
  }
  return balances;
}

/** Saldo de una cuenta concreta (banco + cuenta) en Bs. */
export function bsAccountBalance(bsWallet, bankId, bucketId) {
  const cents = bsWalletBalanceCents(bsWallet);
  return fromCents(cents?.[bankId]?.[bucketId] ?? 0);
}

/** Saldo total de un banco (todas sus cuentas) en Bs. */
export function bsBankBalance(bsWallet, bankId) {
  const cents = bsWalletBalanceCents(bsWallet)?.[bankId] ?? {};
  return fromCents(Object.values(cents).reduce((sum, value) => sum + value, 0));
}

/** Resumen de saldos para la interfaz. */
export function getBsSummary(bsWallet) {
  const buckets = Array.isArray(bsWallet?.buckets) ? bsWallet.buckets : [];
  const centsByBank = bsWalletBalanceCents(bsWallet);
  const balances = {};
  const bankTotals = {};
  let totalCents = 0;

  for (const [bankId, bucketCents] of Object.entries(centsByBank)) {
    const bankTotal = Object.values(bucketCents).reduce((sum, value) => sum + value, 0);
    const amounts = {};
    for (const [bucketId, cents] of Object.entries(bucketCents)) {
      amounts[bucketId] = fromCents(cents);
    }
    balances[bankId] = amounts;
    bankTotals[bankId] = fromCents(bankTotal);
    totalCents += bankTotal;
  }

  const totalsByType = { income: 0, expense: 0, convert: 0 };
  for (const movement of Array.isArray(bsWallet?.movements) ? bsWallet.movements : []) {
    if (!movement || typeof movement !== 'object') continue;
    if (movement.type === 'income') totalsByType.income += toCents(movement.amount);
    else if (movement.type === 'expense') totalsByType.expense += toCents(movement.amount);
    else if (movement.type === 'convert') totalsByType.convert += toCents(movement.amountBs);
  }

  return {
    balances,
    bankTotals,
    total: fromCents(totalCents),
    buckets,
    totals: {
      income: fromCents(totalsByType.income),
      expense: fromCents(totalsByType.expense),
      convert: fromCents(totalsByType.convert),
    },
  };
}

export function bsWalletHasNegativeBalance(bsWallet) {
  const balances = bsWalletBalanceCents(bsWallet);
  return Object.values(balances).some((bank) =>
    Object.values(bank).some((value) => value < 0),
  );
}

export function bsBucketHasReferences(bsWallet, bucketId) {
  const movements = Array.isArray(bsWallet?.movements) ? bsWallet.movements : [];
  return movements.some((movement) => {
    if (!movement || typeof movement !== 'object') return false;
    if (movement.type === 'income') {
      return (
        Array.isArray(movement.allocations) &&
        movement.allocations.some((alloc) => alloc?.bucketId === bucketId)
      );
    }
    if (movement.type === 'transfer') {
      return movement.fromBucketId === bucketId || movement.toBucketId === bucketId;
    }
    if (movement.type === 'expense' || movement.type === 'convert') {
      return movement.bucketId === bucketId;
    }
    return false;
  });
}

/** Movimientos de la Cartera Bs del más reciente al más antiguo. */
export function sortBsMovements(movements) {
  if (!Array.isArray(movements)) return [];
  return [...movements].sort((a, b) => {
    const dateA = String(a?.date ?? '');
    const dateB = String(b?.date ?? '');
    if (dateA !== dateB) return dateB.localeCompare(dateA);
    const createdA = String(a?.createdAt ?? '');
    const createdB = String(b?.createdAt ?? '');
    if (createdA !== createdB) return createdB.localeCompare(createdA);
    return String(b?.id ?? '').localeCompare(String(a?.id ?? ''));
  });
}

function chronological(a, b) {
  const dateA = String(a?.date ?? '');
  const dateB = String(b?.date ?? '');
  if (dateA !== dateB) return dateA.localeCompare(dateB);
  const createdA = String(a?.createdAt ?? '');
  const createdB = String(b?.createdAt ?? '');
  if (createdA !== createdB) return createdA.localeCompare(createdB);
  return String(a?.id ?? '').localeCompare(String(b?.id ?? ''));
}

function dateToDayNumber(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr))) return null;
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export function bsDaysBetween(fromDate, toDate) {
  const a = dateToDayNumber(fromDate);
  const b = dateToDayNumber(toDate);
  if (a == null || b == null) return 0;
  return Math.max(0, b - a);
}

export function formatBsAge(days) {
  const n = Math.max(0, Math.round(Number(days) || 0));
  if (n === 0) return 'Hoy';
  if (n === 1) return '1 día';
  return `${n} días`;
}

function finalizeLoss(amountCents, costUsd, currentUsd, currentBcv) {
  const lossUsd = costUsd - currentUsd;
  const lossBs = currentBcv > 0 ? lossUsd * currentBcv : 0;
  const lossPct = costUsd > 0 ? (lossUsd / costUsd) * 100 : 0;
  return {
    amount: fromCents(amountCents),
    cents: amountCents,
    costUsd,
    currentUsd,
    lossUsd,
    lossBs,
    lossPct,
  };
}

/**
 * Valora el saldo actual en Bs según la tasa BCV de cada ingreso y la actual.
 * Usa FIFO por banco: los gastos y conversiones consumen primero los ingresos
 * más antiguos; las transferencias conservan la tasa de origen.
 */
export function getBsValuation(bsWallet, currentBcv, today = dayKey()) {
  const current = Number(currentBcv) > 0 ? Number(currentBcv) : 0;
  const movements = Array.isArray(bsWallet?.movements) ? bsWallet.movements : [];
  const sorted = [...movements].sort(chronological);
  const queues = new Map();

  const ensureQueue = (bankId) => {
    if (!queues.has(bankId)) queues.set(bankId, []);
    return queues.get(bankId);
  };
  const pushLot = (bankId, lot) => {
    if (!bankId || lot.cents <= 0) return;
    ensureQueue(bankId).push(lot);
  };
  const consume = (bankId, cents) => {
    const queue = ensureQueue(bankId);
    let remaining = cents;
    const moved = [];
    while (remaining > 0 && queue.length) {
      const lot = queue[0];
      const take = Math.min(lot.cents, remaining);
      lot.cents -= take;
      remaining -= take;
      if (take > 0) moved.push({ ...lot, cents: take });
      if (lot.cents <= 0) queue.shift();
    }
    return { moved, shortfall: remaining };
  };

  for (const movement of sorted) {
    if (!movement || typeof movement !== 'object') continue;
    if (movement.type === 'income') {
      const cents = toCents(movement.amount);
      if (cents <= 0) continue;
      const rate = Number(movement.bcvRate) > 0 ? Number(movement.bcvRate) : current;
      pushLot(movement.bankId, {
        incomeId: movement.id,
        rate,
        cents,
        date: movement.date,
      });
    } else if (movement.type === 'transfer') {
      const cents = toCents(movement.amount);
      const { moved, shortfall } = consume(movement.fromBankId, cents);
      for (const lot of moved) pushLot(movement.toBankId, lot);
      if (shortfall > 0) {
        pushLot(movement.toBankId, {
          incomeId: null,
          rate: current,
          cents: shortfall,
          date: movement.date,
        });
      }
    } else if (movement.type === 'expense') {
      consume(movement.bankId, toCents(movement.amount));
    } else if (movement.type === 'convert') {
      consume(movement.bankId, toCents(movement.amountBs));
    }
  }

  let totalCents = 0;
  let totalCostUsd = 0;
  let totalCurrentUsd = 0;
  const rawByBank = {};
  const rawByIncome = {};
  const lots = [];

  for (const [bankId, queue] of queues.entries()) {
    for (const lot of queue) {
      if (lot.cents <= 0) continue;
      const amount = fromCents(lot.cents);
      const rate = lot.rate > 0 ? lot.rate : current;
      const costUsd = current > 0 && rate > 0 ? amount / rate : 0;
      const currentUsd = current > 0 ? amount / current : 0;
      totalCents += lot.cents;
      totalCostUsd += costUsd;
      totalCurrentUsd += currentUsd;
      lots.push({
        bankId,
        incomeId: lot.incomeId,
        cents: lot.cents,
        rate: lot.rate,
        date: lot.date,
      });

      const bank = rawByBank[bankId] ?? { cents: 0, costUsd: 0, currentUsd: 0 };
      bank.cents += lot.cents;
      bank.costUsd += costUsd;
      bank.currentUsd += currentUsd;
      rawByBank[bankId] = bank;

      if (lot.incomeId) {
        const income = rawByIncome[lot.incomeId] ?? {
          cents: 0,
          costUsd: 0,
          currentUsd: 0,
          date: lot.date,
          rate: lot.rate,
        };
        income.cents += lot.cents;
        income.costUsd += costUsd;
        income.currentUsd += currentUsd;
        if (!income.date) income.date = lot.date;
        rawByIncome[lot.incomeId] = income;
      }
    }
  }

  const byBank = {};
  for (const [bankId, raw] of Object.entries(rawByBank)) {
    byBank[bankId] = finalizeLoss(raw.cents, raw.costUsd, raw.currentUsd, current);
  }
  const byIncome = {};
  for (const [incomeId, raw] of Object.entries(rawByIncome)) {
    const base = finalizeLoss(raw.cents, raw.costUsd, raw.currentUsd, current);
    byIncome[incomeId] = {
      ...base,
      rate: raw.rate,
      date: raw.date,
      ageDays: bsDaysBetween(raw.date, today),
    };
  }

  const total = finalizeLoss(totalCents, totalCostUsd, totalCurrentUsd, current);
  return {
    currentBcv: current,
    today,
    ...total,
    byBank,
    byIncome,
    lots,
  };
}

/** Convierte Bs a USDT redondeando a 2 decimales (lo que se registra). */
export function bsToUsdt(amountBs, rateBsPerUsdt) {
  const amount = Number(amountBs) || 0;
  const rate = Number(rateBsPerUsdt) || 0;
  if (amount <= 0 || rate <= 0) return 0;
  return roundMoney(amount / rate);
}
