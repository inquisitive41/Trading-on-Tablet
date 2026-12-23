import React, { useEffect, useState } from 'react';
import { RefreshCw, ExternalLink } from 'lucide-react';
import type { Language, NewsItem } from '../types/trading';
import { fetchNews } from '../lib/api';

const MACRO_SCHEDULE = [
  { date: 'Weekly · Wed', region: 'US', event: 'EIA Crude Oil Inventories', impact: 'Medium', source: 'EIA Open Data' },
  { date: 'Weekly · Thu', region: 'US', event: 'Initial Jobless Claims', impact: 'Medium', source: 'DOL FRED' },
  { date: 'Monthly · 1st Fri', region: 'US', event: 'Non-Farm Payrolls (NFP)', impact: 'High', source: 'BLS' },
  { date: 'Monthly · Mid', region: 'US', event: 'CPI Inflation Report', impact: 'High', source: 'BLS' },
  { date: 'Every 6 Weeks', region: 'US', event: 'FOMC Rate Decision', impact: 'High', source: 'Federal Reserve' },
  { date: 'Every 6 Weeks', region: 'EU', event: 'ECB Monetary Policy Statement', impact: 'High', source: 'ECB' },
  { date: 'Quarterly', region: 'US', event: 'Corporate Earnings Season', impact: 'High', source: 'FMP / Polygon Connector' },
];

export const CalendarNewsView: React.FC<{ lang: Language }> = ({ lang }) => {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [source, setSource] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchNews();
      setNews(res.items || []);
      setSource(res.source);
      setMessage(res.message || '');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="p-4 lg:p-6 space-y-6 overflow-y-auto h-full">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'Финансовые новости и экономический календарь' : 'Financial News & Economic Calendar'}
          </h1>
          <p className="text-xs text-slate-500">
            {lang === 'ru'
              ? 'Живая лента новостей через открытый API и расписание ключевых макроэкономических событий.'
              : 'Live market news feed and recurring macroeconomic release schedule.'}
          </p>
        </div>
        <button
          onClick={load}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-slate-200 dark:border-[#1F2633] hover:bg-slate-100 dark:hover:bg-[#171D2A]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {lang === 'ru' ? 'Обновить' : 'Refresh'}
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* News Feed */}
        <div className="xl:col-span-7 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#1F2633] flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900 dark:text-slate-100">{lang === 'ru' ? 'Лента новостей' : 'Market News Feed'}</span>
            <span className="text-[11px] text-slate-500 font-mono">{source || '—'}</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-[#1F2633]/60 max-h-[540px] overflow-y-auto">
            {news.map((item) => (
              <div key={item.id} className="p-4 hover:bg-slate-50 dark:hover:bg-[#171D2A]/50 transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">{item.title}</div>
                  {item.url && (
                    <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-[#2962FF] shrink-0">
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-slate-500 line-clamp-2">{item.summary}</p>
                <div className="mt-1.5 text-[10px] font-mono text-slate-400">
                  {item.source} · {new Date(item.publishedAt).toLocaleString('ru-RU')}
                </div>
              </div>
            ))}
            {!loading && news.length === 0 && (
              <div className="p-6 text-xs text-slate-500">
                {message || (lang === 'ru' ? 'Лента новостей недоступна. Подключите Alpha Vantage / FMP в Настройках.' : 'News feed unavailable. Configure Alpha Vantage / FMP in Settings.')}
              </div>
            )}
          </div>
        </div>

        {/* Economic Calendar */}
        <div className="xl:col-span-5 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#1F2633] text-xs font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'Макроэкономический календарь' : 'Macro Release Schedule'}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-[#1F2633]/60 text-xs">
            {MACRO_SCHEDULE.map((ev, i) => (
              <div key={i} className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{ev.event}</div>
                  <div className="text-[11px] text-slate-500">{ev.region} · {ev.date} · {ev.source}</div>
                </div>
                <span className={`font-mono text-[10px] font-semibold ${ev.impact === 'High' ? 'text-[#F6465D]' : 'text-[#F59E0B]'}`}>
                  {ev.impact}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
