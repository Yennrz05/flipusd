import { useRef, useState } from 'react';
import Modal from './Modal';
import Icon from './Icon';

function isIncluded(item, selected) {
  return Boolean(item.locked) || Boolean(selected[item.id]);
}

/**
 * Compone el mensaje con los bloques incluidos.
 * Los bloques `locked` siempre se incluyen; los que tienen `gapBefore`
 * añaden una línea en blanco antes si ya hay contenido.
 */
function composeMessage(items, selected) {
  const parts = [];
  items.forEach((item) => {
    if (!isIncluded(item, selected)) return;
    if (item.gapBefore && parts.length > 0) parts.push('');
    parts.push(item.text);
  });
  return parts.join('\n');
}

function defaultSelection(items) {
  const map = {};
  items.forEach((item) => {
    map[item.id] = item.locked ? true : item.defaultSelected === true;
  });
  return map;
}

function previewText(text) {
  return String(text).replace(/\s*\n\s*/g, ' · ');
}

/**
 * Editor de mensaje para compartir por WhatsApp:
 * permite marcar/desmarcar bloques, editar el texto final y copiarlo o enviarlo.
 */
export default function ShareModal({ title = 'Compartir por WhatsApp', subtitle, items, onClose }) {
  // Instantánea de los bloques al abrir, para que el mensaje no cambie bajo el usuario.
  const [baseItems] = useState(() => items);

  const [selected, setSelected] = useState(() => defaultSelection(baseItems));
  const [text, setText] = useState(() => composeMessage(baseItems, defaultSelection(baseItems)));
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(null);

  const visibleItems = baseItems.filter((item) => !item.hidden);
  const optionalItems = baseItems.filter((item) => !item.locked);
  const selectedCount = optionalItems.filter((item) => selected[item.id]).length;
  const allSelected = selectedCount === optionalItems.length;
  const hasText = Boolean(text.trim());

  const applySelection = (nextSelected) => {
    setSelected(nextSelected);
    setText(composeMessage(baseItems, nextSelected));
    setCopied(false);
  };

  const toggle = (item) => {
    if (item.locked) return;
    applySelection({ ...selected, [item.id]: !selected[item.id] });
  };

  const selectAll = (value) => {
    const next = {};
    baseItems.forEach((item) => {
      next[item.id] = item.locked ? true : value;
    });
    applySelection(next);
  };

  const reset = () => {
    applySelection(defaultSelection(baseItems));
  };

  const copy = async () => {
    if (!hasText) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 1400);
  };

  const sendWhatsApp = () => {
    if (!hasText) return;
    window.open(`https://wa.me/?text=${encodeURIComponent(text.trim())}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      className="sheet--share"
      footer={
        <>
          <button type="button" className="btn btn--soft btn--block" onClick={copy} disabled={!hasText}>
            <Icon name={copied ? 'check' : 'copy'} size={16} />
            <span>{copied ? 'Copiado' : 'Copiar'}</span>
          </button>
          <button type="button" className="btn btn--whatsapp btn--block" onClick={sendWhatsApp} disabled={!hasText}>
            <Icon name="whatsapp" size={16} />
            <span>Enviar</span>
          </button>
        </>
      }
    >
      <p className="share-hint">
        {subtitle || 'Marca lo que quieras incluir y edita el mensaje antes de enviarlo.'}
      </p>

      <div className="share-pick">
        <div className="share-pick__head">
          <span className="field__label">Incluir en el mensaje</span>
          <div className="share-pick__tools">
            <button type="button" className="share-tool" onClick={() => selectAll(true)} disabled={allSelected}>
              Todo
            </button>
            <button type="button" className="share-tool" onClick={() => selectAll(false)} disabled={selectedCount === 0}>
              Ninguno
            </button>
            <button type="button" className="share-tool" onClick={reset}>
              Restablecer
            </button>
          </div>
        </div>

        <div className="share-items" role="group" aria-label="Contenido a compartir">
          {visibleItems.map((item) => {
            const isOn = isIncluded(item, selected);
            const body = (
              <span className="share-item__body">
                <span className="share-item__label">
                  <span>{item.label}</span>
                  {item.locked ? <span className="share-item__fixed">Siempre</span> : null}
                </span>
                <span className="share-item__preview">{previewText(item.text)}</span>
              </span>
            );

            if (item.locked) {
              return (
                <div key={item.id} className="share-item is-selected is-locked" aria-label={`${item.label} (siempre incluido)`}>
                  <span className="check-box" aria-hidden="true">
                    <Icon name="check" size={16} />
                  </span>
                  {body}
                </div>
              );
            }

            return (
              <label key={item.id} className={`share-item${isOn ? ' is-selected' : ''}`}>
                <input type="checkbox" checked={isOn} onChange={() => toggle(item)} />
                <span className="check-box" aria-hidden="true">
                  <Icon name="check" size={16} />
                </span>
                {body}
              </label>
            );
          })}
        </div>
      </div>

      <label className="field">
        <span className="field__label">Mensaje final (editable)</span>
        <textarea
          className="input share-textarea"
          value={text}
          rows={7}
          spellCheck="true"
          placeholder="Escribe aquí el mensaje que quieres enviar…"
          onChange={(e) => {
            setText(e.target.value);
            setCopied(false);
          }}
        />
      </label>
    </Modal>
  );
}
