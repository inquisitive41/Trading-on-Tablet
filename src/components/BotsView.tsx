import React, { useState } from 'react';
import { Play, Pause, Square, ShieldAlert, Plus, Trash2 } from 'lucide-react';
import type { Language, RiskGuardrails, TickerItem, TradingBot } from '../types/trading';
import { BUILTIN_STRATEGIES } from '../lib/backtester';
import { formatPrice } from '../lib/symbols';

interface BotsViewProps {
  lang: Language;
  bots: TradingBot[];
  setBots: React.Dispatch<React.SetStateAction<TradingBot[]>>;
  risk: RiskGuardrails;
  setRisk: React.Dispatch<React.SetStateAction<RiskGuardrails>>;
  tickers: TickerItem[];
}

export const BotsView: React.FC<BotsViewProps> = ({ lang, bots, setBots, risk, setRisk, tickers }) => {
  const [name, setName] = useState('BTC Trend Alpha');
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [strategyId, setStrategyId] = useState('ema_cross');
  const [allocation, setAllocation] = useState(2000);
  const [orderType, setOrderType] = useState<TradingBot['orderType']>('bracket');
  const [sl, setSl] = useState(2);
  const [tp, setTp] = useState(4);

  const handleAddBot = () => {
    const next: TradingBot = {
      id: `bot_${Date.now()}`,
      name: name.trim() || `${symbol} Bot`,
      symbol,
      interval: '15m',
      strategyId,
      status: risk.emergencyStop ? 'stopped' : 'running',
      mode: 'paper',
      allocationUsd: allocation,
      leverage: 1,
      stopLossPct: sl,
      takeProfitPct: tp,
      orderType,
      trailingStop: true,
      lastSignal: lang === 'ru' ? 'Ожидание сигнала' : 'Awaiting signal',
      realizedPnl: 0,
      tradesCount: 0,
      createdAt: Date.now(),
    };
    setBots((prev) => [next, ...prev]);
  };

  return (
    <div className="p-4 lg:p-6 space-y-5 overflow-y-auto h-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'Движок автоматизированной торговли и риск-контроль' : 'Automated Trading Bots & Risk Engine'}
          </h1>
          <p className="text-xs text-slate-500">
            {lang === 'ru'
              ? 'Paper-режим исполнения сигналов по живым котировкам. Реальные брокерские ордера не отправляются без подключения API.'
              : 'Paper simulation bot engine running against live market ticks. No live brokerage orders execute without explicit broker auth.'}
          </p>
        </div>
        <button
          onClick={() => {
            const nextStop = !risk.emergencyStop;
            setRisk({ ...risk, emergencyStop: nextStop });
            if (nextStop) {
              setBots((prev) => prev.map((b) => ({ ...b, status: 'stopped' })));
            }
          }}
          className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded transition-colors ${
            risk.emergencyStop
              ? 'bg-[#F6465D] text-white'
              : 'border border-[#F6465D] text-[#F6465D] hover:bg-[#F6465D]/10'
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          {risk.emergencyStop
            ? lang === 'ru'
              ? 'АВАРИЙНЫЙ СТОП АКТИВЕН — СНЯТЬ'
              : 'EMERGENCY STOP ACTIVE — RESUME'
            : lang === 'ru'
              ? 'Global Emergency Stop'
              : 'Global Emergency Stop'}
        </button>
      </div>

      {/* Risk Guardrails */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] space-y-3">
        <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          {lang === 'ru' ? 'Защитные лимиты риска' : 'Global Risk Guardrails'}
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-slate-500">Max Daily Loss $</span>
            <input type="number" value={risk.maxDailyLossUsd} onChange={(e) => setRisk({ ...risk, maxDailyLossUsd: Number(e.target.value) })} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
          </label>
          <label className="space-y-1">
            <span className="text-slate-500">Max Drawdown %</span>
            <input type="number" value={risk.maxDrawdownPct} onChange={(e) => setRisk({ ...risk, maxDrawdownPct: Number(e.target.value) })} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
          </label>
          <label className="space-y-1">
            <span className="text-slate-500">Max Position $</span>
            <input type="number" value={risk.maxPositionSizeUsd} onChange={(e) => setRisk({ ...risk, maxPositionSizeUsd: Number(e.target.value) })} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
          </label>
          <label className="space-y-1">
            <span className="text-slate-500">Max Open Pos.</span>
            <input type="number" value={risk.maxOpenPositions} onChange={(e) => setRisk({ ...risk, maxOpenPositions: Number(e.target.value) })} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
          </label>
          <label className="space-y-1">
            <span className="text-slate-500">Session Start UTC</span>
            <input type="time" value={risk.sessionStartUtc} onChange={(e) => setRisk({ ...risk, sessionStartUtc: e.target.value })} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
          </label>
          <label className="space-y-1">
            <span className="text-slate-500">Session End UTC</span>
            <input type="time" value={risk.sessionEndUtc} onChange={(e) => setRisk({ ...risk, sessionEndUtc: e.target.value })} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
          </label>
        </div>
      </div>

      {/* Create Bot Form */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-2.5 items-end text-xs">
        <label className="space-y-1 col-span-2 lg:col-span-2">
          <span className="text-slate-500">{lang === 'ru' ? 'Название бота' : 'Bot Name'}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">Symbol</span>
          <select value={symbol} onChange={(e) => setSymbol(e.target.value)} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]">
            {['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'EURUSD', 'AAPL'].map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">Strategy</span>
          <select value={strategyId} onChange={(e) => setStrategyId(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]">
            {BUILTIN_STRATEGIES.map((s) => <option key={s.id} value={s.id}>{s.id}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">Order</span>
          <select value={orderType} onChange={(e) => setOrderType(e.target.value as TradingBot['orderType'])} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]">
            <option value="market">Market</option>
            <option value="limit">Limit</option>
            <option value="oco">OCO</option>
            <option value="bracket">Bracket</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">USD</span>
          <input type="number" value={allocation} onChange={(e) => setAllocation(Number(e.target.value))} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">SL/TP %</span>
          <div className="flex gap-1">
            <input type="number" value={sl} onChange={(e) => setSl(Number(e.target.value))} className="w-full px-1 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
            <input type="number" value={tp} onChange={(e) => setTp(Number(e.target.value))} className="w-full px-1 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
          </div>
        </label>
        <button
          onClick={handleAddBot}
          className="flex items-center justify-center gap-1 py-1.5 px-3 rounded bg-[#2962FF] text-white font-semibold hover:bg-[#1e53e5]"
        >
          <Plus className="w-3.5 h-3.5" />
          {lang === 'ru' ? 'Создать' : 'Create'}
        </button>
      </div>

      {/* Active Bots Table */}
      <div className="rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-[#0B0E14] text-slate-500 border-b border-slate-200 dark:border-[#1F2633]">
            <tr>
              <th className="px-4 py-2.5 text-left">{lang === 'ru' ? 'Бот' : 'Bot'}</th>
              <th className="px-3 py-2.5 text-left">Symbol / Live</th>
              <th className="px-3 py-2.5 text-left">Order</th>
              <th className="px-3 py-2.5 text-right">Allocation</th>
              <th className="px-3 py-2.5 text-right">SL / TP</th>
              <th className="px-3 py-2.5 text-left">{lang === 'ru' ? 'Статус' : 'Status'}</th>
              <th className="px-3 py-2.5 text-right">{lang === 'ru' ? 'Управление' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1F2633]/60">
            {bots.map((b) => {
              const livePrice = tickers.find((t) => t.symbol === b.symbol)?.price;
              return (
                <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-[#171D2A]/50">
                  <td className="px-4 py-2.5">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{b.name}</div>
                    <div className="text-[10px] text-slate-500 font-mono">{b.strategyId} · {b.mode}</div>
                  </td>
                  <td className="px-3 py-2.5 font-mono">
                    <div>{b.symbol}</div>
                    <div className="text-[10px] text-slate-500">{livePrice ? formatPrice(livePrice, b.symbol) : '—'}</div>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-500">{b.orderType.toUpperCase()}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">${b.allocationUsd.toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{b.stopLossPct}% / {b.takeProfitPct}%</td>
                  <td className={`px-3 py-2.5 font-mono font-semibold ${b.status === 'running' ? 'text-[#0ECB81]' : b.status === 'paused' ? 'text-[#F59E0B]' : 'text-[#F6465D]'}`}>
                    {b.status}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        disabled={risk.emergencyStop}
                        onClick={() => setBots((prev) => prev.map((x) => (x.id === b.id ? { ...x, status: 'running' } : x)))}
                        className="p-1.5 rounded hover:bg-[#0ECB81]/15 text-[#0ECB81] disabled:opacity-30"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setBots((prev) => prev.map((x) => (x.id === b.id ? { ...x, status: 'paused' } : x)))}
                        className="p-1.5 rounded hover:bg-[#F59E0B]/15 text-[#F59E0B]"
                      >
                        <Pause className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setBots((prev) => prev.map((x) => (x.id === b.id ? { ...x, status: 'stopped' } : x)))}
                        className="p-1.5 rounded hover:bg-[#F6465D]/15 text-[#F6465D]"
                      >
                        <Square className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setBots((prev) => prev.filter((x) => x.id !== b.id))}
                        className="p-1.5 rounded text-slate-400 hover:text-[#F6465D]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {bots.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  {lang === 'ru' ? 'Нет созданных торговых ботов. Добавьте первого выше.' : 'No trading bots yet. Create one above.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
