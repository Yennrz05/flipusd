import { createContext, useCallback, useContext, useRef, useState } from 'react';
import Modal from '../components/Modal';

/**
 * Diálogos personalizados (confirm / prompt) y notificaciones (notify),
 * para no usar los nativos de JS (window.confirm/prompt/alert).
 */
const DialogContext = createContext({
  confirm: () => Promise.resolve(false),
  prompt: () => Promise.resolve(null),
  notify: () => {},
});

export function DialogProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const [inputValue, setInputValue] = useState('');
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const confirm = useCallback(
    ({ title = 'Confirmar', message = '', confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger = false } = {}) =>
      new Promise((resolve) => {
        setDialog({ type: 'confirm', title, message, confirmLabel, cancelLabel, danger, resolve });
      }),
    [],
  );

  const prompt = useCallback(
    ({ title = 'Escribe un valor', label = '', defaultValue = '', confirmLabel = 'Guardar', cancelLabel = 'Cancelar', inputMode = 'text' } = {}) =>
      new Promise((resolve) => {
        setInputValue(String(defaultValue ?? ''));
        setDialog({ type: 'prompt', title, label, confirmLabel, cancelLabel, inputMode, resolve });
      }),
    [],
  );

  const notify = useCallback((message) => {
    setToast(String(message ?? ''));
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const close = (result) => {
    dialog?.resolve(result);
    setDialog(null);
  };

  return (
    <DialogContext.Provider value={{ confirm, prompt, notify }}>
      {children}

      {dialog ? (
        <Modal
          title={dialog.title}
          onClose={() => close(dialog.type === 'prompt' ? null : false)}
          footer={
            dialog.type === 'confirm' ? (
              <>
                <button type="button" className="btn btn--soft btn--block" onClick={() => close(false)}>
                  {dialog.cancelLabel}
                </button>
                <button
                  type="button"
                  className="btn btn--primary btn--block"
                  style={dialog.danger ? { background: 'var(--error)', color: 'var(--on-error)' } : undefined}
                  onClick={() => close(true)}
                  autoFocus
                >
                  {dialog.confirmLabel}
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn btn--soft btn--block" onClick={() => close(null)}>
                  {dialog.cancelLabel}
                </button>
                <button
                  type="button"
                  className="btn btn--primary btn--block"
                  onClick={() => close(inputValue)}
                  autoFocus
                >
                  {dialog.confirmLabel}
                </button>
              </>
            )
          }
        >
          {dialog.message ? <p className="t-body t-muted">{dialog.message}</p> : null}
          {dialog.type === 'prompt' ? (
            <div className="field">
              {dialog.label ? <label className="field__label">{dialog.label}</label> : null}
              <input
                className="input"
                value={inputValue}
                inputMode={dialog.inputMode}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') close(inputValue);
                }}
              />
            </div>
          ) : null}
        </Modal>
      ) : null}

      {toast ? <div className="toast">{toast}</div> : null}
    </DialogContext.Provider>
  );
}

export function useDialog() {
  return useContext(DialogContext);
}
