import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon';

/**
 * Modal / Bottom sheet responsivo:
 * en web se centra; en móvil se ancla abajo como bottom sheet.
 */
export default function Modal({ title, badge, onClose, children, footer, className = '' }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  // Se monta en <body> para que ningún contenedor con z-index/stacking context
  // (p. ej. la cabecera móvil sticky) deje el modal por debajo de la navegación.
  return createPortal(
    <div
      className="overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className={`sheet${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : 'Diálogo'}
      >
        <div className="sheet__grabber" aria-hidden="true" />
        <div className="sheet__head">
          <div className="sheet__title-row">
            <h2 className="t-title">{title}</h2>
            {badge ? <span className="chip chip--tint-propia">{badge}</span> : null}
          </div>
          <button type="button" className="btn btn--icon btn--soft" aria-label="Cerrar" onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        </div>
        {children}
        {footer ? <div style={{ display: 'flex', gap: 'var(--gutter-sm)' }}>{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
