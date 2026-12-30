import { useEffect, useState } from 'react';
import Converter from '../components/home/Converter';
import { CalculatorModal, SplitBillModal } from '../components/home/ToolModals';
import { TrendCard } from '../components/home/TrendCard';
import { ActiveListCard } from '../components/home/ActiveListCard';
import { useApp } from '../context/AppContext';
import { getRateHistory } from '../services/ratesService';

export default function HomePage({ onNavigate, externalAmount }) {
  const { rates, views } = useApp();
  const [week, setWeek] = useState(null);
  const [calc, setCalc] = useState(null);
  const [split, setSplit] = useState(null); // 'split' | 'mix' | null
  const [taxState, setTaxState] = useState({ iva: false, igtf: false });

  useEffect(() => {
    let alive = true;
    getRateHistory('1S')
      .then((pts) => {
        if (alive) setWeek(pts);
      })
      .catch(() => {
        if (alive) setWeek([]);
      });
    return () => {
      alive = false;
    };
  }, [rates.usdt]);

  return (
    <>
      <div className="page-grid">
        <div className="col-7">
          <Converter
            onOpenCalc={setCalc}
            onOpenSplit={(mode) => setSplit(mode || 'split')}
            onTaxChange={setTaxState}
            taxState={taxState}
            externalAmount={externalAmount}
            prevRates={week && week.length > 1 ? week[week.length - 2] : null}
          />
        </div>
        <div className="col-5">
          <TrendCard
            points={week ?? []}
            loading={week === null}
            onOpenRates={() => onNavigate('tasas')}
          />
          {views?.listas ? <ActiveListCard onOpenLists={() => onNavigate('listas')} /> : null}
        </div>
      </div>

      {calc ? <CalculatorModal onClose={() => setCalc(null)} onSend={calc.onSend} /> : null}
      {split ? <SplitBillModal initialMode={split} onClose={() => setSplit(null)} /> : null}
    </>
  );
}
