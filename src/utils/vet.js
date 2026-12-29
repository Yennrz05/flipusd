/**
 * Fecha y hora de Venezuela (VET, UTC-4, sin horario de verano).
 * El BCV publica la tasa del siguiente día hábil entre las 4:00 y 5:00 p. m.
 */

const VET_OFFSET_MS = 4 * 60 * 60 * 1000;

/** Hora (0-23) en Venezuela para un instante dado. */
export function vetHour(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return new Date(d.getTime() - VET_OFFSET_MS).getUTCHours();
}

/** Clave YYYY-MM-DD del día actual en Venezuela. */
export function vetDayKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const vet = new Date(d.getTime() - VET_OFFSET_MS);
  const y = vet.getUTCFullYear();
  const m = String(vet.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vet.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Desde las 4:00 p. m. (hora Venezuela) ya se puede consultar la tasa siguiente. */
export function isBcvUpdateWindow(date = new Date()) {
  return vetHour(date) >= 16;
}
