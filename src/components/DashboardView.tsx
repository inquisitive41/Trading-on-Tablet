import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { Language, NavSection, OHLCVBar, PaperPosition, ThemeMode, TickerItem, TradingBot } from '../types/trading';
import { fetchKlines } from '../lib/api';
import { ChartCanvas } from './ChartCanvas';
import { formatCompact, formatPrice } from '../lib/symbols';

interface DashboardViewProps {
  lang: Language;
  theme: ThemeMode;
  tickers: TickerItem[];
  positions: PaperPosition[];
  cashBalance: number;
  bots: TradingBot[];
  activeAlertsCount: number;
  onNavigate: (section: NavSection, symbol?: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  lang,
  theme,
  tickers,
  positions,
  cashBalance,
  bots,
  activeAlertsCount,
  onNavigate,
}) => {
  const [btcBars, setBtcBars] = useState<OHLCVBar[]>([]);

  useEffect(() => {
    fetchKlines('BTCUSDT', '1h', 120)
      .then((res) => setBtcBars(res.bars))
      .catch(() => {});
  }, []);

  const unrealized = positions.reduce((s, p) => {
    const live = tickers.find((t) => t.symbol === p.symbol)?.price ?? p.entryPrice;
    return s + (p.side === 'long' ? (live - p.entryPrice) * p.qty : (p.entryPrice - live) * p.qty);
  }, 0);
  const equity = cashBalance + unrealized;
  const runningBots = bots.filter((b) => b.status === 'running').length;

  return (
    <div className="p-4 lg:p-6 space-y-5 overflow-y-auto h-full">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Universal Trading Intelligence Platform
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'ru'
              ? 'Единое рабочее пространство: живые котировки, Order Flow, 210+ индикаторов, Pine Script, Python, MT5 и AI-аналитика.'
              : 'Unified workspace for live multi-asset charting, Order Flow, 210+ indicators, Pine Script, Python, MT5 & AI analytics.'}
          </p>
        </div>
        <button
          onClick={() => onNavigate('charts')}
          className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded bg-[#2962FF] text-white hover:bg-[#1e53e5]"
        >
          {lang === 'ru' ? 'Открыть мультиграфики' : 'Launch Multi-Charts'}
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-[11px] text-slate-500">{lang === 'ru' ? 'Капитал (Paper Equity)' : 'Paper Equity'}</div>
          <div className="mt-1 text-xl font-mono tabular-nums font-semibold">${equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div className={`text-[11px] font-mono ${unrealized >= 0 ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]'}`}>
            {unrealized >= 0 ? '+' : ''}${unrealized.toFixed(2)} uPnL
          </div>
        </div>
        <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-[11px] text-slate-500">{lang === 'ru' ? 'Открытые позиции' : 'Open Positions'}</div>
          <div className="mt-1 text-xl font-mono tabular-nums font-semibold">{positions.length}</div>
          <div className="text-[11px] text-slate-500">{lang === 'ru' ? 'Переоценка онлайн' : 'Live mark-to-market'}</div>
        </div>
        <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-[11px] text-slate-500">{lang === 'ru' ? 'Активные боты' : 'Running Bots'}</div>
          <div className="mt-1 text-xl font-mono tabular-nums font-semibold">{runningBots} / {bots.length}</div>
          <div className="text-[11px] text-slate-500">{lang === 'ru' ? 'Режим симуляции' : 'Paper engine'}</div>
        </div>
        <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-[11px] text-slate-500">{lang === 'ru' ? 'Активные алерты' : 'Armed Alerts'}</div>
          <div className="mt-1 text-xl font-mono tabular-nums font-semibold">{activeAlertsCount}</div>
          <div className="text-[11px] text-slate-500">{lang === 'ru' ? 'Проверка по тикам' : 'Live tick evaluation'}</div>
        </div>
      </div>

      {/* Center Split: Live Chart + Watchlist Movers */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#1F2633] flex items-center justify-between text-xs">
            <span className="font-semibold font-mono text-slate-900 dark:text-slate-100">BTCUSDT · 1h</span>
            <button onClick={() => onNavigate('charts', 'BTCUSDT')} className="text-[#2962FF] hover:underline">
              {lang === 'ru' ? 'Полный экран' : 'Expand'}
            </button>
          </div>
          <div className="h-80">
            <ChartCanvas
              bars={btcBars}
              symbol="BTCUSDT"
              interval="1h"
              chartType="candlestick"
              theme={theme}
              activeIndicators={[{ instanceId: 'd1', id: 'ema_21', params: { period: 21 }, color: '#3B82F6', visible: true }]}
              showVolume
              showSmc={false}
              showGrid
              drawings={[]}
              selectedTool="cursor"
              onAddDrawing={() => {}}
            />
          </div>
        </div>

        <div className="xl:col-span-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#1F2633] flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100">{lang === 'ru' ? 'Ключевые рынки' : 'Live Markets'}</span>
            <button onClick={() => onNavigate('scanner')} className="text-[#2962FF] hover:underline">
              {lang === 'ru' ? 'Сканер' : 'Scanner'}
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-[#1F2633]/60 overflow-y-auto max-h-80">
            {tickers.slice(0, 10).map((t) => (
              <button
                key={t.symbol}
                onClick={() => onNavigate('charts', t.symbol)}
                className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-[#171D2A] text-xs font-mono tabular-nums"
              >
                <div className="text-left">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{t.symbol}</div>
                  <div className="text-[10px] text-slate-500">{t.quoteVolume > 0 ? `$${formatCompact(t.quoteVolume)}` : t.source}</div>
                </div>
                <div className="text-right">
                  <div>{formatPrice(t.price, t.symbol)}</div>
                  <div className={t.changePct >= 0 ? 'text-[10px] text-[#089981] dark:text-[#0ECB81]' : 'text-[10px] text-[#F23645] dark:text-[#F6465D]'}>
                    {t.changePct >= 0 ? '+' : ''}{t.changePct.toFixed(2)}%
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Module Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        {[
          { id: 'orderflow' as NavSection, title: 'Order Flow & DOM', desc: lang === 'ru' ? 'Стакан L2, лента, Footprint, Heatmap' : 'L2 DOM, tape, Footprint, Heatmap' },
          { id: 'pine' as NavSection, title: 'Pine Script Studio', desc: lang === 'ru' ? 'Импорт .pine, проверка v5/v6, график' : 'Import .pine, v5/v6 engine' },
          { id: 'backtest' as NavSection, title: lang === 'ru' ? 'Тестер стратегий' : 'Strategy Tester', desc: lang === 'ru' ? 'Grid Search, Walk-Forward, Monte Carlo' : 'Grid, Walk-Forward, Monte Carlo' },
          { id: 'ai' as NavSection, title: lang === 'ru' ? 'AI-анализ рынка' : 'AI Market Analytics', desc: lang === 'ru' ? 'Паттерны, уровни, сценарии, ассистент' : 'Patterns, levels, scenarios, chat' },
        ].map((card) => (
          <button
            key={card.id}
            onClick={() => onNavigate(card.id)}
            className="text-left p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] hover:border-[#2962FF] transition-colors"
          >
            <div className="font-semibold text-slate-900 dark:text-slate-100">{card.title}</div>
            <div className="text-[11px] text-slate-500 mt-1">{card.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );
};
