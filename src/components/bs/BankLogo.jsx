import { useState } from 'react';
import { bankLogoUrl, getBank } from '../../data/banks';

/**
 * Logo local del banco (public/banks) con respaldo de iniciales si la imagen
 * no carga. Fondo blanco para que los logos se lean en tema claro y oscuro.
 */
export default function BankLogo({ bank, bankId, banks = null, size = 'md', className = '' }) {
  const info = bank ?? getBank(bankId, banks);
  const [failed, setFailed] = useState(false);
  const src = bankLogoUrl(info);
  const classes = ['bank-logo', `bank-logo--${size}`, className].filter(Boolean).join(' ');

  return (
    <span
      className={classes}
      style={{ '--bank-color': info.color || '#64748b' }}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={`Logo de ${info.name}`}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="bank-logo__fallback" aria-hidden="true">
          {(info.short || info.name || 'B').slice(0, 3)}
        </span>
      )}
    </span>
  );
}
