import React, { useEffect, useMemo, useState } from 'react';
import type { Language } from '../types/trading';
import { fetchKlines } from '../lib/api';
import { calcBlackScholes, calcOptionPayoffCurve } from '../lib/blackScholes';

const CORR_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'AAPL', 'NVDA', 'XAUUSD', 'EURUSD'];

function pearson(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 5) return 0;
  const ax = a.slice(-n);
  const bx = b.slice(-n);
  const ma = ax.reduce((s, v) => s + v, 0) / n;
  const mb = bx.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const x = ax[i] - ma;
    const y = bx[i] - mb;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  const den = Math.sqrt(da * db);
  return den > 0 ? num / den : 0;
}

export const AnalyticsView: React.FC<{ lang: Language }> = ({ lang }) => {
  const [matrix, setMatrix] = useState<number[][]>([]);
  const [loadingCorr, setLoadingCorr] = useState(true);

  // Options Greeks Calculator state
  const [optType, setOptType] = useState<'call' | 'put'>('call');
  const [strategy, setStrategy] = useState<'long_call' | 'long_put' | 'straddle' | 'covered_call' | 'bull_call_spread'>('long_call');
  const [spot, setSpot] = useState(95000);
  const [strike, setStrike] = useState(98000);
  const [days, setDays] = useState(30);
  const [rate, setRate] = useState(4.5);
  const [vol, setVol] = useState(55);

  // Position & Risk Calculator state
  const [accountSize, setAccountSize] = useState(25000);
  const [riskPct, setRiskPct] = useState(1);
  const [entryP, setEntryP] = useState(100);
  const [stopP, setStopP] = useState(96);
  const [targetP, setTargetP] = useState(110);

  useEffect(() => {
    (async () => {
      setLoadingCorr(true);
      try {
        const fetched = await Promise.allSettled(CORR_SYMBOLS.map((s) => fetchKlines(s, '1d', 90)));
        const rets: number[][] = fetched.map((res) => {
          if (res.status !== 'fulfilled') return [];
          const cs = res.value.bars.map((b) => b.close);
          const r: number[] = [];
          for (let i = 1; i < cs.length; i++) {
            r.push(cs[i - 1] > 0 ? (cs[i] - cs[i - 1]) / cs[i - 1] : 0);
          }
          return r;
        });
        setMatrix(CORR_SYMBOLS.map((_, i) => CORR_SYMBOLS.map((__, j) => pearson(rets[i], rets[j]))));
      } finally {
        setLoadingCorr(false);
      }
    })();
  }, []);

  const greeks = useMemo(() => calcBlackScholes(optType, spot, strike, days, rate, vol), [optType, spot, strike, days, rate, vol]);
  const payoff = useMemo(() => calcOptionPayoffCurve(strategy, spot, strike, days, rate, vol), [strategy, spot, strike, days, rate, vol]);

  const payoffPath = useMemo(() => {
    if (!payoff.length) return '';
    const minY = Math.min(...payoff.map((p) => p.pnl), -1);
    const maxY = Math.max(...payoff.map((p) => p.pnl), 1);
    const spanY = Math.max(maxY - minY, 1);
    return payoff
      .map((pt, i) => {
        const x = (i / (payoff.length - 1)) * 380 + 10;
        const y = 130 - ((pt.pnl - minY) / spanY) * 110;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [payoff]);

  const riskUsd = accountSize * (riskPct / 100);
  const stopDist = Math.abs(entryP - stopP);
  const qty = stopDist > 0 ? riskUsd / stopDist : 0;
  const rr = stopDist > 0 ? Math.abs(targetP - entryP) / stopDist : 0;

  return (
    <div className="p-4 lg:p-6 space-y-6 overflow-y-auto h-full">
      <div>
        <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {lang === 'ru' ? 'Количественная аналитика: Корреляции, Опционы и Риск' : 'Quant Analytics: Correlations, Options & Risk'}
        </h1>
        <p className="text-xs text-slate-500">
          {lang === 'ru'
            ? 'Матрица корреляции Пирсона по дневной доходности (90D), модель Блэка-Шоулза и калькулятор позиции.'
            : 'Live 90D Pearson return correlation matrix, Black-Scholes Greeks & payoff, and position sizing calculator.'}
        </p>
      </div>

      {/* Live Correlation Matrix */}
      <div className="rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1F2633] flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'Матрица корреляций (90 дней, реальные доходности)' : 'Asset Correlation Matrix (90D Returns)'}
          </span>
          {loadingCorr && <span className="text-slate-500">{lang === 'ru' ? 'Расчёт...' : 'Computing...'}</span>}
        </div>
        <div className="overflow-x-auto p-3">
          {matrix.length > 0 && (
            <table className="w-full text-[11px] font-mono tabular-nums text-center border-collapse">
              <thead>
                <tr>
                  <th className="p-2 text-left text-slate-500" />
                  {CORR_SYMBOLS.map((s) => (
                    <th key={s} className="p-2 text-slate-500 font-medium">{s.replace('USDT', '')}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {CORR_SYMBOLS.map((rowSym, i) => (
                  <tr key={rowSym}>
                    <td className="p-2 text-left font-semibold text-slate-700 dark:text-slate-300">{rowSym.replace('USDT', '')}</td>
                    {matrix[i].map((val, j) => {
                      const intensity = Math.abs(val);
                      const bg =
                        val >= 0
                          ? `rgba(14, 203, 129, ${(0.08 + intensity * 0.55).toFixed(2)})`
                          : `rgba(246, 70, 93, ${(0.08 + intensity * 0.55).toFixed(2)})`;
                      return (
                        <td key={j} style={{ backgroundColor: bg }} className="p-2 border border-slate-200/40 dark:border-[#0B0E14] text-slate-900 dark:text-slate-100">
                          {val.toFixed(2)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Options Analytics & Greeks + Position Calculator */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Options Black-Scholes */}
        <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ru' ? 'Опционы и Греки (Black-Scholes)' : 'Options Analytics & Greeks'}
            </h2>
            <div className="flex gap-1 text-xs">
              <button onClick={() => setOptType('call')} className={`px-2.5 py-1 rounded ${optType === 'call' ? 'bg-[#0ECB81] text-[#052e16] font-semibold' : 'bg-slate-100 dark:bg-[#0B0E14]'}`}>Call</button>
              <button onClick={() => setOptType('put')} className={`px-2.5 py-1 rounded ${optType === 'put' ? 'bg-[#F6465D] text-white font-semibold' : 'bg-slate-100 dark:bg-[#0B0E14]'}`}>Put</button>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-xs">
            <label className="space-y-1"><span className="text-slate-500">Spot</span><input type="number" value={spot} onChange={(e) => setSpot(Number(e.target.value))} className="w-full px-2 py-1 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" /></label>
            <label className="space-y-1"><span className="text-slate-500">Strike</span><input type="number" value={strike} onChange={(e) => setStrike(Number(e.target.value))} className="w-full px-2 py-1 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" /></label>
            <label className="space-y-1"><span className="text-slate-500">DTE</span><input type="number" value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-full px-2 py-1 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" /></label>
            <label className="space-y-1"><span className="text-slate-500">Rate %</span><input type="number" step={0.1} value={rate} onChange={(e) => setRate(Number(e.target.value))} className="w-full px-2 py-1 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" /></label>
            <label className="space-y-1"><span className="text-slate-500">IV %</span><input type="number" value={vol} onChange={(e) => setVol(Number(e.target.value))} className="w-full px-2 py-1 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" /></label>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-xs font-mono tabular-nums pt-1">
            {[
              { k: 'Price', v: greeks.price.toFixed(2) },
              { k: 'Delta', v: greeks.delta.toFixed(3) },
              { k: 'Gamma', v: greeks.gamma.toFixed(5) },
              { k: 'Theta', v: greeks.theta.toFixed(2) },
              { k: 'Vega', v: greeks.vega.toFixed(2) },
              { k: 'Rho', v: greeks.rho.toFixed(2) },
            ].map((g) => (
              <div key={g.k} className="p-2 rounded bg-slate-50 dark:bg-[#0B0E14] border border-slate-200/70 dark:border-[#1F2633]">
                <div className="text-[10px] text-slate-500">{g.k}</div>
                <div className="font-semibold mt-0.5">{g.v}</div>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as typeof strategy)}
              className="px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]"
            >
              <option value="long_call">Long Call Payoff</option>
              <option value="long_put">Long Put Payoff</option>
              <option value="straddle">Long Straddle</option>
              <option value="covered_call">Covered Call</option>
              <option value="bull_call_spread">Bull Call Spread</option>
            </select>
            <svg viewBox="0 0 400 145" className="w-full h-36 rounded bg-[#0B0E14] border border-[#1F2633]">
              <line x1="10" y1="80" x2="390" y2="80" stroke="rgba(148,163,184,0.2)" strokeDasharray="3 3" />
              <path d={payoffPath} fill="none" stroke="#2962FF" strokeWidth="2.2" />
            </svg>
          </div>
        </div>

        {/* Position & Risk Calculator */}
        <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'Калькулятор размера позиции и риска' : 'Position Size & Risk Calculator'}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1"><span className="text-slate-500">{lang === 'ru' ? 'Депозит $' : 'Account $'}</span><input type="number" value={accountSize} onChange={(e) => setAccountSize(Number(e.target.value))} className="w-full px-2.5 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" /></label>
            <label className="space-y-1"><span className="text-slate-500">{lang === 'ru' ? 'Риск на сделку %' : 'Risk %'}</span><input type="number" step={0.25} value={riskPct} onChange={(e) => setRiskPct(Number(e.target.value))} className="w-full px-2.5 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" /></label>
            <label className="space-y-1"><span className="text-slate-500">{lang === 'ru' ? 'Вход' : 'Entry'}</span><input type="number" value={entryP} onChange={(e) => setEntryP(Number(e.target.value))} className="w-full px-2.5 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" /></label>
            <label className="space-y-1"><span className="text-slate-500">Stop Loss</span><input type="number" value={stopP} onChange={(e) => setStopP(Number(e.target.value))} className="w-full px-2.5 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" /></label>
            <label className="space-y-1"><span className="text-slate-500">Take Profit</span><input type="number" value={targetP} onChange={(e) => setTargetP(Number(e.target.value))} className="w-full px-2.5 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" /></label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-[#1F2633]/60 font-mono tabular-nums text-xs">
            <div><div className="text-[10px] text-slate-500 font-sans">{lang === 'ru' ? 'Риск ($)' : 'Risk ($)'}</div><div className="text-base font-semibold text-[#F6465D]">${riskUsd.toFixed(2)}</div></div>
            <div><div className="text-[10px] text-slate-500 font-sans">{lang === 'ru' ? 'Объём (ед.)' : 'Position Qty'}</div><div className="text-base font-semibold">{qty.toFixed(4)}</div></div>
            <div><div className="text-[10px] text-slate-500 font-sans">{lang === 'ru' ? 'Номинал ($)' : 'Notional ($)'}</div><div className="text-base font-semibold">${(qty * entryP).toFixed(0)}</div></div>
            <div><div className="text-[10px] text-slate-500 font-sans">Risk / Reward</div><div className="text-base font-semibold text-[#0ECB81]">1 : {rr.toFixed(2)}</div></div>
          </div>
        </div>
      </div>
    </div>
  );
};
