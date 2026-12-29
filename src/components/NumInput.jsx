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

/**
 * Limpia lo escrito: dígitos, un separador decimal (coma o punto) y máximo
 * `decimals` decimales. Mientras se edita, la coma y los decimales siempre
 * quedan visibles, rellenando con ceros los espacios libres ("12,00").
 */
function normalizeRaw(candidate, decimals) {
  const compact = String(candidate).replace(/\s/g, '').replace(/[^\d.,]/g, '');
  const sepIndex = compact.search(/[.,]/);
  let intPart = sepIndex === -1 ? compact : compact.slice(0, sepIndex);
  let decPart = '';
  if (sepIndex !== -1 && decimals > 0) {
    decPart = compact
      .slice(sepIndex + 1)
      .replace(/[.,]/g, '')
      .slice(0, decimals);
  }
  intPart = intPart.replace(/^0+(?=\d)/, '');
  if (decimals <= 0) return intPart;
  if (!intPart) intPart = '0';
  return `${intPart},${decPart.padEnd(decimals, '0')}`;
}

/**
 * Calcula dónde debe quedar el cursor dentro del texto normalizado.
 * Si el cursor está antes de la coma, los dígitos se agregan a la parte
 * entera; si está después de la coma, se agregan a los decimales.
 */
function caretInNormalized(candidate, caretPos, clean, decimals) {
  const prefix = String(candidate).slice(0, Math.max(0, caretPos));
  if (decimals <= 0) {
    const digits = (prefix.match(/\d/g) || []).length;
    return Math.min(clean.length, digits);
  }
  const sepIdx = prefix.search(/[.,]/);
  const commaIdx = clean.indexOf(',');
  const intLen = commaIdx === -1 ? clean.length : commaIdx;
  const decLen = commaIdx === -1 ? 0 : clean.length - commaIdx - 1;
  if (sepIdx === -1) {
    const intDigits = (prefix.match(/\d/g) || []).length;
    if (intDigits === 0 && clean[0] === '0') return Math.min(intLen, 1);
    return Math.min(intLen, intDigits);
  }
  const decDigits = (prefix.slice(sepIdx + 1).match(/\d/g) || []).length;
  return intLen + 1 + Math.min(decLen, decDigits);
}

/** Calcula la zona horizontal que ocupa el texto y dónde empieza la coma. */
function getInputTextBounds(el) {
  if (!el) return null;
  const win = el.ownerDocument?.defaultView;
  if (!win) return null;
  const ctx = el.ownerDocument.createElement('canvas').getContext('2d');
  if (!ctx) return null;
  const commaIdx = el.value.indexOf(',');
  const rect = el.getBoundingClientRect();
  const style = win.getComputedStyle(el);
  ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = style.letterSpacing;
  const paddingLeft = parseFloat(style.paddingLeft) || 0;
  const borderLeft = parseFloat(style.borderLeftWidth) || 0;
  const startX = rect.left + borderLeft + paddingLeft - (el.scrollLeft || 0);
  const commaX =
    commaIdx === -1 ? null : startX + ctx.measureText(el.value.slice(0, commaIdx + 1)).width;
  const endX = startX + ctx.measureText(el.value).width;
  return { commaIdx, commaX, endX };
}

/** Carácter insertado según el evento nativo (o el último escrito antes del cursor). */
function insertedCharFromInput(native, rawTarget, caretPos) {
  const data = typeof native?.data === 'string' ? native.data : '';
  if (data) return data;
  const inputType = typeof native?.inputType === 'string' ? native.inputType : '';
  if (inputType && !inputType.startsWith('insert')) return '';
  const pos = Math.max(0, Math.min(rawTarget.length, caretPos ?? rawTarget.length));
  return pos > 0 ? rawTarget.slice(pos - 1, pos) : '';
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
 * NumInput — campo monetario con coma decimal y ceros fijos al editar:
 * "2" → "2,00" · "2,05" → "2,05". Acepta coma o punto como separador.
 * Los dígitos van a la parte entera si el cursor está antes de la coma, o a
 * los decimales si se hace clic después de la coma o se escribe la coma.
 * Los ceros decimales se conservan al borrar y se sobreescriben al escribir.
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
  const selectDecimalsRef = useRef(false);
  const pendingDecimalsRef = useRef(false);
  const pointerFocusRef = useRef(false);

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

  // Al enfocar se selecciona todo (o solo los decimales si se hizo clic allí).
  useLayoutEffect(() => {
    if (!editing) return;
    const el = inputRef.current;
    if (!el) return;
    if (selectDecimalsRef.current) {
      selectDecimalsRef.current = false;
      const commaIdx = raw.indexOf(',');
      if (commaIdx !== -1) el.setSelectionRange(commaIdx + 1, raw.length);
      return;
    }
    if (!selectAllRef.current) return;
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
    const clean = normalizeRaw(candidate, decimals);
    const prev = rawRef.current;
    const caret = caretInNormalized(candidate, caretPos, clean, decimals);
    setRawValue(clean);
    onChange?.(parseRaw(clean));
    if (prev === clean && inputRef.current) {
      const pos = Math.max(0, Math.min(caret, clean.length));
      inputRef.current.setSelectionRange(pos, pos);
      caretRef.current = null;
    } else {
      caretRef.current = caret;
    }
  };

  const insertText = (text) => {
    const el = inputRef.current;
    const current = rawRef.current;
    if (pendingDecimalsRef.current && decimals > 0) {
      const commaIdx = current.indexOf(',');
      if (commaIdx !== -1) {
        pendingDecimalsRef.current = false;
        pristineRef.current = false;
        const candidate = `${current.slice(0, commaIdx + 1)}${text}`;
        commitCandidate(candidate, candidate.length);
        return;
      }
    }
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
      if (decimals <= 0) return;
      const el = inputRef.current;
      const current = rawRef.current;
      const commaIdx = current.indexOf(',');
      const wasPristine = pristineRef.current;
      pristineRef.current = false;
      if (commaIdx === -1) {
        pendingDecimalsRef.current = true;
        commitCandidate(`${current},`, current.length + 1);
        return;
      }
      // La coma ya existe: conserva el texto (incluidos los 00) y, si había
      // selección o el cursor estaba antes de la coma, lo lleva a los decimales.
      if (el) {
        const start = wasPristine ? 0 : (el.selectionStart ?? current.length);
        const end = wasPristine ? current.length : (el.selectionEnd ?? current.length);
        if (start !== end || start <= commaIdx) {
          pendingDecimalsRef.current = true;
          caretRef.current = null;
          el.setSelectionRange(commaIdx + 1, commaIdx + 1);
        }
      }
      return;
    }
    if (key === 'Escape') {
      e.preventDefault();
      pristineRef.current = false;
      pendingDecimalsRef.current = false;
      commitCandidate('', 0);
      return;
    }
    if (key === 'Backspace' || key === 'Delete') {
      e.preventDefault();
      const el = inputRef.current;
      const current = rawRef.current;
      const start = pristineRef.current ? 0 : (el?.selectionStart ?? current.length);
      const end = pristineRef.current ? current.length : (el?.selectionEnd ?? current.length);
      pristineRef.current = false;
      if (start !== end) {
        commitCandidate(current.slice(0, start) + current.slice(end), start);
        return;
      }
      let from;
      let to;
      if (key === 'Backspace') {
        if (start === 0) return;
        if (decimals > 0 && current[start - 1] === ',') {
          // Protege la coma: retrocede sobre el último dígito entero.
          if (start - 2 < 0) return;
          from = start - 2;
          to = start - 1;
        } else {
          from = start - 1;
          to = start;
        }
      } else {
        if (start >= current.length) return;
        if (decimals > 0 && current[start] === ',') {
          // Protege la coma: borra el primer decimal si existe.
          if (start + 1 >= current.length) return;
          from = start + 1;
          to = start + 2;
        } else {
          from = start;
          to = start + 1;
        }
      }
      const next = current.slice(0, from) + current.slice(to);
      const caret = key === 'Delete' ? start : from;
      commitCandidate(next, caret);
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Tab'].includes(key)) {
      pristineRef.current = false;
      pendingDecimalsRef.current = false;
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
    pendingDecimalsRef.current = false;
    const candidate = current.slice(0, start) + pasted + current.slice(end);
    commitCandidate(candidate, start + pasted.length);
  };

  // Respaldo para teclados móviles/IME que no emiten keydown de dígito.
  const onInput = (e) => {
    const native = e.nativeEvent;
    const el = inputRef.current;
    const rawTarget = e.target.value;
    const current = rawRef.current;
    const inputType = typeof native?.inputType === 'string' ? native.inputType : '';
    const typedData = typeof native?.data === 'string' ? native.data : '';
    const caretAfter = e.target.selectionStart ?? rawTarget.length;
    const isInsertion =
      Boolean(typedData) ||
      inputType.startsWith('insert') ||
      (!inputType && rawTarget.length > current.length);
    const inserted = isInsertion ? insertedCharFromInput(native, rawTarget, caretAfter) : '';

    if (
      decimals > 0 &&
      inserted.length === 1 &&
      (inserted === ',' || inserted === '.') &&
      current.includes(',')
    ) {
      // La coma/el punto no deben reemplazar la selección ni borrar los 00.
      const commaIdx = current.indexOf(',');
      const wasPristine = pristineRef.current;
      const start = wasPristine ? 0 : (el?.selectionStart ?? current.length);
      const end = wasPristine ? current.length : (el?.selectionEnd ?? current.length);
      pristineRef.current = false;
      if (el) {
        if (el.value !== current) el.value = current;
        if (start !== end || start <= commaIdx) {
          pendingDecimalsRef.current = true;
          el.setSelectionRange(commaIdx + 1, commaIdx + 1);
        }
      }
      caretRef.current = null;
      return;
    }

    // Primer carácter tras enfocar: reemplaza todo el monto aunque el navegador
    // móvil haya colapsado la selección al final.
    if (pristineRef.current && inputType.startsWith('delete')) {
      const next = normalizeRaw('', decimals);
      pristineRef.current = false;
      pendingDecimalsRef.current = false;
      setRawValue(next);
      onChange?.(parseRaw(next));
      caretRef.current = caretInNormalized('', 0, next, decimals);
      return;
    }

    if (pristineRef.current && isInsertion && inserted && /^[\d.,]+$/.test(inserted)) {
      const next = normalizeRaw(inserted, decimals);
      const caret = caretInNormalized(inserted, inserted.length, next, decimals);
      pristineRef.current = false;
      pendingDecimalsRef.current = false;
      setRawValue(next);
      onChange?.(parseRaw(next));
      caretRef.current = caret;
      return;
    }

    // En modo decimal (coma o clic en los decimales), el primer dígito
    // sobrescribe desde el inicio aunque la selección se haya colapsado.
    if (pendingDecimalsRef.current && decimals > 0 && isInsertion && /^\d+$/.test(inserted)) {
      const commaIdx = current.indexOf(',');
      if (commaIdx !== -1) {
        const candidate = `${current.slice(0, commaIdx + 1)}${inserted}`;
        const next = normalizeRaw(candidate, decimals);
        const caret = caretInNormalized(candidate, candidate.length, next, decimals);
        pristineRef.current = false;
        pendingDecimalsRef.current = false;
        setRawValue(next);
        onChange?.(parseRaw(next));
        caretRef.current = caret;
        return;
      }
    }

    const next = normalizeRaw(rawTarget, decimals);
    pristineRef.current = false;
    setRawValue(next);
    onChange?.(parseRaw(next));
    caretRef.current = caretInNormalized(rawTarget, caretAfter, next, decimals);
  };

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
          const el = inputRef.current;
          if (!el) {
            rest.onPointerDown?.(e);
            return;
          }
          const bounds = getInputTextBounds(el);
          const inDecimals =
            decimals > 0 &&
            bounds?.commaX != null &&
            e.clientX >= bounds.commaX &&
            e.clientX <= bounds.endX + 4;
          const afterText = Boolean(bounds && e.clientX > bounds.endX + 4);
          if (e.currentTarget.ownerDocument?.activeElement === el) {
            pristineRef.current = false;
            if (inDecimals) {
              // Clic en decimales con el campo ya activo: reemplaza los decimales.
              e.preventDefault();
              pendingDecimalsRef.current = true;
              const commaIdx = rawRef.current.indexOf(',');
              if (commaIdx !== -1) el.setSelectionRange(commaIdx + 1, rawRef.current.length);
            } else {
              pendingDecimalsRef.current = false;
              if (afterText) {
                // Fuera del texto: el cursor queda antes de la coma para que
                // escribir siempre modifique la parte entera.
                e.preventDefault();
                const commaIdx = rawRef.current.indexOf(',');
                const pos = commaIdx === -1 ? rawRef.current.length : commaIdx;
                el.setSelectionRange(pos, pos);
              }
            }
          } else {
            // Primer clic/toque: controlamos foco y selección para evitar que
            // en móvil el cursor quede al final después de los 00.
            e.preventDefault();
            pointerFocusRef.current = inDecimals;
            el.focus({ preventScroll: true });
          }
          rest.onPointerDown?.(e);
        }}
        onFocus={(e) => {
          const fromDecimalClick = pointerFocusRef.current;
          pointerFocusRef.current = false;
          pristineRef.current = !fromDecimalClick;
          selectAllRef.current = !fromDecimalClick;
          selectDecimalsRef.current = fromDecimalClick;
          pendingDecimalsRef.current = fromDecimalClick;
          caretRef.current = null;
          setEditing(true);
          setRawValue(toRaw(value, decimals));
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          pointerFocusRef.current = false;
          selectDecimalsRef.current = false;
          pendingDecimalsRef.current = false;
          pristineRef.current = false;
          selectAllRef.current = false;
          setEditing(false);
          rest.onBlur?.(e);
        }}
      />
      {clearable ? (
        <button
          type="button"
          className="num-input-clear"
          aria-label="Borrar todo"
          title="Borrar todo"
          onClick={() => {
            setEditing(false);
            pendingDecimalsRef.current = false;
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
