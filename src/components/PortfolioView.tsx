import React from 'react';
import { X } from 'lucide-react';
import type { Language, PaperPosition, TickerItem } from '../types/trading';
import { formatPrice } from '../lib/symbols';

interface PortfolioViewProps {
  lang: Language;
  positions: PaperPosition[];
  cashBalance: number;
  tickers: TickerItem[];
  onClosePosition: (id: string, currentPrice: number, fraction: number) => void;
}

export const PortfolioView: React.FC<PortfolioViewProps> = ({
  lang,
  positions,
  cashBalance,
  tickers,
  onClosePosition,
}) => {
  const enriched = positions.map((pos) => {
    const live = tickers.find((t) => t.symbol === pos.symbol)?.price ?? pos.entryPrice;
    const notional = pos.qty * live;
    const pnl = pos.side === 'long' ? (live - pos.entryPrice) * pos.qty : (pos.entryPrice - live) * pos.qty;
    const pnlPct = pos.entryPrice > 0 ? (pnl / (pos.entryPrice * pos.qty)) * 100 : 0;
    return { ...pos, live, notional, pnl, pnlPct };
  });

  const totalUnrealized = enriched.reduce((s, p) => s + p.pnl, 0);
  const totalExposure = enriched.reduce((s, p) => s + p.notional, 0);
  const equity = cashBalance + totalUnrealized;

  return (
    <div className="p-4 lg:p-6 space-y-5 overflow-y-auto h-full">
      <div>
        <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {lang === 'ru' ? 'Портфель и открытые позиции (Paper Trading)' : 'Portfolio & Open Positions (Paper)'}
        </h1>
        <p className="text-xs text-slate-500">
          {lang === 'ru'
            ? 'Переоценка открытых позиций по текущим живым котировкам рынка.'
            : 'Real-time mark-to-market valuation driven by live market tickers.'}
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-xs text-slate-500">Equity</div>
          <div className="mt-1 text-xl font-mono tabular-nums font-semibold">${equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
        </div>
        <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-xs text-slate-500">{lang === 'ru' ? 'Свободный кэш' : 'Available Cash'}</div>
          <div className="mt-1 text-xl font-mono tabular-nums font-semibold">${cashBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
        </div>
        <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-xs text-slate-500">{lang === 'ru' ? 'Нереализ. PnL' : 'Unrealized PnL'}</div>
          <div className={`mt-1 text-xl font-mono tabular-nums font-semibold ${totalUnrealized >= 0 ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]'}`}>
            {totalUnrealized >= 0 ? '+' : ''}${totalUnrealized.toFixed(2)}
          </div>
        </div>
        <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-xs text-slate-500">{lang === 'ru' ? 'Общая экспозиция' : 'Gross Exposure'}</div>
          <div className="mt-1 text-xl font-mono tabular-nums font-semibold">${totalExposure.toLocaleString('en-US', { maximumFractionDigits: 0 })}</div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-x-auto">
        <table className="w-full text-xs font-mono tabular-nums">
          <thead className="bg-slate-50 dark:bg-[#0B0E14] text-slate-500 border-b border-slate-200 dark:border-[#1F2633]">
            <tr>
              <th className="px-4 py-2.5 text-left">Symbol</th>
              <th className="px-3 py-2.5 text-left">Side</th>
              <th className="px-3 py-2.5 text-right">Qty</th>
              <th className="px-3 py-2.5 text-right">Entry</th>
              <th className="px-3 py-2.5 text-right">Mark Price</th>
              <th className="px-3 py-2.5 text-right">SL / TP</th>
              <th className="px-3 py-2.5 text-right">PnL $</th>
              <th className="px-3 py-2.5 text-right">PnL %</th>
              <th className="px-3 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1F2633]/60">
            {enriched.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">{p.symbol}</td>
                <td className={p.side === 'long' ? 'px-3 py-2.5 text-[#0ECB81]' : 'px-3 py-2.5 text-[#F6465D]'}>{p.side.toUpperCase()}</td>
                <td className="px-3 py-2.5 text-right">{p.qty.toFixed(4)}</td>
                <td className="px-3 py-2.5 text-right">{formatPrice(p.entryPrice, p.symbol)}</td>
                <td className="px-3 py-2.5 text-right">{formatPrice(p.live, p.symbol)}</td>
                <td className="px-3 py-2.5 text-right text-slate-500">
                  {p.stopLoss ? formatPrice(p.stopLoss, p.symbol) : '—'} / {p.takeProfit ? formatPrice(p.takeProfit, p.symbol) : '—'}
                </td>
                <td className={`px-3 py-2.5 text-right font-semibold ${p.pnl >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'}`}>
                  {p.pnl >= 0 ? '+' : ''}{p.pnl.toFixed(2)}
                </td>
                <td className={`px-3 py-2.5 text-right ${p.pnlPct >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'}`}>
                  {p.pnlPct >= 0 ? '+' : ''}{p.pnlPct.toFixed(2)}%
                </td>
                <td className="px-3 py-2.5 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      onClick={() => onClosePosition(p.id, p.live, 0.5)}
                      className="px-2 py-0.5 text-[10px] rounded border border-slate-200 dark:border-[#1F2633] hover:bg-slate-100 dark:hover:bg-[#171D2A]"
                    >
                      50%
                    </button>
                    <button
                      onClick={() => onClosePosition(p.id, p.live, 1)}
                      className="p-1 rounded text-[#F6465D] hover:bg-[#F6465D]/15"
                      title={lang === 'ru' ? 'Закрыть позицию' : 'Close position'}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {enriched.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center font-sans text-slate-500">
                  {lang === 'ru'
                    ? 'Нет открытых позиций. Используйте панель «Быстрый ордер» на экране графиков.'
                    : 'No open positions. Use the Quick Order ticket inside Charts to open a paper trade.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
