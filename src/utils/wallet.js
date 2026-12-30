/**
 * Cálculos de la Cartera USDT.
 * Los saldos siempre se derivan de los movimientos para que el total y las
 * subdivisiones nunca queden desincronizados.
 */

export function roundMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function toCents(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function fromCents(cents) {
  const n = Number(cents);
  return Number.isFinite(n) ? n / 100 : 0;
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** Cuenta virtual para el USDT que está en la billetera sin subdividir. */
export const GENERAL_BUCKET_ID = 'general';
export const GENERAL_BUCKET_NAME = 'Saldo general';

/** Cuentas de la cartera: saldo general + subdivisiones creadas por el usuario. */
export function getWalletAccounts(wallet) {
  const buckets = Array.isArray(wallet?.buckets) ? wallet.buckets : [];
  return [
    { id: GENERAL_BUCKET_ID, name: GENERAL_BUCKET_NAME, general: true },
    ...buckets,
  ];
}

/** Saldos por cuenta expresados en céntimos (enteros) para sumar sin errores. */
export function walletBalanceCents(wallet) {
  const balances = { [GENERAL_BUCKET_ID]: 0 };
  const buckets = Array.isArray(wallet?.buckets) ? wallet.buckets : [];
  for (const bucket of buckets) balances[bucket.id] = 0;

  const movements = Array.isArray(wallet?.movements) ? wallet.movements : [];
  for (const movement of movements) {
    if (!movement || typeof movement !== 'object') continue;
    if (movement.type === 'income' && Array.isArray(movement.allocations)) {
      for (const alloc of movement.allocations) {
        if (alloc && hasOwn(balances, alloc.bucketId)) {
          balances[alloc.bucketId] += toCents(alloc.amount);
        }
      }
    } else if (movement.type === 'transfer') {
      if (hasOwn(balances, movement.fromBucketId)) {
        balances[movement.fromBucketId] -= toCents(movement.amount);
      }
      if (hasOwn(balances, movement.toBucketId)) {
        balances[movement.toBucketId] += toCents(movement.amount);
      }
    } else if (movement.type === 'withdraw') {
      if (hasOwn(balances, movement.bucketId)) {
        balances[movement.bucketId] -= toCents(movement.amount);
      }
    }
  }
  return balances;
}

/** Resumen listo para la interfaz: saldos, total e ingresos separados por método. */
export function getWalletSummary(wallet) {
  const buckets = Array.isArray(wallet?.buckets) ? wallet.buckets : [];
  const movements = Array.isArray(wallet?.movements) ? wallet.movements : [];
  const centsByBucket = walletBalanceCents(wallet);
  const knownAccounts = new Set([GENERAL_BUCKET_ID, ...buckets.map((bucket) => bucket.id)]);

  const generalCents = centsByBucket[GENERAL_BUCKET_ID] ?? 0;
  const balances = { [GENERAL_BUCKET_ID]: fromCents(generalCents) };
  let totalCents = generalCents;
  for (const bucket of buckets) {
    const cents = centsByBucket[bucket.id] ?? 0;
    balances[bucket.id] = fromCents(cents);
    totalCents += cents;
  }

  const incomeCents = { compra: 0, bpay: 0, binance: 0 };
  for (const movement of movements) {
    if (!movement || movement.type !== 'income' || !Array.isArray(movement.allocations)) continue;
    if (!hasOwn(incomeCents, movement.method)) continue;
    for (const alloc of movement.allocations) {
      if (alloc && knownAccounts.has(alloc.bucketId)) {
        incomeCents[movement.method] += toCents(alloc.amount);
      }
    }
  }

  return {
    balances,
    general: fromCents(generalCents),
    total: fromCents(totalCents),
    incomeByMethod: {
      compra: fromCents(incomeCents.compra),
      bpay: fromCents(incomeCents.bpay),
      binance: fromCents(incomeCents.binance),
    },
  };
}

/** ¿Algún saldo quedaría negativo con estos movimientos? */
export function walletHasNegativeBalance(wallet) {
  const cents = walletBalanceCents(wallet);
  return Object.values(cents).some((value) => value < 0);
}

/** ¿La subdivisión aparece en algún movimiento (ingreso, transferencia o retiro)? */
export function walletBucketHasReferences(wallet, bucketId) {
  const movements = Array.isArray(wallet?.movements) ? wallet.movements : [];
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
    if (movement.type === 'withdraw') {
      return movement.bucketId === bucketId;
    }
    return false;
  });
}

/** Movimientos ordenados del más reciente al más antiguo (fecha del movimiento). */
export function sortWalletMovements(movements) {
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
