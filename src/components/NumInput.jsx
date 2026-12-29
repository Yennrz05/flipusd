import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from './Icon';
import { fmtNum } from '../utils/format';

/** Valor numérico -> texto editable sin separador de miles ("1900,50"). */
function toRaw(value, decimals) {
  const n = Math.max(0, Number(value) || 0);
  const fixed = n.toFixed(decimals);
  if (decimals <= 0) return fixed;
  const [intPart, decPart = ''] = fixed.split('.');
  return `${intPart},${decPart}`;
}

function parseRaw(raw) {
  const n = Number(String(raw).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

/** Limpia lo escrito: dígitos, un separador decimal (coma o punto) y máximo `decimals` decimales. */
function normalizeRaw(candidate, decimals) {
  const compact = String(candidate).replace(/\s/g, '').replace(/[^\d.,]/g, '');
  const sepIndex = compact.search(/[.,]/);
  let intPart = sepIndex === -1 ? compact : compact.slice(0, sepIndex);
  let hasSep = sepIndex !== -1 && decimals > 0;
  let decPart = '';
  if (sepIndex !== -1 && decimals > 0) {
    decPart = compact
      .slice(sepIndex + 1)
      .replace(/[.,]/g, '')
      .slice(0, decimals);
  }
  intPart = intPart.replace(/^0+(?=\d)/, '');
  if (!intPart) intPart = hasSep ? '0' : '';
  return intPart + (hasSep ? `,${decPart}` : '');
}

/** Interpreta texto pegado, aceptando formato "1.900,10" o "1900.10". */
function normalizePasted(text, decimals) {
  let s = String(text).trim().replace(/\s/g, '').replace(/[^\d.,]/g, '');
  if (!s) return '';
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    s = s.replace(/\./g, '');
  } else if (hasDot && !hasComma) {
    const dots = (s.match(/\./g) || []).length;
    if (dots > 1 || /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  }
  return normalizeRaw(s, decimals);
}

/**
 * NumInput — campo monetario de escritura decimal natural:
 * "2" → 2 · "2," → 2, · "2,05" → 2,05. Acepta coma o punto como separador.
 * Al salir del campo se muestra formateado ("2,05" / "1.900,10").
 * La moneda se muestra a la derecha como segmento fijo ("12,50 | $"),
 * y se puede borrar todo (Esc o botón de borrar).
 */
export default function NumInput({
  value = 0,
  onChange,
  decimals = 2,
  unit = '',
  clearable = true,
  className = '',
  ...rest
}) {
  const [editing, setEditing] = useState(false);
  const [raw, setRaw] = useState('');
  const rawRef = useRef('');
  const inputRef = useRef(null);
  const caretRef = useRef(null);
  const pristineRef = useRef(false);
  const selectAllRef = useRef(false);

  const setRawValue = (next) => {
    rawRef.current = next;
    setRaw(next);
  };

  // Si el valor cambia desde fuera (atajos, calculadora, historial) mientras se edita.
  useEffect(() => {
    if (!editing) return;
    const cur = parseRaw(rawRef.current);
    const next = Math.max(0, Number(value) || 0);
    if (Math.abs(cur - next) > 1e-9) setRawValue(toRaw(next, decimals));
  }, [value, decimals, editing]);

  // Al enfocar se selecciona todo para que escribir reemplace el monto anterior.
  useLayoutEffect(() => {
    if (!editing || !selectAllRef.current) return;
    const el = inputRef.current;
    if (!el) return;
    selectAllRef.current = false;
    el.select();
  }, [editing, raw]);

  // Restaura el cursor después de normalizar el texto.
  useLayoutEffect(() => {
    if (!editing || caretRef.current == null) return;
    const el = inputRef.current;
    if (!el) return;
    const pos = Math.max(0, Math.min(caretRef.current, raw.length));
    el.setSelectionRange(pos, pos);
    caretRef.current = null;
  }, [raw, editing]);

  const commitCandidate = (candidate, caretPos) => {
    const prefix = normalizeRaw(candidate.slice(0, Math.max(0, caretPos)), decimals);
    const clean = normalizeRaw(candidate, decimals);
    setRawValue(clean);
    onChange?.(parseRaw(clean));
    caretRef.current = Math.min(clean.length, prefix.length);
  };

  const insertText = (text) => {
    const el = inputRef.current;
    const current = rawRef.current;
    const start = pristineRef.current ? 0 : (el?.selectionStart ?? current.length);
    const end = pristineRef.current ? current.length : (el?.selectionEnd ?? current.length);
    pristineRef.current = false;
    const candidate = current.slice(0, start) + text + current.slice(end);
    commitCandidate(candidate, start + text.length);
  };

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key;

    if (/^\d$/.test(key)) {
      e.preventDefault();
      insertText(key);
      return;
    }
    if (key === ',' || key === '.') {
      e.preventDefault();
      insertText(',');
      return;
    }
    if (key === 'Escape') {
      e.preventDefault();
      pristineRef.current = false;
      commitCandidate('', 0);
      return;
    }
    if (key === 'Backspace' || key === 'Delete') {
      e.preventDefault();
      const el = inputRef.current;
      const current = rawRef.current;
      const start = el?.selectionStart ?? current.length;
      const end = el?.selectionEnd ?? current.length;
      pristineRef.current = false;
      let next;
      let caret;
      if (start !== end) {
        next = current.slice(0, start) + current.slice(end);
        caret = start;
      } else if (key === 'Backspace') {
        if (start === 0) return;
        next = current.slice(0, start - 1) + current.slice(start);
        caret = start - 1;
      } else {
        if (start >= current.length) return;
        next = current.slice(0, start) + current.slice(start + 1);
        caret = start;
      }
      commitCandidate(next, caret);
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Tab'].includes(key)) {
      pristineRef.current = false;
    }
  };

  const onPaste = (e) => {
    const pasted = normalizePasted(e.clipboardData?.getData('text') ?? '', decimals);
    if (!pasted) return;
    e.preventDefault();
    const el = inputRef.current;
    const current = rawRef.current;
    const start = pristineRef.current ? 0 : (el?.selectionStart ?? current.length);
    const end = pristineRef.current ? current.length : (el?.selectionEnd ?? current.length);
    pristineRef.current = false;
    const candidate = current.slice(0, start) + pasted + current.slice(end);
    commitCandidate(candidate, start + pasted.length);
  };

  // Respaldo para teclados móviles/IME que no emiten keydown de dígito.
  const onInput = (e) => {
    const native = e.nativeEvent;
    const firstInput =
      pristineRef.current &&
      native?.inputType === 'insertText' &&
      typeof native.data === 'string' &&
      native.data.length > 0;
    const next = firstInput
      ? normalizeRaw(native.data, decimals)
      : normalizeRaw(e.target.value, decimals);
    pristineRef.current = false;
    const caret = e.target.selectionStart ?? next.length;
    setRawValue(next);
    onChange?.(parseRaw(next));
    caretRef.current = firstInput ? next.length : Math.min(next.length, caret);
  };

  const showClear = clearable && (editing ? parseRaw(raw) > 0 : (Number(value) || 0) > 0);
  const displayValue = editing ? raw : fmtNum(Number(value) || 0, decimals);

  return (
    <div className={`num-input-wrap ${className}`.trim()} data-unit={unit || undefined}>
      <input
        {...rest}
        ref={inputRef}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className="input num"
        value={displayValue}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onChange={onInput}
        onPointerDown={(e) => {
          if (inputRef.current && e.currentTarget.ownerDocument?.activeElement === inputRef.current) {
            pristineRef.current = false;
          }
          rest.onPointerDown?.(e);
        }}
        onFocus={(e) => {
          pristineRef.current = true;
          selectAllRef.current = true;
          caretRef.current = null;
          setEditing(true);
          setRawValue(toRaw(value, decimals));
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          pristineRef.current = false;
          selectAllRef.current = false;
          setEditing(false);
          rest.onBlur?.(e);
        }}
      />
      {showClear ? (
        <button
          type="button"
          className="num-input-clear"
          aria-label="Borrar todo"
          title="Borrar todo"
          onClick={() => {
            setEditing(false);
            setRawValue('');
            onChange?.(0);
            inputRef.current?.focus();
          }}
        >
          <Icon name="backspace" size={18} />
        </button>
      ) : null}
      {unit ? (
        <span className="num-input-unit" aria-hidden="true">
          {unit}
        </span>
      ) : null}
    </div>
  );
}
