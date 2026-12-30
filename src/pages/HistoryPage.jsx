import { useMemo, useRef, useState } from 'react';
import Icon from '../components/Icon';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { fmtNum, fmtRelative, fmtCopy } from '../utils/format';
import { downloadJson, readJsonFile } from '../services/storageService';

const TYPE_LABEL = {
  conversion: 'Conversión',
  list: 'Lista',
  calculation: 'Cálculo',
  split: 'Cuenta dividida',
};

const TYPE_ICON = {
  conversion: 'exchange',
  list: 'list',
  calculation: 'calc',
  split: 'plus_minus',
};

export default function HistoryPage({ showToast, onReuseAmount, onNavigate }) {
  const dialog = useDialog();
  const {
    history,
    rates,
    customRate,
    removeHistory,
    clearHistory,
    exportData,
    importData,
    addList,
    pushHistory,
    views,
  } = useApp();
  const [q, setQ] = useState('');
  const fileRef = useRef(null);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return history;
    return history.filter((h) => {
      const hay = [h.title, h.type, h.expr, h.itemsCount?.toString(), h.totalBs?.toString()]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(term);
    });
  }, [history, q]);

  const compareToday = (h) => {
    if (!h.snapshot) return null;
    const snapBs = h.value ?? h.totalBs;
    if (snapBs == null) return null;
    // Reconvierte el monto del día del registro a USDT de hoy.
    const usdtThen = snapBs / (h.snapshot.usdt || 1);
    const bsToday = usdtThen * (rates.usdt || 1);
    const delta = bsToday - snapBs;
    const pct = snapBs ? (delta / snapBs) * 100 : 0;
    return {
      bsToday,
      delta,
      pct,
      rateThen: h.snapshot.usdt,
      rateNow: rates.usdt,
    };
  };

  const onImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const payload = await readJsonFile(file);
      const res = importData(payload);
      showToast?.(res.ok ? 'Resaldo importado correctamente' : res.error ?? 'Error al importar');
    } catch {
      showToast?.('El archivo no es un respaldo válido');
    }
    e.target.value = '';
  };

  const reuseInList = (h) => {
    if (h.type !== 'list') return;
    addList(`${h.title} (recuperada)`);
    showToast?.('Lista recreada desde el historial');
    if (views?.listas) onNavigate?.('listas');
  };

  return (
    <>
      <div className="rates-head">
        <div className="rates-head__titles">
          <h1 className="t-headline">Historial local</h1>
          <span className="t-label-sm t-muted">
            Conversiones, listas y cálculos guardados en este dispositivo
          </span>
        </div>
        <div className="list-page-head__actions">
          <button type="button" className="btn btn--soft" onClick={() => downloadJson(`flipusd-respaldo-${Date.now()}.json`, exportData())}>
            <Icon name="download" size={16} />
            <span>Exportar JSON</span>
          </button>
          <button type="button" className="btn btn--soft" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={16} />
            <span>Importar JSON</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            onChange={onImportFile}
          />
        </div>
      </div>

      <div className="history-toolbar">
        <div className="search-wrap">
          <Icon name="search" size={18} />
          <input
            className="input"
            type="search"
            placeholder="Buscar por nombre, tipo o monto…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Buscar en el historial"
          />
        </div>
        {history.length > 0 ? (
          <button
            type="button"
            className="btn btn--ghost"
            onClick={async () => {
              if (await dialog.confirm({ title: 'Vaciar historial', message: '¿Eliminar todos los registros del historial local?', confirmLabel: 'Vaciar', danger: true })) {
                clearHistory();
                showToast?.('Historial vaciado');
              }
            }}
          >
            <Icon name="trash" size={16} />
            <span>Vaciar</span>
          </button>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state__icon">
            <Icon name="history" size={26} />
          </div>
          <p className="t-title">{q ? 'Sin resultados' : 'Aún no hay registros'}</p>
          <p className="t-body t-muted">
            {q
              ? 'Prueba con otro término de búsqueda.'
              : 'Las conversiones, cálculos y listas que guardes aparecerán aquí.'}
          </p>
          {!q ? (
            <button type="button" className="btn btn--primary" onClick={() => onNavigate?.('inicio')}>
              Ir al conversor
            </button>
          ) : null}
        </div>
      ) : (
        <div className="history-list">
          {filtered.map((h) => {
            const cmp = compareToday(h);
            return (
              <article key={h.id} className="history-item">
                <span className="history-item__icon">
                  <Icon name={TYPE_ICON[h.type] ?? 'history'} size={20} />
                </span>
                <div className="history-item__body">
                  <div className="history-item__title">{h.title ?? TYPE_LABEL[h.type] ?? 'Registro'}</div>
                  <div className="history-item__meta">
                    {TYPE_LABEL[h.type] ?? h.type} · {fmtRelative(h.createdAt)}
                    {h.snapshot ? (
                      <>
                        {' '}
                        · tasas del día: USDT {fmtNum(h.snapshot.usdt)} Bs
                      </>
                    ) : null}
                  </div>
                  {cmp ? (
                    <div className="history-item__compare num">
                      Aquel día vs. hoy: {fmtNum(cmp.rateThen)} → {fmtNum(cmp.rateNow)} Bs/USDT
                      {' · '}
                      {fmtNum(cmp.delta >= 0 ? cmp.delta : cmp.delta)} Bs ({fmtNum(cmp.pct)}%)
                    </div>
                  ) : null}
                </div>
                <div className="history-item__actions">
                  {h.value != null ? (
                    <button
                      type="button"
                      className="btn btn--icon-sm btn--soft"
                      aria-label="Reutilizar monto en la calculadora"
                      title="Reutilizar en calculadora"
                      onClick={() => {
                        onReuseAmount?.(h.value);
                        onNavigate?.('inicio');
                        showToast?.(`Monto ${fmtNum(h.value)} listo en el conversor`);
                      }}
                    >
                      <Icon name="calc" size={15} />
                    </button>
                  ) : null}
                  {h.type === 'list' ? (
                    <button
                      type="button"
                      className="btn btn--icon-sm btn--soft"
                      aria-label="Reutilizar en listas"
                      title="Reutilizar en lista"
                      onClick={() => reuseInList(h)}
                    >
                      <Icon name="list" size={15} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn--icon-sm btn--ghost"
                    aria-label="Eliminar registro"
                    onClick={() => removeHistory(h.id)}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
