import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import { fmtNum } from '../utils/format';

/**
 * NumInput — campo monetario donde cada dígito se coloca en su unidad
 * automáticamente (estilo TPV): "5"→0,05 · "50"→0,50 · "500"→5,00.
 * La moneda se muestra a la derecha como segmento fijo ("12,50 | $"),
 * y se puede borrar todo (selección total + retroceso, Esc o botón ✕).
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
  const toDigits = (v) => String(Math.round((Number(v) || 0) * 10 ** decimals) || 0);
  const [digits, setDigits] = useState(() => toDigits(value));
  const inputRef = useRef(null);

  // Sincroniza si el valor cambia desde fuera (atajos, calculadora, historial).
  useEffect(() => {
    const v = Number(value) || 0;
    if (Math.round(v * 10 ** decimals) !== Number(digits)) {
      setDigits(toDigits(v));
    }
  }, [value, decimals]);

  const commit = (next) => {
    const clean = String(next).replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    setDigits(clean);
    onChange?.(Number(clean || 0) / 10 ** decimals);
  };

  const hasSelection = () => {
    const el = inputRef.current;
    return el && el.selectionStart !== el.selectionEnd;
  };

  const onKeyDown = (e) => {
    // Selección activa + borrar → limpia todo el campo.
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      if (hasSelection() || e.key === 'Delete') commit('');
      else commit(digits.slice(0, -1));
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      commit('');
      return;
    }
    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      if (hasSelection()) commit(e.key);
      else commit(digits + e.key);
    }
  };

  const onPaste = (e) => {
    const text = e.clipboardData.getData('text').replace(/\D/g, '');
    if (text) {
      e.preventDefault();
      commit(text);
    }
  };

  // Respaldo para teclados móviles que no emiten keydown de dígito.
  const onInput = (e) => {
    const stripped = e.target.value.replace(/\D/g, '');
    if (stripped === digits) return;
    if (stripped.length < digits.length) commit(digits.slice(0, -1));
    else commit(stripped);
  };

  const showClear = clearable && Number(digits) > 0;

  return (
    <div className={`num-input-wrap ${className}`.trim()} data-unit={unit || undefined}>
      <input
        {...rest}
        ref={inputRef}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className="input num"
        value={fmtNum(Number(digits || 0) / 10 ** decimals, decimals)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onChange={onInput}
        onFocus={(e) => {
          const el = e.target;
          requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length));
          rest.onFocus?.(e);
        }}
      />
      {showClear ? (
        <button
          type="button"
          className="num-input-clear"
          aria-label="Borrar todo"
          title="Borrar todo"
          onClick={() => {
            commit('');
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
