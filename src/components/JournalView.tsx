import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Sparkles } from 'lucide-react';
import type { JournalEntry, Language } from '../types/trading';
import { reviewJournalWithAi } from '../lib/api';

interface JournalViewProps {
  lang: Language;
  entries: JournalEntry[];
  setEntries: React.Dispatch<React.SetStateAction<JournalEntry[]>>;
}

export const JournalView: React.FC<JournalViewProps> = ({ lang, entries, setEntries }) => {
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [side, setSide] = useState<'long' | 'short'>('long');
  const [pnl, setPnl] = useState(250);
  const [rMultiple, setRMultiple] = useState(1.8);
  const [setup, setSetup] = useState('BOS + Order Block');
  const [emotion, setEmotion] = useState<JournalEntry['emotion']>('calm');
  const [notes, setNotes] = useState('');
  const [aiReview, setAiReview] = useState('');
  const [reviewing, setReviewing] = useState(false);

  const stats = useMemo(() => {
    const totalPnl = entries.reduce((s, e) => s + e.pnl, 0);
    const wins = entries.filter((e) => e.pnl > 0).length;
    const winRate = entries.length ? (wins / entries.length) * 100 : 0;
    const avgR = entries.length ? entries.reduce((s, e) => s + e.rMultiple, 0) / entries.length : 0;
    return { totalPnl, winRate, avgR };
  }, [entries]);

  const handleAdd = () => {
    const next: JournalEntry = {
      id: `jrn_${Date.now()}`,
      symbol: symbol.trim().toUpperCase(),
      side,
      entryPrice: 0,
      exitPrice: 0,
      qty: 1,
      pnl,
      rMultiple,
      setup: setup.trim() || 'Discretionary',
      emotion,
      rating: 4,
      notes: notes.trim(),
      date: new Date().toISOString().slice(0, 10),
    };
    setEntries((prev) => [next, ...prev]);
    setNotes('');
  };

  const handleAiReview = async () => {
    if (entries.length === 0) return;
    setReviewing(true);
    setAiReview('');
    try {
      const res = await reviewJournalWithAi(entries, lang);
      setAiReview(res.review);
    } catch (err) {
      setAiReview(`Error: ${err instanceof Error ? err.message : 'Review failed'}`);
    } finally {
      setReviewing(false);
    }
  };

  return (
    <div className="p-4 lg:p-6 space-y-5 overflow-y-auto h-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'Торговый журнал и психология сделок' : 'Trading Journal & Performance'}
          </h1>
          <p className="text-xs text-slate-500">
            {lang === 'ru'
              ? 'Фиксация сетапов, эмоций, R-мультипликатора и AI-разбор ошибок.'
              : 'Log setups, discipline state, R-multiples, and run AI performance reviews.'}
          </p>
        </div>
        <button
          onClick={handleAiReview}
          disabled={reviewing || entries.length === 0}
          className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded bg-[#2962FF] text-white hover:bg-[#1e53e5] disabled:opacity-40"
        >
          <Sparkles className="w-3.5 h-3.5" />
          {reviewing ? '...' : lang === 'ru' ? 'AI-разбор журнала' : 'AI Journal Review'}
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-[11px] text-slate-500">Total PnL</div>
          <div className={`mt-1 text-lg font-mono tabular-nums font-semibold ${stats.totalPnl >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'}`}>
            {stats.totalPnl >= 0 ? '+' : ''}${stats.totalPnl.toFixed(2)}
          </div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-[11px] text-slate-500">Win Rate</div>
          <div className="mt-1 text-lg font-mono tabular-nums font-semibold">{stats.winRate.toFixed(1)}%</div>
        </div>
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          <div className="text-[11px] text-slate-500">Avg R-Multiple</div>
          <div className="mt-1 text-lg font-mono tabular-nums font-semibold">{stats.avgR.toFixed(2)}R</div>
        </div>
      </div>

      {aiReview && (
        <div className="p-4 rounded-lg border border-[#2962FF]/40 bg-[#2962FF]/5 text-xs whitespace-pre-wrap leading-relaxed text-slate-800 dark:text-slate-200">
          {aiReview}
        </div>
      )}

      {/* Add entry */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] grid grid-cols-2 md:grid-cols-6 gap-2.5 items-end text-xs">
        <label className="space-y-1"><span className="text-slate-500">Symbol</span><input value={symbol} onChange={(e) => setSymbol(e.target.value)} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" /></label>
        <label className="space-y-1"><span className="text-slate-500">Side</span><select value={side} onChange={(e) => setSide(e.target.value as 'long' | 'short')} className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]"><option value="long">Long</option><option value="short">Short</option></select></label>
        <label className="space-y-1"><span className="text-slate-500">PnL $</span><input type="number" value={pnl} onChange={(e) => setPnl(Number(e.target.value))} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" /></label>
        <label className="space-y-1"><span className="text-slate-500">R-Mult</span><input type="number" step={0.1} value={rMultiple} onChange={(e) => setRMultiple(Number(e.target.value))} className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" /></label>
        <label className="space-y-1"><span className="text-slate-500">Setup</span><input value={setup} onChange={(e) => setSetup(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" /></label>
        <label className="space-y-1"><span className="text-slate-500">Emotion</span><select value={emotion} onChange={(e) => setEmotion(e.target.value as JournalEntry['emotion'])} className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]"><option value="calm">Calm</option><option value="confident">Confident</option><option value="fomo">FOMO</option><option value="hesitant">Hesitant</option><option value="revenge">Revenge</option></select></label>
        <div className="col-span-2 md:col-span-5">
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={lang === 'ru' ? 'Комментарий к сделке (почему вошли, что улучшить)...' : 'Trade notes (thesis, execution, lesson)...'} className="w-full px-3 py-1.5 rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
        </div>
        <button onClick={handleAdd} className="flex items-center justify-center gap-1 py-1.5 px-3 rounded bg-[#2962FF] text-white font-semibold hover:bg-[#1e53e5]">
          <Plus className="w-3.5 h-3.5" />
          {lang === 'ru' ? 'Записать' : 'Log Trade'}
        </button>
      </div>

      {/* Table */}
      <div className="rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-[#0B0E14] text-slate-500 border-b border-slate-200 dark:border-[#1F2633]">
            <tr>
              <th className="px-4 py-2 text-left">Date</th>
              <th className="px-3 py-2 text-left">Symbol</th>
              <th className="px-3 py-2 text-left">Side</th>
              <th className="px-3 py-2 text-left">Setup</th>
              <th className="px-3 py-2 text-left">Emotion</th>
              <th className="px-3 py-2 text-right">PnL $</th>
              <th className="px-3 py-2 text-right">R</th>
              <th className="px-3 py-2 text-right" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1F2633]/60 font-mono tabular-nums">
            {entries.map((e) => (
              <tr key={e.id}>
                <td className="px-4 py-2 text-slate-500">{e.date}</td>
                <td className="px-3 py-2 font-semibold">{e.symbol}</td>
                <td className={e.side === 'long' ? 'px-3 py-2 text-[#0ECB81]' : 'px-3 py-2 text-[#F6465D]'}>{e.side.toUpperCase()}</td>
                <td className="px-3 py-2 font-sans">{e.setup}</td>
                <td className="px-3 py-2 font-sans text-slate-500">{e.emotion}</td>
                <td className={`px-3 py-2 text-right font-semibold ${e.pnl >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'}`}>
                  {e.pnl >= 0 ? '+' : ''}${e.pnl.toFixed(2)}
                </td>
                <td className="px-3 py-2 text-right">{e.rMultiple.toFixed(2)}R</td>
                <td className="px-3 py-2 text-right">
                  <button onClick={() => setEntries((prev) => prev.filter((x) => x.id !== e.id))} className="text-slate-400 hover:text-[#F6465D]">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
            {entries.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-8 text-center font-sans text-slate-500">{lang === 'ru' ? 'Записей пока нет.' : 'No journal entries yet.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
