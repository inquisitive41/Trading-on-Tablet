import React, { useMemo, useState } from 'react';
import { X, Search, Plus, Trash2, Eye, EyeOff } from 'lucide-react';
import type { ActiveIndicator, IndicatorCategory, Language } from '../types/trading';
import { getIndicatorDef, INDICATORS_CATALOG } from '../lib/indicators';

interface IndicatorsModalProps {
  open: boolean;
  onClose: () => void;
  active: ActiveIndicator[];
  onAdd: (id: string) => void;
  onRemove: (instanceId: string) => void;
  onToggle: (instanceId: string) => void;
  onUpdateParam: (instanceId: string, key: string, value: number) => void;
  lang: Language;
}

const CATEGORIES: Array<{ id: IndicatorCategory | 'all'; ru: string; en: string }> = [
  { id: 'all', ru: 'Все', en: 'All' },
  { id: 'trend', ru: 'Тренд', en: 'Trend' },
  { id: 'momentum', ru: 'Моментум', en: 'Momentum' },
  { id: 'oscillators', ru: 'Осцилляторы', en: 'Oscillators' },
  { id: 'volatility', ru: 'Волатильность', en: 'Volatility' },
  { id: 'volume', ru: 'Объём', en: 'Volume' },
  { id: 'smc', ru: 'Smart Money', en: 'Smart Money' },
  { id: 'pivots', ru: 'Пивоты', en: 'Pivots' },
  { id: 'statistical', ru: 'Статистика', en: 'Statistical' },
];

export const IndicatorsModal: React.FC<IndicatorsModalProps> = ({
  open,
  onClose,
  active,
  onAdd,
  onRemove,
  onToggle,
  onUpdateParam,
  lang,
}) => {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<IndicatorCategory | 'all'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return INDICATORS_CATALOG.filter((item) => {
      if (cat !== 'all' && item.category !== cat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.shortName.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [query, cat]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-4xl h-[80vh] max-h-[680px] flex flex-col bg-white dark:bg-[#111620] border border-slate-200 dark:border-[#1F2633] rounded-lg overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-[#1F2633]">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ru' ? 'Библиотека индикаторов' : 'Technical Indicators'}
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {INDICATORS_CATALOG.length} {lang === 'ru' ? 'индикаторов' : 'studies'}
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 flex min-h-0">
          {/* Categories sidebar */}
          <div className="w-44 shrink-0 border-r border-slate-200 dark:border-[#1F2633] p-2 overflow-y-auto space-y-0.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                onClick={() => setCat(c.id)}
                className={`w-full text-left px-3 py-2 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                  cat === c.id
                    ? 'bg-[#2962FF]/12 text-[#2962FF]'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                }`}
              >
                {lang === 'ru' ? c.ru : c.en}
              </button>
            ))}
          </div>

          {/* Search + Catalog */}
          <div className="flex-1 flex flex-col min-w-0">
            <div className="p-3 border-b border-slate-200 dark:border-[#1F2633]">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={lang === 'ru' ? 'Поиск SMA, RSI, Supertrend, SMC, VWAP...' : 'Search SMA, RSI, Supertrend, SMC, VWAP...'}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#2962FF]"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1F2633]/70">
              {filtered.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-[#171D2A]/70 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100">
                      <span className="truncate">{item.name}</span>
                      <span className="text-[11px] font-normal text-slate-400 shrink-0">
                        · {item.placement === 'overlay' ? (lang === 'ru' ? 'на графике' : 'overlay') : (lang === 'ru' ? 'панель' : 'pane')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{item.description}</p>
                  </div>
                  <button
                    onClick={() => onAdd(item.id)}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded border border-slate-200 dark:border-[#1F2633] text-slate-700 dark:text-slate-200 hover:bg-[#2962FF] hover:text-white hover:border-[#2962FF] whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    {lang === 'ru' ? 'Добавить' : 'Add'}
                  </button>
                </div>
              ))}
              {filtered.length === 0 && (
                <div className="p-8 text-center text-xs text-slate-500">
                  {lang === 'ru' ? 'Индикаторы не найдены.' : 'No indicators match your filter.'}
                </div>
              )}
            </div>
          </div>

          {/* Active Indicators panel */}
          <div className="w-60 shrink-0 border-l border-slate-200 dark:border-[#1F2633] flex flex-col bg-slate-50/50 dark:bg-[#0B0E14]/50">
            <div className="px-3 py-2.5 border-b border-slate-200 dark:border-[#1F2633] text-xs font-semibold text-slate-700 dark:text-slate-200">
              {lang === 'ru' ? 'Активные' : 'Active'} ({active.length})
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-2">
              {active.length === 0 && (
                <p className="text-[11px] text-slate-500 p-2">
                  {lang === 'ru' ? 'Добавьте индикатор из списка слева.' : 'Add studies from the catalog.'}
                </p>
              )}
              {active.map((ai) => {
                const def = getIndicatorDef(ai.id);
                return (
                  <div key={ai.instanceId} className="p-2 rounded border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-medium truncate" style={{ color: ai.color }}>
                        {def?.shortName || ai.id}
                      </span>
                      <div className="flex items-center gap-1">
                        <button onClick={() => onToggle(ai.instanceId)} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                          {ai.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        </button>
                        <button onClick={() => onRemove(ai.instanceId)} className="p-1 text-slate-400 hover:text-[#F6465D]">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-1.5 space-y-1">
                      {Object.entries(ai.params).map(([k, val]) => (
                        <div key={k} className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="text-slate-500 font-mono">{k}</span>
                          <input
                            type="number"
                            value={val}
                            step={k === 'step' || k === 'max' ? 0.01 : 1}
                            onChange={(e) => onUpdateParam(ai.instanceId, k, Number(e.target.value))}
                            className="w-16 px-1.5 py-0.5 text-right font-mono tabular-nums rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14] text-slate-800 dark:text-slate-100"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
