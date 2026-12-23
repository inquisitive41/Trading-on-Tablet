import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import type { AssetClass, Language, TickerItem } from '../types/trading';
import { ASSET_CLASS_LABELS, formatCompact, formatPrice, SYMBOLS } from '../lib/symbols';
import { fetchKlines, fetchTickers } from '../lib/api';
import { ema, rsi } from '../lib/indicators';

interface ScannerViewProps {
  lang: Language;
  onOpenChart: (symbol: string) => void;
}

interface ScanRow extends TickerItem {
  name: string;
  assetClass: AssetClass;
  rsi14: number | null;
  trendLabel: 'Bull' | 'Bear' | '—';
}

export const ScannerView: React.FC<ScannerViewProps> = ({ lang, onOpenChart }) => {
  const [assetFilter, setAssetFilter] = useState<AssetClass | 'all'>('all');
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'changePct' | 'quoteVolume' | 'rsi14'>('changePct');
  const [rows, setRows] = useState<ScanRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadScan = async () => {
    setLoading(true);
    try {
      const syms = SYMBOLS.map((s) => s.symbol);
      const tickers = await fetchTickers(syms);
      const baseRows: ScanRow[] = tickers.map((t) => {
        const info = SYMBOLS.find((s) => s.symbol === t.symbol);
        return {
          ...t,
          name: info?.name || t.symbol,
          assetClass: info?.assetClass || 'crypto',
          rsi14: null,
          trendLabel: '—',
        };
      });
      setRows(baseRows);

      // Enrich top 12 symbols with live RSI(14) & EMA(20/50) trend
      const top = baseRows.slice(0, 12);
      const enriched = await Promise.allSettled(
        top.map(async (r) => {
          const k = await fetchKlines(r.symbol, '1h', 80);
          const closes = k.bars.map((b) => b.close);
          const rv = rsi(closes, 14);
          const e20 = ema(closes, 20);
          const e50 = ema(closes, 50);
          const lastR = rv[rv.length - 1];
          const last20 = e20[e20.length - 1];
          const last50 = e50[e50.length - 1];
          return {
            symbol: r.symbol,
            rsi14: lastR,
            trendLabel: last20 && last50 ? (last20 >= last50 ? 'Bull' : 'Bear') : '—',
          } as const;
        })
      );

      setRows((prev) =>
        prev.map((row) => {
          const match = enriched.find((e) => e.status === 'fulfilled' && e.value.symbol === row.symbol);
          if (match && match.status === 'fulfilled') {
            return { ...row, rsi14: match.value.rsi14, trendLabel: match.value.trendLabel };
          }
          return row;
        })
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadScan();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => (assetFilter === 'all' ? true : r.assetClass === assetFilter))
      .filter((r) => !q || r.symbol.toLowerCase().includes(q) || r.name.toLowerCase().includes(q))
      .sort((a, b) => {
        if (sortBy === 'rsi14') return (b.rsi14 ?? -1) - (a.rsi14 ?? -1);
        return Math.abs(b[sortBy]) - Math.abs(a[sortBy]);
      });
  }, [rows, assetFilter, query, sortBy]);

  return (
    <div className="p-4 lg:p-6 space-y-4 overflow-y-auto h-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'Мультиактивный сканер и скринер' : 'Multi-Asset Scanner & Screener'}
          </h1>
          <p className="text-xs text-slate-500">
            {lang === 'ru'
              ? 'Живые котировки: Крипто, Forex, Акции, Индексы, Сырьё и Облигации с расчётом RSI(14) и EMA тренда.'
              : 'Live Crypto, Forex, Stocks, Indices, Commodities & Bonds screener with real RSI(14) & EMA trend.'}
          </p>
        </div>
        <button
          onClick={loadScan}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-slate-200 dark:border-[#1F2633] hover:bg-slate-100 dark:hover:bg-[#171D2A]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {lang === 'ru' ? 'Обновить скан' : 'Rescan'}
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111620]">
          {(['all', 'crypto', 'forex', 'stocks', 'indices', 'commodities', 'bonds'] as const).map((ac) => (
            <button
              key={ac}
              onClick={() => setAssetFilter(ac)}
              className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                assetFilter === ac
                  ? 'bg-white dark:bg-[#2962FF] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {ASSET_CLASS_LABELS[lang][ac]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={lang === 'ru' ? 'Фильтр тикера...' : 'Filter ticker...'}
              className="pl-8 pr-3 py-1.5 text-xs rounded border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="px-2.5 py-1.5 text-xs rounded border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]"
          >
            <option value="changePct">{lang === 'ru' ? 'Сорт: |Δ 24ч|' : 'Sort: |24h %|'}</option>
            <option value="quoteVolume">{lang === 'ru' ? 'Сорт: Объём' : 'Sort: Volume'}</option>
            <option value="rsi14">{lang === 'ru' ? 'Сорт: RSI(14)' : 'Sort: RSI(14)'}</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-[#0B0E14] text-slate-500 border-b border-slate-200 dark:border-[#1F2633]">
            <tr>
              <th className="px-4 py-2.5 text-left">Ticker</th>
              <th className="px-3 py-2.5 text-left">{lang === 'ru' ? 'Класс' : 'Class'}</th>
              <th className="px-3 py-2.5 text-right">{lang === 'ru' ? 'Цена' : 'Price'}</th>
              <th className="px-3 py-2.5 text-right">24h %</th>
              <th className="px-3 py-2.5 text-right">High / Low</th>
              <th className="px-3 py-2.5 text-right">{lang === 'ru' ? 'Объём $' : 'Quote Vol'}</th>
              <th className="px-3 py-2.5 text-right">RSI(14)</th>
              <th className="px-3 py-2.5 text-left">EMA 20/50</th>
              <th className="px-3 py-2.5 text-right">Source</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1F2633]/60 font-mono tabular-nums">
            {filtered.map((r) => (
              <tr
                key={r.symbol}
                onClick={() => onOpenChart(r.symbol)}
                className="cursor-pointer hover:bg-slate-50 dark:hover:bg-[#171D2A]/70 transition-colors"
              >
                <td className="px-4 py-2.5 font-sans">
                  <div className="font-semibold font-mono text-slate-900 dark:text-slate-100">{r.symbol}</div>
                  <div className="text-[10px] text-slate-500">{r.name}</div>
                </td>
                <td className="px-3 py-2.5 font-sans text-slate-500">{ASSET_CLASS_LABELS[lang][r.assetClass]}</td>
                <td className="px-3 py-2.5 text-right font-semibold text-slate-900 dark:text-slate-100">
                  {formatPrice(r.price, r.symbol)}
                </td>
                <td className={`px-3 py-2.5 text-right ${r.changePct >= 0 ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]'}`}>
                  {r.changePct >= 0 ? '+' : ''}{r.changePct.toFixed(2)}%
                </td>
                <td className="px-3 py-2.5 text-right text-slate-500">
                  {formatPrice(r.high24h, r.symbol)} / {formatPrice(r.low24h, r.symbol)}
                </td>
                <td className="px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">
                  {r.quoteVolume > 0 ? `$${formatCompact(r.quoteVolume)}` : '—'}
                </td>
                <td className={`px-3 py-2.5 text-right ${r.rsi14 !== null && r.rsi14 > 70 ? 'text-[#F6465D]' : r.rsi14 !== null && r.rsi14 < 30 ? 'text-[#0ECB81]' : ''}`}>
                  {r.rsi14 !== null ? r.rsi14.toFixed(1) : '—'}
                </td>
                <td className={`px-3 py-2.5 font-semibold ${r.trendLabel === 'Bull' ? 'text-[#0ECB81]' : r.trendLabel === 'Bear' ? 'text-[#F6465D]' : 'text-slate-400'}`}>
                  {r.trendLabel}
                </td>
                <td className="px-3 py-2.5 text-right text-[10px] text-slate-400">{r.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
