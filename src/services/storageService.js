/**
 * storageService — Persistencia local (localStorage) offline-first.
 * Abstrae el acceso para poder migrar a IndexedDB sin tocar el resto de la app.
 */

const NS = 'flipusd:';

function key(k) {
  return NS + k;
}

export function load(k, fallback = null) {
  try {
    const raw = localStorage.getItem(key(k));
    if (raw == null) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function save(k, value) {
  try {
    localStorage.setItem(key(k), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function remove(k) {
  try {
    localStorage.removeItem(key(k));
  } catch {
    /* noop */
  }
}

/** Exporta todo el estado persistido como objeto JSON serializable. */
export function exportAll() {
  return {
    app: 'FlipUSD',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      rates: load('rates', null),
      customRate: load('customRate', null),
      lists: load('lists', []),
      history: load('history', []),
      wallet: load('wallet', null),
      bsWallet: load('bsWallet', null),
      views: load('views', null),
      prefs: load('prefs', null),
      sharePrefs: load('sharePrefs', null),
    },
  };
}

/** Importa un respaldo previamente exportado. Devuelve {ok, error}. */
export function importAll(payload) {
  try {
    if (!payload || payload.app !== 'FlipUSD' || !payload.data) {
      return { ok: false, error: 'Archivo de respaldo no válido.' };
    }
    const { rates, customRate, lists, history, wallet, bsWallet, views, prefs, sharePrefs } =
      payload.data;
    if (rates) save('rates', rates);
    if (customRate) save('customRate', customRate);
    if (lists) save('lists', lists);
    if (history) save('history', history);
    if (wallet) save('wallet', wallet);
    if (bsWallet) save('bsWallet', bsWallet);
    if (views) save('views', views);
    if (prefs) save('prefs', prefs);
    if (sharePrefs) save('sharePrefs', sharePrefs);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: 'No se pudo leer el respaldo.' };
  }
}

/** Dispara la descarga de un archivo JSON en el navegador. */
export function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Lee un File JSON y devuelve una promesa con su contenido parseado. */
export function readJsonFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        resolve(JSON.parse(String(reader.result)));
      } catch {
        reject(new Error('JSON inválido'));
      }
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.readAsText(file);
  });
}
