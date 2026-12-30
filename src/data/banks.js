/**
 * Bancos de Venezuela (banca pública y privada, universal y microfinanciera).
 * Los logos viven en /public/banks para que la PWA funcione sin conexión.
 */

export const BANKS = [
  {
    id: 'cien',
    name: '100% Banco',
    short: '100% Banco',
    type: 'privado',
    kind: 'Universal',
    logo: 'cien.png',
    color: '#1e40af',
  },
  {
    id: 'bancamiga',
    name: 'Bancamiga',
    short: 'Bancamiga',
    type: 'privado',
    kind: 'Universal',
    logo: 'bancamiga.png',
    color: '#0f766e',
  },
  {
    id: 'bancaribe',
    name: 'Bancaribe',
    short: 'Bancaribe',
    type: 'privado',
    kind: 'Universal',
    logo: 'bancaribe.png',
    color: '#0055a5',
  },
  {
    id: 'activo',
    name: 'Banco Activo',
    short: 'Activo',
    type: 'privado',
    kind: 'Universal',
    logo: 'activo.png',
    color: '#1d4ed8',
  },
  {
    id: 'bav',
    name: 'Banco Agrícola de Venezuela',
    short: 'Banco Agrícola',
    type: 'publico',
    kind: 'Universal',
    logo: 'bav.svg',
    color: '#2e7d32',
  },
  {
    id: 'bdt',
    name: 'Banco Digital de los Trabajadores',
    short: 'BDT',
    type: 'publico',
    kind: 'Universal',
    logo: 'bdt.svg',
    color: '#1e3a8a',
  },
  {
    id: 'caroni',
    name: 'Banco Caroní',
    short: 'Caroní',
    type: 'privado',
    kind: 'Universal',
    logo: 'caroni.png',
    color: '#0e7490',
  },
  {
    id: 'tesoro',
    name: 'Banco del Tesoro',
    short: 'Tesoro',
    type: 'publico',
    kind: 'Universal',
    logo: 'tesoro.png',
    color: '#0b5cab',
  },
  {
    id: 'exterior',
    name: 'Banco Exterior',
    short: 'Exterior',
    type: 'privado',
    kind: 'Universal',
    logo: 'exterior.png',
    color: '#0f4c81',
  },
  {
    id: 'n58',
    name: 'N58 Banco Digital',
    short: 'N58',
    type: 'privado',
    kind: 'Universal',
    logo: 'n58.svg',
    color: '#0f172a',
  },
  {
    id: 'mercantil',
    name: 'Mercantil Banco',
    short: 'Mercantil',
    type: 'privado',
    kind: 'Universal',
    logo: 'mercantil.svg',
    color: '#0a2a66',
  },
  {
    id: 'bnc',
    name: 'BNC, Banco Nacional de Crédito',
    short: 'BNC',
    type: 'privado',
    kind: 'Universal',
    logo: 'bnc.png',
    color: '#0057a8',
  },
  {
    id: 'plaza',
    name: 'Banco Plaza',
    short: 'Plaza',
    type: 'privado',
    kind: 'Universal',
    logo: 'plaza.png',
    color: '#0a4d8c',
  },
  {
    id: 'sofitasa',
    name: 'Banco Sofitasa',
    short: 'Sofitasa',
    type: 'privado',
    kind: 'Universal',
    logo: 'sofitasa.png',
    color: '#006341',
  },
  {
    id: 'venezolano',
    name: 'Venezolano de Crédito',
    short: 'Venezolano',
    type: 'privado',
    kind: 'Universal',
    logo: 'venezolano.png',
    color: '#1e3a8a',
  },
  {
    id: 'bancrecer',
    name: 'Bancrecer',
    short: 'Bancrecer',
    type: 'privado',
    kind: 'Microfinanciero',
    logo: 'bancrecer.svg',
    color: '#f58220',
  },
  {
    id: 'banesco',
    name: 'Banesco',
    short: 'Banesco',
    type: 'privado',
    kind: 'Universal',
    logo: 'banesco.svg',
    color: '#0072bc',
  },
  {
    id: 'banfanb',
    name: 'BANFANB',
    short: 'BANFANB',
    type: 'publico',
    kind: 'Universal',
    logo: 'banfanb.svg',
    color: '#0a2a66',
  },
  {
    id: 'bangente',
    name: 'Bangente',
    short: 'Bangente',
    type: 'privado',
    kind: 'Microfinanciero',
    logo: 'bangente.svg',
    color: '#0d9488',
  },
  {
    id: 'banplus',
    name: 'Banplus',
    short: 'Banplus',
    type: 'privado',
    kind: 'Universal',
    logo: 'banplus.svg',
    color: '#004aad',
  },
  {
    id: 'provincial',
    name: 'BBVA Provincial',
    short: 'Provincial',
    type: 'privado',
    kind: 'Universal',
    logo: 'provincial.svg',
    color: '#072146',
  },
  {
    id: 'banco-venezuela',
    name: 'Banco de Venezuela',
    short: 'Banco de Venezuela',
    type: 'publico',
    kind: 'Universal',
    logo: 'banco-venezuela.svg',
    color: '#d71920',
  },
  {
    id: 'bfc',
    name: 'BFC, Banco Fondo Común',
    short: 'BFC',
    type: 'privado',
    kind: 'Universal',
    logo: 'bfc.svg',
    color: '#0057a8',
  },
  {
    id: 'delsur',
    name: 'Del Sur Banco Universal',
    short: 'Del Sur',
    type: 'privado',
    kind: 'Universal',
    logo: 'delsur.png',
    color: '#0e7490',
  },
  {
    id: 'r4',
    name: 'R4 Banco',
    short: 'R4',
    type: 'privado',
    kind: 'Microfinanciero',
    logo: 'r4.svg',
    color: '#d71920',
  },
];

export const BANK_MAP = Object.fromEntries(BANKS.map((bank) => [bank.id, bank]));

/** Bancos sugeridos que se muestran primero en Cartera Bs. */
export const FEATURED_BANK_IDS = ['banco-venezuela', 'bnc', 'bancamiga', 'mercantil'];
export const FEATURED_BANKS = FEATURED_BANK_IDS.map((id) => BANK_MAP[id]).filter(Boolean);

export const BANK_GROUPS = [
  {
    id: 'publico',
    label: 'Banca pública',
    banks: BANKS.filter((bank) => bank.type === 'publico'),
  },
  {
    id: 'privado',
    label: 'Banca privada',
    banks: BANKS.filter((bank) => bank.type === 'privado'),
  },
];

const FALLBACK_BANK = {
  id: 'otro',
  name: 'Banco',
  short: 'Banco',
  type: 'privado',
  kind: '',
  logo: '',
  color: '#64748b',
};

/**
 * Devuelve el banco por id. Los bancos registrados por la usuaria viven en
 * `extraBanks` (Cartera Bs), por lo que se pueden pasar para resolverlos.
 */
export function getBank(bankId, extraBanks = null) {
  if (BANK_MAP[bankId]) return BANK_MAP[bankId];
  if (Array.isArray(extraBanks)) {
    const found = extraBanks.find((bank) => bank && bank.id === bankId);
    if (found) return found;
  }
  return FALLBACK_BANK;
}

export function bankLogoUrl(bank) {
  if (!bank?.logo) return '';
  return `${import.meta.env.BASE_URL}banks/${bank.logo}`;
}

export function bankTypeLabel(bank) {
  if (!bank) return '';
  if (bank.type === 'custom') return 'Banco registrado';
  return bank.type === 'publico' ? 'Banca pública' : 'Banca privada';
}

/** Texto corto de tipo/segmento del banco (sin separadores sobrantes). */
export function bankSubtitle(bank) {
  return [bankTypeLabel(bank), bank.kind].filter(Boolean).join(' · ');
}
