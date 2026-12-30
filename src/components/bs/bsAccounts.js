import { getBank } from '../../data/banks';
import { getBsBuckets, getBsSummary } from '../../utils/bsWallet';
import { fromCents, toCents } from '../../utils/wallet';

export function bsAccountKey(bankId, bucketId) {
  return `${bankId}:${bucketId}`;
}

export function parseBsAccountKey(key) {
  const raw = String(key ?? '');
  const index = raw.indexOf(':');
  if (index <= 0) return null;
  return { bankId: raw.slice(0, index), bucketId: raw.slice(index + 1) };
}

export function bsAccountLabel(bank, bucket) {
  return `${bank?.short ?? bank?.name ?? 'Banco'} · ${bucket?.name ?? 'Cuenta'}`;
}

/** Cuentas (banco + saldo general/subdivisión) que tienen saldo mayor a cero. */
export function getFundedBsAccounts(bsWallet) {
  const buckets = getBsBuckets(bsWallet);
  const summary = getBsSummary(bsWallet);
  const accounts = [];
  for (const [bankId, amounts] of Object.entries(summary.balances)) {
    if (!bsWallet.banks.some((bank) => bank.id === bankId)) continue;
    const bank = getBank(bankId, bsWallet.banks);
    for (const bucket of buckets) {
      const cents = toCents(amounts?.[bucket.id] ?? 0);
      if (cents > 0) {
        const balance = fromCents(cents);
        accounts.push({
          key: bsAccountKey(bankId, bucket.id),
          bankId,
          bucketId: bucket.id,
          bank,
          bucket,
          balance,
          label: bsAccountLabel(bank, bucket),
        });
      }
    }
  }
  return accounts.sort((a, b) => b.balance - a.balance);
}

/** Todas las cuentas posibles: cada banco registrado con saldo general o subdivisión. */
export function getAllBsAccounts(bsWallet) {
  const buckets = getBsBuckets(bsWallet);
  const banks = Array.isArray(bsWallet.banks) ? bsWallet.banks : [];
  return banks.flatMap((bank) =>
    buckets.map((bucket) => ({
      key: bsAccountKey(bank.id, bucket.id),
      bankId: bank.id,
      bucketId: bucket.id,
      bank,
      bucket,
      label: bsAccountLabel(bank, bucket),
    })),
  );
}
