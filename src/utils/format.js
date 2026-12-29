/** Formato de números estilo es-VE (coma decimal, punto de miles). */

const nf2 = new Intl.NumberFormat('es-VE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const nf0 = new Intl.NumberFormat('es-VE', {
  maximumFractionDigits: 0,
});

/** 4865 -> "4.865,00" */
export function fmtNum(value, decimals = 2) {
  if (value == null || Number.isNaN(Number(value))) return '—';
  const n = Number(value);
  return decimals === 0 ? nf0.format(n) : nf2.format(n);
}

/** 4865 -> "4.865,00 Bs" */
export function fmtMoney(value, unit = 'Bs', decimals = 2) {
  return `${fmtNum(value, decimals)} ${unit}`;
}

/** Copia limpia para Pago Móvil: sin símbolos ni espacios, punto decimal. */
export function fmtCopy(value, decimals = 2) {
  if (value == null || Number.isNaN(Number(value))) return '';
  return Number(value).toFixed(decimals);
}

/** "+0,24%" / "-1,10%" */
export function fmtPct(value, { signed = true, decimals = 2 } = {}) {
  if (value == null || Number.isNaN(Number(value))) return '—';
  const n = Number(value);
  const sign = signed && n > 0 ? '+' : '';
  return `${sign}${fmtNum(n, decimals)}%`;
}

/** "10:15 a. m." */
export function fmtTime(dateInput) {
  const d = toDate(dateInput);
  if (!d) return '—';
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const mer = h >= 12 ? 'p. m.' : 'a. m.';
  h = h % 12 || 12;
  return `${h}:${m} ${mer}`;
}

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const MESES_CORTO = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** "12 de diciembre" */
export function fmtDayMonth(dateInput) {
  const d = toDate(dateInput);
  if (!d) return '—';
  return `${d.getDate()} de ${MESES[d.getMonth()]}`;
}

/** "28 dic" (para ejes de gráficas) */
export function fmtShortDate(dateInput) {
  const d = toDate(dateInput);
  if (!d) return '';
  return `${d.getDate()} ${MESES_CORTO[d.getMonth()]}`;
}

/** "Lun 28 dic 2026" (para tooltips) */
export function fmtDateFull(dateInput) {
  const d = toDate(dateInput);
  if (!d) return '';
  const dia = DIAS[d.getDay()];
  const Dia = dia.charAt(0).toUpperCase() + dia.slice(1);
  return `${Dia} ${d.getDate()} ${MESES_CORTO[d.getMonth()]} ${d.getFullYear()}`;
}

/** "22 dic 2026 · 10:15 a. m." */
export function fmtDateTime(dateInput) {
  const d = toDate(dateInput);
  if (!d) return '—';
  return `${d.getDate()} ${MESES_CORTO[d.getMonth()]} ${d.getFullYear()} · ${fmtTime(d)}`;
}

/** "29/12/2026 2:00pm" (formato compacto para mensajes de compartir). */
export function fmtShareDateTime(dateInput = new Date()) {
  const d = toDate(dateInput) ?? new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  let h = d.getHours();
  const min = String(d.getMinutes()).padStart(2, '0');
  const mer = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${dd}/${mm}/${yyyy} ${h}:${min}${mer}`;
}

/** "hoy, 10:15 a. m." / "ayer, 09:00 a. m." / "12 dic 2026 · 10:15 a. m." */
export function fmtRelative(dateInput) {
  const d = toDate(dateInput);
  if (!d) return '—';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const t = d.getTime();
  if (t >= startOfToday) return `hoy, ${fmtTime(d)}`;
  const startOfYesterday = startOfToday - 86400000;
  if (t >= startOfYesterday) return `ayer, ${fmtTime(d)}`;
  return fmtDateTime(d);
}

export function fmtDayName(dateInput) {
  const d = toDate(dateInput);
  if (!d) return '';
  return DIAS[d.getDay()];
}

export function monthName(monthIndex) {
  return MESES[monthIndex] ?? '';
}

export function toDate(value) {
  if (!value) return null;
  // Fecha tipo "YYYY-MM-DD": interpretar en hora local (evita desfase UTC).
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "YYYY-MM-DD" en hora local (clave para historial/calendario). */
export function dayKey(dateInput = new Date()) {
  const d = toDate(dateInput) ?? new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
