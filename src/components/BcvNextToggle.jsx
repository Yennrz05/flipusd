import { useEffect, useState } from 'react';
import Icon from './Icon';
import { useApp } from '../context/AppContext';
import { useDialog } from '../context/DialogContext';
import { fmtNum, fmtShortDate } from '../utils/format';

/**
 * Control del cambio diario de la tasa BCV.
 * El BCV publica la tasa del siguiente día hábil entre las 4:00 y 5:00 p. m.
 * (hora Venezuela). El botón permite ver esa tasa o volver a la tasa actual.
 * Aparece por horario incluso sin conexión; si no hay red usa la última tasa
 * siguiente guardada en el dispositivo.
 */
export default function BcvNextToggle() {
  const {
    rates,
    nextBcv,
    previewingNext,
    previewRates,
    bcvNextVisible,
    setShowNextBcv,
    checkNextBcv,
    isCheckingNext,
  } = useApp();
  const { notify } = useDialog();
  const [notice, setNotice] = useState(null);

  const hasNext = Boolean(nextBcv && (nextBcv.bcv != null || nextBcv.eur != null));
  const nextDate = nextBcv?.bcvDate || nextBcv?.date || null;

  useEffect(() => {
    if (hasNext) setNotice(null);
  }, [hasNext]);

  if (!bcvNextVisible) return null;

  const activate = async () => {
    if (previewingNext) {
      setShowNextBcv(false);
      setNotice(null);
      return;
    }
    if (hasNext) {
      setShowNextBcv(true);
      setNotice(null);
      return;
    }
    const res = await checkNextBcv();
    if (res?.available) {
      setShowNextBcv(true);
      setNotice(null);
      return;
    }
    const msg =
      res?.reason === 'offline'
        ? 'Sin conexión: no se pudo consultar la tasa del siguiente día. Se muestra la tasa BCV actual.'
        : 'El BCV todavía no ha publicado la tasa del siguiente día. Intenta de nuevo en unos minutos.';
    setNotice(msg);
    notify(msg);
  };

  const label = previewingNext
    ? 'Ver tasa actual'
    : hasNext
      ? `Ver tasa del ${fmtShortDate(nextDate)}`
      : isCheckingNext
        ? 'Consultando…'
        : 'Consultar tasa siguiente';

  return (
    <div
      className={`bcv-next${previewingNext ? ' is-preview' : ''}${notice ? ' has-notice' : ''}`}
      role="status"
      aria-live="polite"
    >
      <div className="bcv-next__main">
        <div className="bcv-next__info">
          <span className="bcv-next__pill">
            <span className="dot dot--xs dot--bcv" />
            <span>{previewingNext ? 'Próxima tasa BCV' : 'Tasa BCV vigente'}</span>
          </span>
          <span className="bcv-next__value num">
            {fmtNum(previewingNext ? previewRates.bcv : rates.bcv)} Bs
          </span>
          {previewingNext && nextDate ? (
            <span className="bcv-next__date num">para el {fmtShortDate(nextDate)}</span>
          ) : null}
          {previewingNext && nextBcv?.eur != null ? (
            <span className="bcv-next__date num">Euro: {fmtNum(nextBcv.eur)} Bs</span>
          ) : null}
        </div>
        <button
          type="button"
          className={`btn ${previewingNext ? 'btn--primary' : 'btn--soft'} bcv-next__btn`}
          onClick={activate}
          disabled={isCheckingNext}
          aria-pressed={previewingNext}
          title="El BCV publica la tasa del siguiente día hábil entre las 4:00 y 5:00 p. m. (hora Venezuela)"
        >
          <Icon name={previewingNext ? 'undo' : 'calendar'} size={15} />
          <span>{label}</span>
        </button>
      </div>
      {notice && !hasNext ? <p className="bcv-next__notice">{notice}</p> : null}
    </div>
  );
}
