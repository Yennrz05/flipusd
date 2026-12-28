import { useApp } from '../../context/AppContext';
import { toBs, fromBs } from '../../utils/calc';
import { fmtNum } from '../../utils/format';

/** Resumen de la lista activa en el panel derecho de Inicio. */
export function ActiveListCard({ onOpenLists }) {
  const { activeList, rates, customRate } = useApp();
  const ratesAll = { ...rates, propia: customRate?.value };

  if (!activeList) {
    return (
      <section className="card card--elevated" aria-label="Lista activa">
        <div className="card__titles">
          <h2 className="t-title">Lista activa</h2>
          <span className="t-label-sm t-muted">Sin lista · crea una en Listas</span>
        </div>
        <button type="button" className="btn btn--primary btn--block" onClick={onOpenLists}>
          Ir a Listas
        </button>
      </section>
    );
  }

  const itemBs = (it) => toBs(it.price * it.qty, it.rate, ratesAll);
  const totalBs = activeList.items.reduce((acc, it) => acc + itemBs(it), 0);
  const top3 = activeList.items.slice(0, 3);

  return (
    <section className="card card--elevated" aria-label="Lista activa">
      <div className="card__head">
        <div className="card__titles">
          <h2 className="t-title">Lista activa</h2>
          <span className="t-label-sm t-muted">
            {activeList.title} · {activeList.items.length} ítems
          </span>
        </div>
        <button type="button" className="btn btn--ghost" onClick={onOpenLists}>
          Ver todas
        </button>
      </div>

      <div className="list-mini">
        {top3.map((it) => (
          <div key={it.id} className="list-mini__row">
            <span className="list-mini__name">{it.name}</span>
            <span className="list-mini__value num">{fmtNum(fromBs(itemBs(it), 'BCV', ratesAll))} USD</span>
          </div>
        ))}

        <div className="list-mini__total">
          <span className="t-label-sm t-muted">Total estimado (BCV)</span>
          <span className="list-mini__total-value num">{fmtNum(totalBs)} Bs</span>
        </div>
      </div>
    </section>
  );
}
