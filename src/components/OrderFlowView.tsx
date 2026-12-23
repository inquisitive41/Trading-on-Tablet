import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { DerivativesInfo, Language, OHLCVBar, OrderBookSnapshot, TradePrint } from '../types/trading';
import { fetchDerivatives, fetchKlines, fetchOrderBook, fetchRecentTrades } from '../lib/api';
import { buildFootprintCandles, computeVolumeProfile } from '../lib/chartTransforms';
import { formatCompact, formatPrice } from '../lib/symbols';

interface OrderFlowViewProps {
  lang: Language;
  symbol: string;
  onSymbolChange: (s: string) => void;
}

const OF_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT'];

export const OrderFlowView: React.FC<OrderFlowViewProps> = ({ lang, symbol, onSymbolChange }) => {
  const activeSym = symbol.endsWith('USDT') ? symbol : 'BTCUSDT';
  const [depth, setDepth] = useState<OrderBookSnapshot | null>(null);
  const [trades, setTrades] = useState<TradePrint[]>([]);
  const [bars, setBars] = useState<OHLCVBar[]>([]);
  const [deriv, setDeriv] = useState<DerivativesInfo | null>(null);
  const [minWhaleUsd, setMinWhaleUsd] = useState(5000);
  const [loading, setLoading] = useState(true);
  const heatmapRef = useRef<HTMLCanvasElement>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [d, t, k, dv] = await Promise.allSettled([
        fetchOrderBook(activeSym, 24),
        fetchRecentTrades(activeSym, 60),
        fetchKlines(activeSym, '5m', 60),
        fetchDerivatives(activeSym),
      ]);
      if (d.status === 'fulfilled') setDepth(d.value);
      if (t.status === 'fulfilled') setTrades(t.value.trades);
      if (k.status === 'fulfilled') setBars(k.value.bars);
      if (dv.status === 'fulfilled') setDeriv(dv.value);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const timer = window.setInterval(loadAll, 4500);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSym]);

  const vp = useMemo(() => computeVolumeProfile(bars, 22), [bars]);
  const footprints = useMemo(() => buildFootprintCandles(bars.slice(-8), 7), [bars]);

  const maxDepthSize = useMemo(() => {
    if (!depth) return 1;
    const all = [...depth.bids, ...depth.asks].map((l) => l.size);
    return Math.max(...all, 1);
  }, [depth]);

  // Cumulative Delta from recent trades
  const tradeStats = useMemo(() => {
    let buyVol = 0;
    let sellVol = 0;
    for (const tr of trades) {
      if (tr.side === 'buy') buyVol += tr.notional;
      else sellVol += tr.notional;
    }
    return { buyVol, sellVol, delta: buyVol - sellVol };
  }, [trades]);

  // Draw Liquidity Heatmap based on live order book depth walls + historical candles
  useEffect(() => {
    const canvas = heatmapRef.current;
    if (!canvas || bars.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = (canvas.width = canvas.clientWidth * 2);
    const h = (canvas.height = canvas.clientHeight * 2);
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    ctx.fillStyle = '#0B0E14';
    ctx.fillRect(0, 0, cw, ch);

    const rows = vp.rows;
    const maxV = Math.max(vp.maxVol, 1);
    rows.forEach((row, idx) => {
      const y = ch - ((idx + 1) / rows.length) * ch;
      const rh = Math.max(2, ch / rows.length);
      const intensity = Math.min(1, row.totalVol / maxV);
      // Deep blue -> amber heat ramp for liquidity concentration
      const r = Math.round(15 + intensity * 235);
      const g = Math.round(35 + intensity * 145);
      const b = Math.round(90 + (1 - intensity) * 110);
      ctx.fillStyle = `rgba(${r},${g},${b},${0.18 + intensity * 0.72})`;
      ctx.fillRect(0, y, cw, rh - 0.5);
    });

    // Overlay recent price trajectory
    const minP = Math.min(...bars.map((b) => b.low));
    const maxP = Math.max(...bars.map((b) => b.high));
    const span = Math.max(maxP - minP, 1e-6);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    bars.forEach((b, i) => {
      const x = (i / Math.max(1, bars.length - 1)) * cw;
      const y = ch - ((b.close - minP) / span) * (ch - 12) - 6;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Mark POC
    const pocY = ch - ((vp.poc - minP) / span) * (ch - 12) - 6;
    ctx.strokeStyle = '#F59E0B';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(0, pocY);
    ctx.lineTo(cw, pocY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#F59E0B';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillText(`POC ${formatPrice(vp.poc, activeSym)}`, 8, Math.max(12, pocY - 4));
  }, [bars, vp, activeSym]);

  return (
    <div className="p-4 lg:p-6 space-y-5 overflow-y-auto h-full">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'Аналитика потока ордеров (Order Flow & DOM)' : 'Order Flow & Market Depth'}
          </h1>
          <p className="text-xs text-slate-500">
            {activeSym} · {depth?.source || 'binance'} · {lang === 'ru' ? 'Спред' : 'Spread'}: {depth ? formatPrice(depth.spread, activeSym) : '—'} ·{' '}
            {lang === 'ru' ? 'Дисбаланс' : 'Imbalance'}: {depth ? `${depth.imbalance >= 0 ? '+' : ''}${depth.imbalance.toFixed(1)}%` : '—'}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {OF_SYMBOLS.map((s) => (
            <button
              key={s}
              onClick={() => onSymbolChange(s)}
              className={`px-2.5 py-1.5 rounded text-xs font-mono whitespace-nowrap ${
                activeSym === s
                  ? 'bg-[#2962FF] text-white'
                  : 'border border-slate-200 dark:border-[#1F2633] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#171D2A]'
              }`}
            >
              {s.replace('USDT', '')}
            </button>
          ))}
          <button
            onClick={loadAll}
            className="p-1.5 rounded border border-slate-200 dark:border-[#1F2633] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Top KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-[11px] text-slate-500">{lang === 'ru' ? 'Дельта ленты' : 'Tape Delta'}</div>
          <div className={`mt-1 text-base font-mono tabular-nums font-semibold ${tradeStats.delta >= 0 ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]'}`}>
            {tradeStats.delta >= 0 ? '+' : ''}${formatCompact(tradeStats.delta)}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-[11px] text-slate-500">POC (Point of Control)</div>
          <div className="mt-1 text-base font-mono tabular-nums font-semibold text-[#F59E0B]">
            {vp.poc ? formatPrice(vp.poc, activeSym) : '—'}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-[11px] text-slate-500">Value Area (VAL – VAH)</div>
          <div className="mt-1 text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
            {vp.val ? `${formatPrice(vp.val, activeSym)} – ${formatPrice(vp.vah, activeSym)}` : '—'}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-[11px] text-slate-500">Funding Rate</div>
          <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
            {deriv?.available ? `${((deriv.fundingRate || 0) * 100).toFixed(4)}%` : '—'}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-[11px] text-slate-500">Open Interest</div>
          <div className="mt-1 text-base font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
            {deriv?.available ? `${formatCompact(deriv.openInterest || 0)} ${activeSym.replace('USDT', '')}` : '—'}
          </div>
        </div>
      </div>

      {/* Main Grid: DOM | Time & Sales | Liquidity Heatmap */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Level 2 DOM */}
        <div className="xl:col-span-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#1F2633] flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ru' ? 'Стакан заявок (DOM Level 2)' : 'Order Book (DOM Level 2)'}
            </span>
            <span className="font-mono text-[11px] text-slate-500">{depth?.bids.length || 0} levels</span>
          </div>
          <div className="grid grid-cols-3 px-3 py-1 text-[10px] font-mono text-slate-500 border-b border-slate-100 dark:border-[#1F2633]/60">
            <span>{lang === 'ru' ? 'Цена' : 'Price'}</span>
            <span className="text-right">{lang === 'ru' ? 'Объём' : 'Size'}</span>
            <span className="text-right">USD</span>
          </div>
          <div className="divide-y divide-slate-100/60 dark:divide-[#1F2633]/40 text-[11px] font-mono tabular-nums">
            {(depth?.asks || []).slice(0, 10).reverse().map((lvl, idx) => (
              <div key={`a_${idx}`} className="relative grid grid-cols-3 px-3 py-1">
                <div
                  className="absolute inset-y-0 right-0 bg-[#F6465D]/15"
                  style={{ width: `${Math.min(100, (lvl.size / maxDepthSize) * 100)}%` }}
                />
                <span className="relative text-[#F23645] dark:text-[#F6465D]">{formatPrice(lvl.price, activeSym)}</span>
                <span className="relative text-right text-slate-800 dark:text-slate-200">{lvl.size.toFixed(4)}</span>
                <span className="relative text-right text-slate-500">{formatCompact(lvl.price * lvl.size)}</span>
              </div>
            ))}
            <div className="px-3 py-1.5 bg-slate-50 dark:bg-[#0B0E14] text-center text-[11px] text-slate-500">
              {lang === 'ru' ? 'Спред' : 'Spread'}: {depth ? formatPrice(depth.spread, activeSym) : '—'} ({depth?.spreadPct?.toFixed(4) || '0'}%)
            </div>
            {(depth?.bids || []).slice(0, 10).map((lvl, idx) => (
              <div key={`b_${idx}`} className="relative grid grid-cols-3 px-3 py-1">
                <div
                  className="absolute inset-y-0 right-0 bg-[#0ECB81]/15"
                  style={{ width: `${Math.min(100, (lvl.size / maxDepthSize) * 100)}%` }}
                />
                <span className="relative text-[#089981] dark:text-[#0ECB81]">{formatPrice(lvl.price, activeSym)}</span>
                <span className="relative text-right text-slate-800 dark:text-slate-200">{lvl.size.toFixed(4)}</span>
                <span className="relative text-right text-slate-500">{formatCompact(lvl.price * lvl.size)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Time & Sales Tape */}
        <div className="xl:col-span-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#1F2633] flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ru' ? 'Лента сделок (Time & Sales)' : 'Time & Sales'}
            </span>
            <label className="flex items-center gap-1.5 text-[10px] text-slate-500">
              <span>{lang === 'ru' ? 'Крупные $' : 'Whale $'}</span>
              <input
                type="number"
                value={minWhaleUsd}
                onChange={(e) => setMinWhaleUsd(Math.max(100, Number(e.target.value)))}
                className="w-16 px-1.5 py-0.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14] text-slate-800 dark:text-slate-200"
              />
            </label>
          </div>
          <div className="grid grid-cols-4 px-3 py-1 text-[10px] font-mono text-slate-500 border-b border-slate-100 dark:border-[#1F2633]/60">
            <span>{lang === 'ru' ? 'Время' : 'Time'}</span>
            <span>{lang === 'ru' ? 'Цена' : 'Price'}</span>
            <span className="text-right">{lang === 'ru' ? 'Объём' : 'Size'}</span>
            <span className="text-right">USD</span>
          </div>
          <div className="max-h-[410px] overflow-y-auto divide-y divide-slate-100/50 dark:divide-[#1F2633]/40 text-[11px] font-mono tabular-nums">
            {trades.map((tr) => {
              const isWhale = tr.notional >= minWhaleUsd;
              return (
                <div
                  key={tr.id}
                  className={`grid grid-cols-4 px-3 py-1 ${isWhale ? 'bg-[#F59E0B]/12 font-semibold' : ''}`}
                >
                  <span className="text-slate-500">{new Date(tr.time).toLocaleTimeString('ru-RU')}</span>
                  <span className={tr.side === 'buy' ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]'}>
                    {formatPrice(tr.price, activeSym)}
                  </span>
                  <span className="text-right text-slate-800 dark:text-slate-200">{tr.size.toFixed(4)}</span>
                  <span className="text-right text-slate-500">${formatCompact(tr.notional)}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Liquidity Heatmap + Volume Profile */}
        <div className="xl:col-span-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#1F2633] flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ru' ? 'Карта ликвидности и Volume Profile' : 'Liquidity Heatmap & Profile'}
            </span>
            <span className="text-[11px] text-slate-500">5m</span>
          </div>
          <canvas ref={heatmapRef} className="w-full h-56 block" />
          <div className="p-3 border-t border-slate-200 dark:border-[#1F2633] space-y-1.5 text-[11px] font-mono">
            <div className="flex justify-between">
              <span className="text-slate-500">{lang === 'ru' ? 'Объём Bid (стакан)' : 'Book Bid Volume'}</span>
              <span className="text-[#089981] dark:text-[#0ECB81]">{depth?.bidVolume?.toFixed(3) ?? '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">{lang === 'ru' ? 'Объём Ask (стакан)' : 'Book Ask Volume'}</span>
              <span className="text-[#F23645] dark:text-[#F6465D]">{depth?.askVolume?.toFixed(3) ?? '—'}</span>
            </div>
            <div className="w-full h-2 rounded overflow-hidden flex bg-slate-200 dark:bg-[#0B0E14] mt-1">
              <div
                className="h-full bg-[#0ECB81]"
                style={{ width: `${depth ? Math.max(5, Math.min(95, 50 + depth.imbalance / 2)) : 50}%` }}
              />
              <div className="h-full bg-[#F6465D] flex-1" />
            </div>
          </div>
        </div>
      </div>

      {/* Footprint Clusters Table */}
      <div className="rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#1F2633] flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'Кластерный анализ Footprint (Bid × Ask / Delta Imbalance)' : 'Footprint Clusters (Bid × Ask / Delta Imbalance)'}
          </span>
          <span className="text-[11px] text-slate-500">
            {lang === 'ru' ? 'Последние 8 свечей 5m' : 'Last 8 × 5m bars'}
          </span>
        </div>
        <div className="overflow-x-auto p-3">
          <div className="grid grid-cols-4 xl:grid-cols-8 gap-2 min-w-[780px]">
            {footprints.map((fc) => (
              <div key={fc.time} className="rounded border border-slate-200 dark:border-[#1F2633] overflow-hidden">
                <div className={`px-2 py-1 text-[10px] font-mono text-center font-semibold ${fc.delta >= 0 ? 'bg-[#0ECB81]/15 text-[#089981] dark:text-[#0ECB81]' : 'bg-[#F6465D]/15 text-[#F23645] dark:text-[#F6465D]'}`}>
                  Δ {fc.delta >= 0 ? '+' : ''}{formatCompact(fc.delta)}
                </div>
                <div className="divide-y divide-slate-100 dark:divide-[#1F2633]/60">
                  {fc.levels.map((lv, i) => (
                    <div
                      key={i}
                      className={`px-1.5 py-1 text-[10px] font-mono tabular-nums flex justify-between ${
                        lv.imbalance === 'buy'
                          ? 'bg-[#0ECB81]/22'
                          : lv.imbalance === 'sell'
                            ? 'bg-[#F6465D]/22'
                            : ''
                      }`}
                    >
                      <span className="text-[#F23645] dark:text-[#F6465D]">{formatCompact(lv.bidVol)}</span>
                      <span className="text-slate-400">×</span>
                      <span className="text-[#089981] dark:text-[#0ECB81]">{formatCompact(lv.askVol)}</span>
                    </div>
                  ))}
                </div>
                <div className="px-1.5 py-1 bg-slate-50 dark:bg-[#0B0E14] text-[9px] font-mono text-center text-slate-500">
                  {new Date(fc.time * 1000).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
