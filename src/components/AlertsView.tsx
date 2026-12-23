import React, { useState } from 'react';
import { Bell, Plus, Trash2, Volume2 } from 'lucide-react';
import type { AlertRule, Language, TickerItem } from '../types/trading';
import { formatPrice, SYMBOLS } from '../lib/symbols';

interface AlertsViewProps {
  lang: Language;
  alerts: AlertRule[];
  setAlerts: React.Dispatch<React.SetStateAction<AlertRule[]>>;
  tickers: TickerItem[];
}

export const AlertsView: React.FC<AlertsViewProps> = ({ lang, alerts, setAlerts, tickers }) => {
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [category, setCategory] = useState<AlertRule['category']>('price');
  const [condition, setCondition] = useState<AlertRule['condition']>('above');
  const [target, setTarget] = useState(100000);
  const [channel, setChannel] = useState<AlertRule['channel']>('sound');
  const [note, setNote] = useState('');

  const handleAdd = () => {
    const next: AlertRule = {
      id: `alt_${Date.now()}`,
      symbol,
      category,
      condition,
      targetValue: target,
      note: note.trim() || `${symbol} ${condition} ${target}`,
      channel,
      active: true,
      triggered: false,
    };
    setAlerts((prev) => [next, ...prev]);
    setNote('');
  };

  const playTestChime = () => {
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 660;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
    } catch {
      // Ignore if audio context blocked
    }
  };

  return (
    <div className="p-4 lg:p-6 space-y-5 overflow-y-auto h-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'Система алертов и уведомлений' : 'Alerts & Notifications'}
          </h1>
          <p className="text-xs text-slate-500">
            {lang === 'ru'
              ? 'Условия цены, индикаторов, объёма, Order Flow, стратегий и риска с проверкой по живым тикам.'
              : 'Price, indicator, volume, order flow, strategy & risk alerts evaluated against live incoming prices.'}
          </p>
        </div>
        <button
          onClick={playTestChime}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-slate-200 dark:border-[#1F2633] hover:bg-slate-100 dark:hover:bg-[#171D2A]"
        >
          <Volume2 className="w-3.5 h-3.5" />
          {lang === 'ru' ? 'Проверить звук' : 'Test Chime'}
        </button>
      </div>

      {/* Create Alert */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] grid grid-cols-2 md:grid-cols-6 gap-2.5 items-end text-xs">
        <label className="space-y-1">
          <span className="text-slate-500">Symbol</span>
          <select value={symbol} onChange={(e) => setSymbol(e.target.value)} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]">
            {SYMBOLS.slice(0, 20).map((s) => <option key={s.symbol}>{s.symbol}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value as AlertRule['category'])} className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]">
            <option value="price">Price</option>
            <option value="indicator">Indicator</option>
            <option value="volume">Volume</option>
            <option value="orderflow">Order Flow</option>
            <option value="strategy">Strategy</option>
            <option value="risk">Risk</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">Condition</span>
          <select value={condition} onChange={(e) => setCondition(e.target.value as AlertRule['condition'])} className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]">
            <option value="above">Above (&gt;)</option>
            <option value="below">Below (&lt;)</option>
            <option value="cross_up">Cross Up</option>
            <option value="cross_down">Cross Down</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">Target</span>
          <input type="number" value={target} onChange={(e) => setTarget(Number(e.target.value))} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
        </label>
        <label className="space-y-1">
          <span className="text-slate-500">Channel</span>
          <select value={channel} onChange={(e) => setChannel(e.target.value as AlertRule['channel'])} className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]">
            <option value="sound">Sound</option>
            <option value="inapp">In-App</option>
            <option value="push">Push</option>
            <option value="telegram">Telegram API</option>
            <option value="webhook">Webhook</option>
          </select>
        </label>
        <button onClick={handleAdd} className="flex items-center justify-center gap-1.5 py-1.5 px-3 rounded bg-[#2962FF] text-white font-semibold hover:bg-[#1e53e5]">
          <Plus className="w-3.5 h-3.5" />
          {lang === 'ru' ? 'Создать' : 'Add Alert'}
        </button>
      </div>

      {/* Rules list */}
      <div className="rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] divide-y divide-slate-100 dark:divide-[#1F2633]/60">
        {alerts.map((a) => {
          const live = tickers.find((t) => t.symbol === a.symbol)?.price;
          return (
            <div key={a.id} className="flex items-center justify-between gap-3 p-4 text-xs">
              <div className="flex items-center gap-3">
                <Bell className={`w-4 h-4 ${a.triggered ? 'text-[#F59E0B]' : 'text-slate-400'}`} />
                <div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {a.symbol} {a.condition} {formatPrice(a.targetValue, a.symbol)}
                    <span className="ml-2 font-normal text-slate-500">· {a.category} · {a.channel}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {a.note} {live ? `· live ${formatPrice(live, a.symbol)}` : ''}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className={`font-mono text-[11px] font-semibold ${a.triggered ? 'text-[#F59E0B]' : 'text-[#0ECB81]'}`}>
                  {a.triggered ? 'Triggered' : 'Armed'}
                </span>
                <button
                  onClick={() => setAlerts((prev) => prev.filter((x) => x.id !== a.id))}
                  className="text-slate-400 hover:text-[#F6465D]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
        {alerts.length === 0 && (
          <div className="p-8 text-center text-xs text-slate-500">
            {lang === 'ru' ? 'Нет активных алертов.' : 'No alert rules configured.'}
          </div>
        )}
      </div>
    </div>
  );
};
