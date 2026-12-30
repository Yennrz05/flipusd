import { useCallback, useMemo, useState } from 'react';
import Icon from '../components/Icon';
import NumInput from '../components/NumInput';
import ItemModal from '../components/lists/ItemModal';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import {
  applyTaxes,
  CURRENCY_INFO,
  fromBs,
  listItemIvaBs,
  listItemTotalBs,
  toBs,
} from '../utils/calc';
import { fmtNum } from '../utils/format';

const RATE_BADGE = {
  BCV: 'chip--tint-bcv',
  EUR: 'chip--tint-euro',
  USDT: 'chip--tint-usdt',
  BS: 'chip--tint-propia',
  PROPIA: 'chip--tint-propia',
};

const QUICK_RATES = ['BCV', 'EUR', 'USDT', 'BS', 'PROPIA'];

export default function ListsPage({ showToast }) {
  const dialog = useDialog();
  const {
    rates,
    customRate,
    lists,
    activeList,
    activeListId,
    setActiveListId,
    addList,
    updateList,
    duplicateList,
    deleteList,
    addItem,
    updateItem,
    removeItem,
    pushHistory,
    views,
  } = useApp();

  const [itemModal, setItemModal] = useState(null); // {mode:'add'|'edit', item?}

  // Alta rápida: se suma al total en el momento.
  const [qName, setQName] = useState('');
  const [qPrice, setQPrice] = useState(0);
  const [qRate, setQRate] = useState('BCV');
  const [qQty, setQQty] = useState(1);
  const [qIva, setQIva] = useState(false);

  const ratesAll = useMemo(() => ({ ...rates, propia: customRate?.value }), [rates, customRate]);

  const itemBs = useCallback((it) => listItemTotalBs(it, ratesAll), [ratesAll]);
  const itemIvaBs = useCallback((it) => listItemIvaBs(it, ratesAll), [ratesAll]);
  const listTotalBs = (list) => list.items.reduce((acc, it) => acc + itemBs(it), 0);

  const totals = useMemo(() => {
    if (!activeList)
      return { totalBs: 0, cartBs: 0, totalUsdt: 0, cartUsdt: 0, ivaBs: 0, cartIvaBs: 0 };
    let totalBs = 0;
    let cartBs = 0;
    let ivaBs = 0;
    let cartIvaBs = 0;
    for (const it of activeList.items) {
      const bs = itemBs(it);
      const iva = itemIvaBs(it);
      totalBs += bs;
      ivaBs += iva;
      if (it.checked) {
        cartBs += bs;
        cartIvaBs += iva;
      }
    }
    return {
      totalBs,
      cartBs,
      ivaBs,
      cartIvaBs,
      totalUsdt: fromBs(totalBs, 'USDT', ratesAll),
      cartUsdt: fromBs(cartBs, 'USDT', ratesAll),
    };
  }, [activeList, itemBs, itemIvaBs, ratesAll]);

  const budget = activeList?.budget || 0;
  const spentUsd = fromBs(totals.totalBs, 'BCV', ratesAll);
  const pct = budget > 0 ? Math.min(100, (spentUsd / budget) * 100) : 0;
  const remaining = budget - spentUsd;

  const quickAdd = () => {
    if (!qPrice) return;
    const name = qName.trim() || `Concepto ${activeList.items.length + 1}`;
    addItem(activeList.id, {
      name,
      price: qPrice,
      rate: qRate,
      qty: qQty,
      iva: qIva,
      note: '',
      checked: false,
    });
    setQName('');
    setQPrice(0);
    setQQty(1);
    setQIva(false);
    // Conserva la tasa: suele entrarse varios precios seguidos en la misma moneda.
    showToast?.(`Sumado: ${name}`);
  };

  const renameList = async (list) => {
    const v = await dialog.prompt({
      title: 'Renombrar lista',
      label: 'Nombre de la lista',
      defaultValue: list.title,
      confirmLabel: 'Guardar',
    });
    if (v != null && v.trim()) updateList(list.id, { title: v.trim() });
  };

  const editBudget = async () => {
    const v = await dialog.prompt({
      title: 'Tope de gasto',
      label: 'Tope en $',
      defaultValue: String(budget || 80),
      inputMode: 'decimal',
      confirmLabel: 'Guardar',
    });
    if (v != null) updateList(activeList.id, { budget: Number(String(v).replace(',', '.')) || 0 });
  };

  const removeList = async (list) => {
    const ok = await dialog.confirm({
      title: 'Eliminar lista',
      message: `¿Eliminar la lista "${list.title}"? Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar',
      danger: true,
    });
    if (ok) {
      deleteList(list.id);
      showToast?.('Lista eliminada');
    }
  };

  const onSaveSnapshot = () => {
    pushHistory({
      type: 'list',
      title: activeList.title,
      totalBs: totals.totalBs,
      totalUsdt: totals.totalUsdt,
      itemsCount: activeList.items.length,
    });
    showToast?.('Resumen guardado en el Historial');
  };

  if (!activeList) {
    return (
      <div className="empty-state">
        <div className="empty-state__icon">
          <Icon name="list" size={26} />
        </div>
        <p className="t-title">No hay listas todavía</p>
        <button type="button" className="btn btn--primary" onClick={() => addList('Lista de precios')}>
          Crear mi primera lista
        </button>
      </div>
    );
  }

  return (
    <>
      {/* Gestión de todas las listas: ver, abrir, renombrar, duplicar y eliminar */}
      <section className="card card--elevated lists-panel" aria-label="Mis listas">
        <div className="card__head">
          <div className="card__titles">
            <h2 className="t-title">Mis listas</h2>
            <span className="t-label-sm t-muted">
              {lists.length} {lists.length === 1 ? 'lista guardada' : 'listas guardadas'} · toca una para abrirla
            </span>
          </div>
          <div className="list-page-head__actions">
            <button type="button" className="btn btn--primary" onClick={() => addList('Lista de precios')}>
              <Icon name="add" size={16} />
              <span>Nueva lista</span>
            </button>
          </div>
        </div>

        <div className="lists-grid">
          {lists.map((l) => {
            const isActive = l.id === activeListId;
            return (
              <article key={l.id} className={`list-tile${isActive ? ' is-active' : ''}`}>
                <button
                  type="button"
                  className="list-tile__main"
                  onClick={() => setActiveListId(l.id)}
                  aria-current={isActive ? 'true' : undefined}
                >
                  <span className="list-tile__title">{l.title}</span>
                  <span className="list-tile__meta num">
                    {l.items.length} {l.items.length === 1 ? 'precio' : 'precios'} · {fmtNum(listTotalBs(l))} Bs
                  </span>
                  {isActive ? <span className="chip chip--pressed list-tile__badge">Abierta</span> : null}
                </button>
                <div className="list-tile__actions">
                  <button
                    type="button"
                    className="btn btn--icon-sm btn--soft"
                    aria-label={`Renombrar ${l.title}`}
                    title="Renombrar"
                    onClick={() => renameList(l)}
                  >
                    <Icon name="edit" size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn--icon-sm btn--soft"
                    aria-label={`Duplicar ${l.title}`}
                    title="Duplicar"
                    onClick={() => {
                      duplicateList(l.id);
                      showToast?.('Lista duplicada');
                    }}
                  >
                    <Icon name="copy" size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn--icon-sm btn--ghost"
                    aria-label={`Eliminar ${l.title}`}
                    title="Eliminar"
                    onClick={() => removeList(l)}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Título editable de la lista abierta */}
      <div className="list-page-head">
        <h1
          className="t-headline"
          contentEditable
          suppressContentEditableWarning
          title="Toca para renombrar la lista"
          onBlur={(e) => updateList(activeList.id, { title: e.currentTarget.textContent.trim() || activeList.title })}
          style={{ outline: 'none', minWidth: 60 }}
        >
          {activeList.title}
        </h1>
      </div>

      <div className="page-grid">
        <div className="col-7">
          {/* Alta rápida: sumar precios en el momento */}
          <section className="card card--elevated quick-add" aria-label="Sumar precio rápido">
            <div className="quick-add__row">
              <input
                className="input"
                value={qName}
                onChange={(e) => setQName(e.target.value)}
                placeholder="Concepto (opcional)"
                aria-label="Concepto"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') quickAdd();
                }}
                style={{ flex: '1 1 140px' }}
              />
              <div style={{ flex: '1 1 150px', minWidth: 130 }}>
                <NumInput
                  value={qPrice}
                  onChange={setQPrice}
                  unit={CURRENCY_INFO[qRate]?.symbol}
                  placeholder="0,00"
                  aria-label="Precio"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') quickAdd();
                  }}
                />
              </div>
              <div className="stepper" style={{ flexShrink: 0 }}>
                <button
                  type="button"
                  className="stepper__btn"
                  aria-label="Menos cantidad"
                  onClick={() => setQQty((q) => Math.max(1, q - 1))}
                >
                  −
                </button>
                <span className="stepper__value num">{qQty}</span>
                <button type="button" className="stepper__btn" aria-label="Más cantidad" onClick={() => setQQty((q) => q + 1)}>
                  +
                </button>
              </div>
              <button
                type="button"
                className="btn btn--primary"
                onClick={quickAdd}
                disabled={!qPrice}
                style={{ flexShrink: 0 }}
              >
                <Icon name="add" size={16} />
                <span>Sumar</span>
              </button>
            </div>
            <div className="quick-chips" aria-label="Moneda del precio">
              <span className="t-label-sm t-muted" style={{ alignSelf: 'center' }}>
                Escribiendo en:
              </span>
              {QUICK_RATES.filter((r) => r !== 'PROPIA' || customRate?.value).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`chip${qRate === r ? ' chip--pressed' : ''}`}
                  aria-pressed={qRate === r}
                  onClick={() => setQRate(r)}
                >
                  {r === 'PROPIA' ? (
                    <span className="pill-tab__icon-label">
                      <Icon name="star" size={12} />
                      <span>{customRate?.name || 'Personalizada'}</span>
                    </span>
                  ) : r === 'BCV' ? (
                    '$'
                  ) : r === 'BS' ? (
                    'Bs'
                  ) : (
                    r
                  )}
                </button>
              ))}
              <button
                type="button"
                className={`chip quick-iva-chip${qIva ? ' chip--pressed' : ''}`}
                aria-pressed={qIva}
                onClick={() => setQIva((value) => !value)}
                title={qIva ? 'Quitar IVA (16%)' : 'Agregar IVA (16%)'}
              >
                <Icon name={qIva ? 'check' : 'add'} size={12} />
                <span>IVA 16%</span>
              </button>
              <span className="t-label-sm t-muted" style={{ alignSelf: 'center' }}>
                Se suma al total al instante
              </span>
            </div>
          </section>

          {/* Tope opcional */}
          <section className="card card--elevated" aria-label="Tope de gasto">
            <div className="budget-row">
              <div className="budget-row__top">
                <h2 className="t-title">Tope de gasto</h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--gutter-sm)' }}>
                  <span className="t-label num">
                    {fmtNum(spentUsd)} / {budget ? fmtNum(budget) : '—'} $
                  </span>
                  <button
                    type="button"
                    className="btn btn--icon-sm btn--soft"
                    aria-label="Editar tope"
                    onClick={editBudget}
                  >
                    <Icon name="edit" size={14} />
                  </button>
                </div>
              </div>
              <div className="progress">
                <div className="progress__fill" style={{ width: `${pct}%` }} />
              </div>
              <div className="budget-row__bottom">
                <span className="budget-row__pct num">{Math.round(pct)}% del tope utilizado</span>
                <span className="num">
                  {budget ? `Disponible: ${fmtNum(Math.max(0, remaining))} $` : 'Sin tope definido'}
                </span>
              </div>
            </div>
          </section>

          {/* Ítems sumados */}
          <div className="items-list">
            {activeList.items.map((it) => {
              const bs = itemBs(it);
              const ivaBs = itemIvaBs(it);
              const usdt = fromBs(bs, 'USDT', ratesAll);
              const unitUsdt = fromBs(
                toBs(applyTaxes(it.price, { iva: it.iva }), it.rate, ratesAll),
                'USDT',
                ratesAll,
              );
              return (
                <article key={it.id} className={`item-card${it.checked ? ' is-checked' : ''}`}>
                  <button
                    type="button"
                    className={`check-circle${it.checked ? ' is-checked' : ''}`}
                    aria-pressed={it.checked}
                    aria-label={it.checked ? 'Deseleccionar' : 'Seleccionar'}
                    onClick={() => updateItem(activeList.id, it.id, { checked: !it.checked })}
                  >
                    <Icon name="check" size={15} />
                  </button>

                  <div className="item-card__body">
                    <div className="item-card__name">{it.name}</div>
                    <div className="item-card__meta">
                      <span className={`chip ${RATE_BADGE[it.rate] ?? 'chip--tint-bcv'}`} style={{ padding: '2px 10px' }}>
                        {it.rate === 'PROPIA' ? (
                          <span className="pill-tab__icon-label">
                            <Icon name="star" size={11} />
                            <span>{customRate?.name || 'Personalizada'}</span>
                          </span>
                        ) : it.rate === 'BS' ? (
                          'BS'
                        ) : (
                          it.rate
                        )}
                      </span>
                      <span>
                        {fmtNum(it.price)} {CURRENCY_INFO[it.rate]?.symbol ?? ''} c/u
                      </span>
                      <span>· ≈ {fmtNum(unitUsdt)} USDT</span>
                      {it.iva ? <span className="item-iva-flag">+ IVA 16%</span> : null}
                      {it.note ? <span className="item-card__note">· {it.note}</span> : null}
                    </div>
                  </div>

                  <div className="item-card__right">
                    <div className="item-card__controls">
                      <div className="stepper">
                        <button
                          type="button"
                          className="stepper__btn"
                          aria-label="Reducir cantidad"
                          onClick={() => updateItem(activeList.id, it.id, { qty: Math.max(1, it.qty - 1) })}
                        >
                          −
                        </button>
                        <span className="stepper__value num">{it.qty}</span>
                        <button
                          type="button"
                          className="stepper__btn"
                          aria-label="Aumentar cantidad"
                          onClick={() => updateItem(activeList.id, it.id, { qty: it.qty + 1 })}
                        >
                          +
                        </button>
                      </div>
                      <button
                        type="button"
                        className="btn btn--icon-sm btn--soft"
                        aria-label={`Editar ${it.name}`}
                        onClick={() => setItemModal({ mode: 'edit', item: it })}
                      >
                        <Icon name="edit" size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn btn--icon-sm btn--ghost"
                        aria-label={`Eliminar ${it.name}`}
                        onClick={() => removeItem(activeList.id, it.id)}
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                      <div className="item-card__price num">{fmtNum(bs)} Bs</div>
                      {it.iva ? (
                        <div className="item-card__iva num">IVA: {fmtNum(ivaBs)} Bs</div>
                      ) : null}
                      <div className="item-card__approx num">≈ {fmtNum(usdt)} USDT</div>
                    </div>
                  </div>
                </article>
              );
            })}

            {activeList.items.length === 0 ? (
              <div className="empty-state">
                <p className="t-body t-muted">
                  Lista vacía. Usa "Sumar" arriba para acumular precios en el momento.
                </p>
              </div>
            ) : null}
          </div>
        </div>

        {/* Resumen */}
        <div className="col-5">
          <section className="card card--elevated" aria-label="Resumen">
            <h2 className="t-title">Resumen</h2>

            <div className="summary-block summary-block--list">
              <div className="summary-block__label">
                <span>Total acumulado</span>
                <span className="num">{activeList.items.length} precios</span>
              </div>
              <div className="summary-block__value num">{fmtNum(totals.totalBs)} Bs</div>
              {totals.ivaBs > 0 ? (
                <div className="summary-block__iva num">IVA incluido (16%): {fmtNum(totals.ivaBs)} Bs</div>
              ) : null}
              <div className="summary-block__chips">
                <span className="summary-block__chip summary-block__chip--bcv num">
                  {fmtNum(fromBs(totals.totalBs, 'BCV', ratesAll))} BCV
                </span>
                <span className="summary-block__chip summary-block__chip--usdt num">
                  {fmtNum(totals.totalUsdt)} USDT
                </span>
              </div>
            </div>

            <div className="summary-block summary-block--cart">
              <div className="summary-block__label">
                <span>Seleccionados</span>
                <span className="num">{activeList.items.filter((i) => i.checked).length} marcados</span>
              </div>
              <div className="summary-block__value num">{fmtNum(totals.cartBs)} Bs</div>
              {totals.cartIvaBs > 0 ? (
                <div className="summary-block__iva num">IVA incluido (16%): {fmtNum(totals.cartIvaBs)} Bs</div>
              ) : null}
              <div className="summary-block__chips">
                <span className="summary-block__chip summary-block__chip--bcv num">
                  {fmtNum(fromBs(totals.cartBs, 'BCV', ratesAll))} BCV
                </span>
                <span className="summary-block__chip summary-block__chip--usdt num">
                  {fmtNum(totals.cartUsdt)} USDT
                </span>
              </div>
            </div>

            <button
              type="button"
              className="btn btn--primary btn--block"
              onClick={() => setItemModal({ mode: 'add' })}
            >
              <Icon name="add" size={18} />
              <span>Agregar con detalle</span>
            </button>
            {views?.historial ? (
              <button type="button" className="btn btn--soft btn--block" onClick={onSaveSnapshot}>
                <Icon name="history" size={16} />
                <span>Guardar resumen en historial</span>
              </button>
            ) : null}
          </section>
        </div>
      </div>

      {/* Barra flotante móvil */}
      <div className="cart-bar">
        <div className="cart-bar__text">
          <span>
            Seleccionados: <strong className="num">{fmtNum(fromBs(totals.cartBs, 'BCV', ratesAll))} $</strong>
          </span>
          <span className="num">
            Total: {fmtNum(totals.totalBs)} Bs · {fmtNum(totals.totalUsdt)} USDT
          </span>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setItemModal({ mode: 'add' })}>
          <Icon name="add" size={16} />
          <span>Agregar</span>
        </button>
      </div>

      {itemModal ? (
        <ItemModal
          listId={activeList.id}
          item={itemModal.item}
          onClose={() => setItemModal(null)}
          onSaved={() => showToast?.(itemModal.mode === 'edit' ? 'Precio actualizado' : 'Precio sumado')}
        />
      ) : null}
    </>
  );
}
