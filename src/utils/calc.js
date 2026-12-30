/**
 * Cálculos de conversión y brecha.
 * Todas las tasas se expresan en Bs por 1 unidad de la moneda.
 *   bcv   = Bs por 1 USD (tasa BCV)
 *   eur   = Bs por 1 EUR (tasa Euro BCV)
 *   usdt  = Bs por 1 USDT (P2P)
 *   propia = Bs por 1 unidad de la tasa personalizada
 *   bs    = 1 (ya está en bolívares)
 */

export const CURRENCIES = ['BS', 'BCV', 'EUR', 'USDT', 'PROPIA'];

export const CURRENCY_INFO = {
  BS: { key: 'BS', label: 'Bs', short: 'Bs', unit: 'Bs', symbol: 'Bs', tag: 'Bs', dot: 'propia', coin: 'bs' },
  BCV: { key: 'BCV', label: 'BCV', short: 'BCV', unit: '$', symbol: '$', tag: 'BCV', dot: 'bcv', coin: 'bcv' },
  EUR: { key: 'EUR', label: 'Eur', short: 'Eur', unit: 'EUR', symbol: '€', tag: 'EUR', dot: 'euro', coin: 'euro' },
  USDT: { key: 'USDT', label: 'USDT', short: 'USDT', unit: 'USDT', symbol: 'USDT', tag: 'USDT', dot: 'usdt', coin: 'usdt' },
  PROPIA: { key: 'PROPIA', label: 'Personalizada', short: 'Personalizada', unit: 'PERS', symbol: 'PERS', tag: 'PERS', dot: 'propia', coin: 'propia' },
};

export function getRateValue(rates, currency) {
  switch (currency) {
    case 'BS':
      return 1;
    case 'BCV':
      return Number(rates.bcv) || 0;
    case 'EUR':
      return Number(rates.eur) || 0;
    case 'USDT':
      return Number(rates.usdt) || 0;
    case 'PROPIA':
      return Number(rates.propia) || 0;
    default:
      return 0;
  }
}

/** Monto en `from` -> Bs. */
export function toBs(amount, from, rates) {
  return (Number(amount) || 0) * getRateValue(rates, from);
}

/** Monto en Bs -> `to`. */
export function fromBs(bs, to, rates) {
  const r = getRateValue(rates, to);
  if (!r) return 0;
  return bs / r;
}

/** Monto en `from` -> `to`. */
export function convert(amount, from, to, rates) {
  return fromBs(toBs(amount, from, rates), to, rates);
}

/** Equivalencias simultáneas del monto dado. */
export function equivalences(amount, from, rates, { multiplier = 1 } = {}) {
  const effective = (Number(amount) || 0) * multiplier;
  const bs = toBs(effective, from, rates);
  return {
    BS: bs,
    BCV: fromBs(bs, 'BCV', rates),
    EUR: fromBs(bs, 'EUR', rates),
    USDT: fromBs(bs, 'USDT', rates),
    PROPIA: fromBs(bs, 'PROPIA', rates),
  };
}

/**
 * Brecha = cuánto % más caro está un activo respecto a la tasa BCV.
 *   brechaBcvUsdt = (usdt - bcv) / bcv * 100
 *   brechaBcvEur  = (eur  - bcv) / bcv * 100
 */
export function brechaBcvUsdt(rates) {
  const bcv = Number(rates.bcv) || 0;
  const usdt = Number(rates.usdt) || 0;
  if (!bcv) return 0;
  return ((usdt - bcv) / bcv) * 100;
}

export function brechaBcvEur(rates) {
  const bcv = Number(rates.bcv) || 0;
  const eur = Number(rates.eur) || 0;
  if (!bcv) return 0;
  return ((eur - bcv) / bcv) * 100;
}

/** @deprecated Usar brechaBcvUsdt / brechaBcvEur. */
export function brecha(rates) {
  return brechaBcvUsdt(rates);
}

/** Variación porcentual vs valor anterior. */
export function variation(current, previous) {
  const prev = Number(previous) || 0;
  const cur = Number(current) || 0;
  if (!prev) return 0;
  return ((cur - prev) / prev) * 100;
}

export const IVA = 0.16;
export const IGTF = 0.03;

export function applyTaxes(amount, { iva = false, igtf = false } = {}) {
  let n = Number(amount) || 0;
  if (iva) n *= 1 + IVA;
  if (igtf) n *= 1 + IGTF;
  return n;
}

/** Subtotal en Bs de un ítem de lista (precio × cantidad, sin IVA). */
export function listItemSubtotalBs(item, rates) {
  const price = Number(item?.price) || 0;
  const qty = Number(item?.qty) || 1;
  return toBs(price * qty, item?.rate, rates);
}

/** Total en Bs de un ítem de lista, agregando IVA (16%) si está activado. */
export function listItemTotalBs(item, rates) {
  return applyTaxes(listItemSubtotalBs(item, rates), { iva: Boolean(item?.iva) });
}

/** Parte de IVA (16%) incluida en el total del ítem, en Bs. */
export function listItemIvaBs(item, rates) {
  if (!item?.iva) return 0;
  return applyTaxes(listItemSubtotalBs(item, rates), { iva: true }) - listItemSubtotalBs(item, rates);
}

/** Evaluador aritmético seguro para la calculadora (+ − × ÷ y paréntesis). */
export function evalExpression(expr) {
  const clean = String(expr)
    .replace(/\s+/g, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/,/g, '.');
  if (!clean) return 0;
  if (!/^[-+*/().0-9]+$/.test(clean)) return NaN;

  // Algoritmo shunting-yard mínimo sin eval()
  const tokens = clean.match(/\d+\.?\d*|[-+*/()]/g) ?? [];
  const output = [];
  const ops = [];
  const prec = { '+': 1, '-': 1, '*': 2, '/': 2 };
  let prevType = 'op';

  for (const t of tokens) {
    if (/^\d/.test(t)) {
      output.push(Number(t));
      prevType = 'num';
    } else if (t === '(') {
      ops.push(t);
      prevType = 'op';
    } else if (t === ')') {
      while (ops.length && ops[ops.length - 1] !== '(') output.push(ops.pop());
      ops.pop();
      prevType = 'num';
    } else {
      // unario al inicio o tras operador/paréntesis
      if (t === '-' && (prevType === 'op' || prevType === '(')) {
        output.push(0);
      }
      while (
        ops.length &&
        ops[ops.length - 1] !== '(' &&
        prec[ops[ops.length - 1]] >= prec[t]
      ) {
        output.push(ops.pop());
      }
      ops.push(t);
      prevType = 'op';
    }
    if (t === '(') prevType = '(';
  }
  while (ops.length) output.push(ops.pop());

  const st = [];
  for (const t of output) {
    if (typeof t === 'number') {
      st.push(t);
    } else {
      const b = st.pop();
      const a = st.pop();
      if (a === undefined || b === undefined) return NaN;
      st.push(t === '+' ? a + b : t === '-' ? a - b : t === '*' ? a * b : a / b);
    }
  }
  const res = st.pop();
  return Number.isFinite(res) ? res : NaN;
}
