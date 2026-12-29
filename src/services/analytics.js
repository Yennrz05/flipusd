const CF_BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';

/**
 * Cloudflare Web Analytics (gratuito, sin cookies).
 * Solo se carga si el build define VITE_CF_BEACON_TOKEN (secreto de GitHub
 * Actions o variable en .env.local). Si no hay token, no hace nada.
 */
export function initAnalytics() {
  if (typeof document === 'undefined') return false;
  const token = String(import.meta.env.VITE_CF_BEACON_TOKEN || '').trim();
  if (!token) return false;
  if (document.querySelector('script[data-cf-beacon]')) return true;

  const script = document.createElement('script');
  script.defer = true;
  script.src = CF_BEACON_SRC;
  script.setAttribute('data-cf-beacon', JSON.stringify({ token }));
  document.head.appendChild(script);
  return true;
}
