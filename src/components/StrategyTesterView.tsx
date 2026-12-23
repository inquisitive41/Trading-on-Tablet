import React, { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import type { BacktestConfig, BacktestResult, Language, OHLCVBar } from '../types/trading';
import { BUILTIN_STRATEGIES, runBacktest, runGridOptimization, runMonteCarlo } from '../lib/backtester';
import { fetchKlines } from '../lib/api';
import { formatPrice, SYMBOLS } from '../lib/symbols';

interface StrategyTesterViewProps {
  lang: Language;
  symbol: string;
  onResultReady?: (res: BacktestResult) => void;
}

export const StrategyTesterView: React.FC<StrategyTesterViewProps> = ({ lang, symbol, onResultReady }) => {
  const [config, setConfig] = useState<BacktestConfig>({
    symbol: symbol || 'BTCUSDT',
    interval: '1h',
    strategyId: 'ema_cross',
    initialCapital: 10000,
    positionSizePct: 50,
    commissionPct: 0.06,
    spreadBps: 2,
    slippageBps: 3,
    stopLossPct: 2.5,
    takeProfitPct: 5,
    trailingStopPct: 0,
    paramA: 9,
    paramB: 21,
    paramC: 0,
  });

  const [bars, setBars] = useState<OHLCVBar[]>([]);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [grid, setGrid] = useState<ReturnType<typeof runGridOptimization>>([]);
  const [mc, setMc] = useState<ReturnType<typeof runMonteCarlo> | null>(null);
  const [wf, setWf] = useState<{ inSamplePct: number; outSamplePct: number; inSharpe: number; outSharpe: number } | null>(null);
  const [tab, setTab] = useState<'overview' | 'trades' | 'optimizer' | 'montecarlo'>('overview');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const equityCanvasRef = useRef<HTMLCanvasElement>(null);
  const mcCanvasRef = useRef<HTMLCanvasElement>(null);

  const stratDef = BUILTIN_STRATEGIES.find((s) => s.id === config.strategyId) || BUILTIN_STRATEGIES[0];

  const execute = async () => {
    setRunning(true);
    setError('');
    try {
      const k = await fetchKlines(config.symbol, config.interval, 500);
      setBars(k.bars);
      const res = runBacktest(k.bars, config);
      setResult(res);
      onResultReady?.(res);

      // Walk-Forward 70/30 In-Sample / Out-of-Sample split
      const splitIdx = Math.floor(k.bars.length * 0.7);
      const isRes = runBacktest(k.bars.slice(0, splitIdx), config);
      const oosRes = runBacktest(k.bars.slice(splitIdx), config);
      setWf({
        inSamplePct: isRes.metrics.netProfitPct,
        outSamplePct: oosRes.metrics.netProfitPct,
        inSharpe: isRes.metrics.sharpeRatio,
        outSharpe: oosRes.metrics.sharpeRatio,
      });

      setGrid(runGridOptimization(k.bars, config));
      setMc(runMonteCarlo(res.trades, config.initialCapital, 180));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backtest failed');
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    execute();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Draw Equity Curve Canvas
  useEffect(() => {
    const canvas = equityCanvasRef.current;
    if (!canvas || !result || result.equityCurve.length < 2) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = w * 2;
    canvas.height = h * 2;
    ctx.setTransform(2, 0, 0, 2, 0, 0);

    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(0, 0, w, h);

    const eqs = result.equityCurve.map((p) => p.equity);
    const minE = Math.min(...eqs, config.initialCapital);
    const maxE = Math.max(...eqs, config.initialCapital);
    const span = Math.max(maxE - minE, 1);

    const yOf = (val: number) => h - 18 - ((val - minE) / span) * (h - 32);

    // Baseline initial capital
    const baseY = yOf(config.initialCapital);
    ctx.strokeStyle = 'rgba(148,163,184,0.28)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    ctx.lineTo(w, baseY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Drawdown shading
    ctx.fillStyle = 'rgba(246,70,93,0.16)';
    result.equityCurve.forEach((p, i) => {
      if (p.drawdownPct <= 0) return;
      const x = (i / (result.equityCurve.length - 1)) * w;
      const barH = Math.min(h * 0.25, p.drawdownPct * 2.5);
      ctx.fillRect(x, 0, Math.max(1.5, w / result.equityCurve.length), barH);
    });

    // Equity line
    const isPos = result.metrics.netProfit >= 0;
    ctx.strokeStyle = isPos ? '#0ECB81' : '#F6465D';
    ctx.lineWidth = 2;
    ctx.beginPath();
    result.equityCurve.forEach((p, i) => {
      const x = (i / (result.equityCurve.length - 1)) * w;
      const y = yOf(p.equity);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillText(`$${maxE.toFixed(0)}`, 8, 12);
    ctx.fillText(`$${minE.toFixed(0)}`, 8, h - 6);
  }, [result, config.initialCapital, tab]);

  // Draw Monte Carlo paths
  useEffect(() => {
    const canvas = mcCanvasRef.current;
    if (!canvas || !mc || mc.paths.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = w * 2;
    canvas.height = h * 2;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(0, 0, w, h);

    const flat = mc.paths.flat();
    const minV = Math.min(...flat);
    const maxV = Math.max(...flat);
    const span = Math.max(maxV - minV, 1);

    mc.paths.forEach((path) => {
      ctx.strokeStyle = 'rgba(59,130,246,0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      path.forEach((v, i) => {
        const x = (i / Math.max(1, path.length - 1)) * w;
        const y = h - 14 - ((v - minV) / span) * (h - 28);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });
  }, [mc, tab]);

  const m = result?.metrics;

  return (
    <div className="p-4 lg:p-6 space-y-5 overflow-y-auto h-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'Тестер стратегий и оптимизация' : 'Strategy Tester & Backtesting'}
          </h1>
          <p className="text-xs text-slate-500">
            {lang === 'ru'
              ? 'Бар-за-баром симуляция без look-ahead bias с учётом комиссий, спреда и проскальзывания.'
              : 'Bar-by-bar execution with strict look-ahead guard, commission, spread, and slippage.'}
          </p>
        </div>
        <button
          onClick={execute}
          disabled={running}
          className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded bg-[#2962FF] text-white hover:bg-[#1e53e5] disabled:opacity-50"
        >
          <Play className="w-3.5 h-3.5" />
          {running ? (lang === 'ru' ? 'Расчёт...' : 'Running...') : lang === 'ru' ? 'Запустить тест' : 'Run Backtest'}
        </button>
      </div>

      {/* Config panel */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3 text-xs">
        <label className="space-y-1">
          <span className="text-slate-500">{lang === 'ru' ? 'Инструмент' : 'Symbol'}</span>
          <select
            value={config.symbol}
            onChange={(e) => setConfig({ ...config, symbol: e.target.value })}
            className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]"
          >
            {SYMBOLS.slice(0, 20).map((s) => (
              <option key={s.symbol} value={s.symbol}>{s.symbol}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">{lang === 'ru' ? 'Таймфрейм' : 'Interval'}</span>
          <select
            value={config.interval}
            onChange={(e) => setConfig({ ...config, interval: e.target.value })}
            className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]"
          >
            {['5m', '15m', '30m', '1h', '4h', '1d'].map((tf) => (
              <option key={tf} value={tf}>{tf}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 col-span-2">
          <span className="text-slate-500">{lang === 'ru' ? 'Стратегия' : 'Strategy'}</span>
          <select
            value={config.strategyId}
            onChange={(e) => {
              const s = BUILTIN_STRATEGIES.find((x) => x.id === e.target.value) || BUILTIN_STRATEGIES[0];
              setConfig({ ...config, strategyId: s.id, paramA: s.defaultA, paramB: s.defaultB, paramC: s.defaultC });
            }}
            className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]"
          >
            {BUILTIN_STRATEGIES.map((s) => (
              <option key={s.id} value={s.id}>{lang === 'ru' ? s.nameRu : s.nameEn}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">{stratDef.paramALabel}</span>
          <input type="number" value={config.paramA} onChange={(e) => setConfig({ ...config, paramA: Number(e.target.value) })} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">{stratDef.paramBLabel}</span>
          <input type="number" value={config.paramB} onChange={(e) => setConfig({ ...config, paramB: Number(e.target.value) })} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">{lang === 'ru' ? 'Капитал $' : 'Capital $'}</span>
          <input type="number" value={config.initialCapital} onChange={(e) => setConfig({ ...config, initialCapital: Number(e.target.value) })} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">{lang === 'ru' ? 'Комиссия %' : 'Comm %'}</span>
          <input type="number" step={0.01} value={config.commissionPct} onChange={(e) => setConfig({ ...config, commissionPct: Number(e.target.value) })} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">Spread (bps)</span>
          <input type="number" value={config.spreadBps} onChange={(e) => setConfig({ ...config, spreadBps: Number(e.target.value) })} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">Slippage (bps)</span>
          <input type="number" value={config.slippageBps} onChange={(e) => setConfig({ ...config, slippageBps: Number(e.target.value) })} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">Stop Loss %</span>
          <input type="number" step={0.5} value={config.stopLossPct} onChange={(e) => setConfig({ ...config, stopLossPct: Number(e.target.value) })} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">Take Profit %</span>
          <input type="number" step={0.5} value={config.takeProfitPct} onChange={(e) => setConfig({ ...config, takeProfitPct: Number(e.target.value) })} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
        </label>
      </div>

      {error && <div className="p-3 rounded border border-[#F6465D]/40 text-xs text-[#F6465D]">{error}</div>}

      {/* KPI Metrics Row */}
      {m && (
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2.5">
          {[
            { label: lang === 'ru' ? 'Чистая прибыль' : 'Net Profit', val: `${m.netProfit >= 0 ? '+' : ''}$${m.netProfit.toFixed(0)}`, sub: `${m.netProfitPct >= 0 ? '+' : ''}${m.netProfitPct.toFixed(2)}%`, cls: m.netProfit >= 0 ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]' },
            { label: 'Profit Factor', val: m.profitFactor.toFixed(2), sub: `${m.totalTrades} trades` },
            { label: 'Win Rate', val: `${m.winRate.toFixed(1)}%`, sub: `R/R ${m.riskReward.toFixed(2)}` },
            { label: 'Max Drawdown', val: `${m.maxDrawdownPct.toFixed(2)}%`, sub: `-$${m.maxDrawdown.toFixed(0)}`, cls: 'text-[#F23645] dark:text-[#F6465D]' },
            { label: 'Sharpe Ratio', val: m.sharpeRatio.toFixed(2), sub: 'ann.' },
            { label: 'Sortino Ratio', val: m.sortinoRatio.toFixed(2), sub: 'downside' },
            { label: 'Recovery Factor', val: m.recoveryFactor.toFixed(2), sub: 'NP/DD' },
            { label: lang === 'ru' ? 'Матожидание' : 'Exp. Payoff', val: `$${m.expectedPayoff.toFixed(1)}`, sub: `${bars.length} bars` },
          ].map((k) => (
            <div key={k.label} className="p-3 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
              <div className="text-[10px] text-slate-500">{k.label}</div>
              <div className={`mt-1 text-sm font-mono tabular-nums font-semibold ${k.cls || 'text-slate-900 dark:text-slate-100'}`}>
                {k.val}
              </div>
              <div className="text-[10px] font-mono text-slate-400">{k.sub}</div>
            </div>
          ))}
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-[#1F2633]">
        {[
          { id: 'overview', label: lang === 'ru' ? 'Кривая капитала и WF' : 'Equity Curve & WF' },
          { id: 'trades', label: `${lang === 'ru' ? 'Сделки' : 'Trades'} (${result?.trades.length || 0})` },
          { id: 'optimizer', label: lang === 'ru' ? 'Grid-оптимизация' : 'Grid Optimizer' },
          { id: 'montecarlo', label: 'Monte Carlo' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'border-[#2962FF] text-[#2962FF]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && result && (
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
          <div className="xl:col-span-3 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] p-3">
            <canvas ref={equityCanvasRef} className="w-full h-72 block rounded" />
          </div>
          {wf && (
            <div className="rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] p-4 space-y-3 text-xs">
              <h3 className="font-semibold text-slate-900 dark:text-slate-100">Walk-Forward (70% / 30%)</h3>
              <div className="space-y-2 font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">In-Sample Return</span>
                  <span className={wf.inSamplePct >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'}>
                    {wf.inSamplePct >= 0 ? '+' : ''}{wf.inSamplePct.toFixed(2)}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Out-of-Sample</span>
                  <span className={wf.outSamplePct >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'}>
                    {wf.outSamplePct >= 0 ? '+' : ''}{wf.outSamplePct.toFixed(2)}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">IS Sharpe</span>
                  <span>{wf.inSharpe.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">OOS Sharpe</span>
                  <span>{wf.outSharpe.toFixed(2)}</span>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100 dark:border-[#1F2633]/60">
                {lang === 'ru'
                  ? 'Сравнение доходности на обучающей (IS) и контрольной (OOS) выборках помогает выявить переобучение.'
                  : 'Comparing In-Sample and Out-of-Sample segments helps detect overfitting.'}
              </p>
            </div>
          )}
        </div>
      )}

      {tab === 'trades' && result && (
        <div className="rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums">
            <thead className="bg-slate-50 dark:bg-[#0B0E14] text-slate-500 border-b border-slate-200 dark:border-[#1F2633]">
              <tr>
                <th className="px-3 py-2 text-left">#</th>
                <th className="px-3 py-2 text-left">Side</th>
                <th className="px-3 py-2 text-right">Entry</th>
                <th className="px-3 py-2 text-right">Exit</th>
                <th className="px-3 py-2 text-right">PnL $</th>
                <th className="px-3 py-2 text-right">PnL %</th>
                <th className="px-3 py-2 text-right">R</th>
                <th className="px-3 py-2 text-left">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1F2633]/60">
              {result.trades.slice().reverse().map((tr) => (
                <tr key={tr.id} className="hover:bg-slate-50 dark:hover:bg-[#171D2A]/60">
                  <td className="px-3 py-2 text-slate-500">{tr.id}</td>
                  <td className={tr.side === 'long' ? 'px-3 py-2 text-[#0ECB81]' : 'px-3 py-2 text-[#F6465D]'}>{tr.side.toUpperCase()}</td>
                  <td className="px-3 py-2 text-right">{formatPrice(tr.entryPrice, config.symbol)}</td>
                  <td className="px-3 py-2 text-right">{formatPrice(tr.exitPrice, config.symbol)}</td>
                  <td className={`px-3 py-2 text-right ${tr.pnl >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'}`}>
                    {tr.pnl >= 0 ? '+' : ''}{tr.pnl.toFixed(2)}
                  </td>
                  <td className={`px-3 py-2 text-right ${tr.pnlPct >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'}`}>
                    {tr.pnlPct >= 0 ? '+' : ''}{tr.pnlPct.toFixed(2)}%
                  </td>
                  <td className="px-3 py-2 text-right">{tr.rMultiple.toFixed(2)}R</td>
                  <td className="px-3 py-2 text-slate-500">{tr.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'optimizer' && (
        <div className="rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums">
            <thead className="bg-slate-50 dark:bg-[#0B0E14] text-slate-500 border-b border-slate-200 dark:border-[#1F2633]">
              <tr>
                <th className="px-3 py-2 text-left">{stratDef.paramALabel}</th>
                <th className="px-3 py-2 text-left">{stratDef.paramBLabel}</th>
                <th className="px-3 py-2 text-right">Return %</th>
                <th className="px-3 py-2 text-right">Sharpe</th>
                <th className="px-3 py-2 text-right">Win Rate</th>
                <th className="px-3 py-2 text-right">Max DD%</th>
                <th className="px-3 py-2 text-right">Trades</th>
                <th className="px-3 py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1F2633]/60">
              {grid.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-[#171D2A]/60">
                  <td className="px-3 py-2">{row.paramA}</td>
                  <td className="px-3 py-2">{row.paramB}</td>
                  <td className={`px-3 py-2 text-right font-semibold ${row.netProfitPct >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'}`}>
                    {row.netProfitPct >= 0 ? '+' : ''}{row.netProfitPct.toFixed(2)}%
                  </td>
                  <td className="px-3 py-2 text-right">{row.sharpe.toFixed(2)}</td>
                  <td className="px-3 py-2 text-right">{row.winRate.toFixed(1)}%</td>
                  <td className="px-3 py-2 text-right text-[#F6465D]">{row.maxDdPct.toFixed(2)}%</td>
                  <td className="px-3 py-2 text-right">{row.trades}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      onClick={() => setConfig({ ...config, paramA: row.paramA, paramB: row.paramB })}
                      className="text-[#2962FF] hover:underline"
                    >
                      {lang === 'ru' ? 'Применить' : 'Apply'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'montecarlo' && mc && (
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
          <div className="xl:col-span-3 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] p-3">
            <canvas ref={mcCanvasRef} className="w-full h-72 block rounded" />
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] p-4 space-y-2.5 text-xs font-mono tabular-nums">
            <h3 className="font-sans font-semibold text-slate-900 dark:text-slate-100">Monte Carlo (180 paths)</h3>
            <div className="flex justify-between"><span className="text-slate-500">P5 (worst 5%)</span><span>${mc.p5.toFixed(0)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">P50 (median)</span><span>${mc.p50.toFixed(0)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">P95 (best 5%)</span><span className="text-[#0ECB81]">${mc.p95.toFixed(0)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Worst Sim DD</span><span className="text-[#F6465D]">{mc.worstDrawdownPct.toFixed(1)}%</span></div>
          </div>
        </div>
      )}
    </div>
  );
};
