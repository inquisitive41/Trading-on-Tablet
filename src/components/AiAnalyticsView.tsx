import React, { useMemo, useState } from 'react';
import { Sparkles, Send, ShieldCheck, Globe, Settings2 } from 'lucide-react';
import type {
  AIAnalysisResult,
  AIConnectionConfig,
  AIDataFeedKey,
  BacktestResult,
  Language,
  NewsItem,
  TickerItem,
} from '../types/trading';
import {
  fetchDerivatives,
  fetchKlines,
  fetchNews,
  fetchOrderBook,
  fetchTickers,
  runAiAnalysis,
  sendAiChat,
} from '../lib/api';
import { atr, ema, macd, rsi } from '../lib/indicators';
import { formatPrice, getSymbolInfo, SYMBOLS } from '../lib/symbols';

interface AiAnalyticsViewProps {
  lang: Language;
  symbol: string;
  lastBacktest?: BacktestResult | null;
  aiConfig: AIConnectionConfig;
  onOpenSettings: () => void;
}

const METALS_SET = new Set(['XAUUSD', 'XAGUSD', 'COPPER', 'PLATINUM', 'PALLADIUM', 'GLD', 'SLV', 'GDX']);
const ENERGY_SET = new Set(['USOIL', 'BRENT', 'NGAS']);

const CROSS_MARKET_REPRESENTATIVES: Record<'metals' | 'stocks' | 'indices' | 'commodities' | 'bonds' | 'forex' | 'crypto', string[]> = {
  metals: ['XAUUSD', 'XAGUSD', 'COPPER', 'PLATINUM', 'PALLADIUM', 'GDX'],
  stocks: ['AAPL', 'NVDA', 'MSFT', 'SPY', 'QQQ', 'JPM'],
  indices: ['SPX', 'NDX', 'VIX', 'DXY'],
  commodities: ['USOIL', 'BRENT', 'NGAS'],
  bonds: ['US10Y'],
  forex: ['EURUSD', 'USDJPY', 'GBPUSD'],
  crypto: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
};

const FEED_LABELS: Record<AIDataFeedKey, { ru: string; en: string }> = {
  metals: { ru: 'Металлы', en: 'Metals' },
  stocks: { ru: 'Акции', en: 'Stocks' },
  indices: { ru: 'Индексы', en: 'Indices' },
  commodities: { ru: 'Сырьё', en: 'Energy' },
  bonds: { ru: 'Облигации', en: 'Bonds' },
  forex: { ru: 'Forex', en: 'Forex' },
  crypto: { ru: 'Крипто', en: 'Crypto' },
  ohlcv: { ru: 'OHLCV', en: 'OHLCV' },
  orderflow: { ru: 'L2/DOM', en: 'L2/DOM' },
  backtest: { ru: 'Бэктест', en: 'Backtest' },
  news: { ru: 'Новости', en: 'News' },
  macro: { ru: 'Макро', en: 'Macro' },
};

export const AiAnalyticsView: React.FC<AiAnalyticsViewProps> = ({
  lang,
  symbol,
  lastBacktest,
  aiConfig,
  onOpenSettings,
}) => {
  const [targetSym, setTargetSym] = useState(symbol || 'XAUUSD');
  const [interval, setIntervalVal] = useState('1h');
  const [analyzing, setAnalyzing] = useState<'single' | 'macro' | null>(null);
  const [analysis, setAnalysis] = useState<AIAnalysisResult | null>(null);
  const [analysisTitle, setAnalysisTitle] = useState('');
  const [error, setError] = useState('');

  const [crossSnap, setCrossSnap] = useState<TickerItem[]>([]);
  const [newsSnap, setNewsSnap] = useState<NewsItem[]>([]);

  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([]);
  const [draft, setDraft] = useState('');
  const [chatLoading, setChatLoading] = useState(false);

  const groupedSymbols = useMemo(() => {
    const metals = SYMBOLS.filter((s) => METALS_SET.has(s.symbol));
    const energy = SYMBOLS.filter((s) => ENERGY_SET.has(s.symbol));
    const stocks = SYMBOLS.filter((s) => s.assetClass === 'stocks' && !METALS_SET.has(s.symbol));
    const indices = SYMBOLS.filter((s) => s.assetClass === 'indices');
    const bonds = SYMBOLS.filter((s) => s.assetClass === 'bonds');
    const forex = SYMBOLS.filter((s) => s.assetClass === 'forex');
    const crypto = SYMBOLS.filter((s) => s.assetClass === 'crypto');
    return [
      { label: lang === 'ru' ? 'Золото и металлы' : 'Gold & Metals', items: metals },
      { label: lang === 'ru' ? 'Сырьё и энергетика' : 'Energy & Commodities', items: energy },
      { label: lang === 'ru' ? 'Акции и ETF' : 'Stocks & ETFs', items: stocks },
      { label: lang === 'ru' ? 'Индексы и VIX/DXY' : 'Indices & VIX/DXY', items: indices },
      { label: lang === 'ru' ? 'Облигации' : 'Bonds', items: bonds },
      { label: lang === 'ru' ? 'Forex' : 'Forex', items: forex },
      { label: lang === 'ru' ? 'Крипто' : 'Crypto', items: crypto },
    ];
  }, [lang]);

  const enabledFeedKeys = useMemo(
    () => (Object.keys(aiConfig.feeds) as AIDataFeedKey[]).filter((k) => aiConfig.feeds[k]),
    [aiConfig.feeds]
  );

  const buildCrossMarketSnapshot = async (forceAll: boolean) => {
    const syms: string[] = [];
    const groups: Array<'metals' | 'stocks' | 'indices' | 'commodities' | 'bonds' | 'forex' | 'crypto'> = [
      'metals',
      'stocks',
      'indices',
      'commodities',
      'bonds',
      'forex',
      'crypto',
    ];
    for (const g of groups) {
      if (forceAll || aiConfig.feeds[g]) {
        syms.push(...CROSS_MARKET_REPRESENTATIVES[g]);
      }
    }
    const uniqueSyms = Array.from(new Set(syms));
    if (uniqueSyms.length === 0) return [] as TickerItem[];
    try {
      const items = await fetchTickers(uniqueSyms);
      setCrossSnap(items);
      return items;
    } catch {
      return crossSnap;
    }
  };

  const loadNewsIfEnabled = async (force = false) => {
    if (!force && !aiConfig.feeds.news) return [] as NewsItem[];
    try {
      const res = await fetchNews('ALL');
      const top = (res.items || []).slice(0, 8);
      setNewsSnap(top);
      return top;
    } catch {
      return newsSnap;
    }
  };

  const handleAnalyze = async (mode: 'single' | 'macro') => {
    setAnalyzing(mode);
    setError('');
    try {
      const shouldFetchCross = mode === 'macro' || aiConfig.autoCrossAsset || aiConfig.feeds.macro;
      const [tickersData, newsData] = await Promise.all([
        shouldFetchCross ? buildCrossMarketSnapshot(mode === 'macro') : Promise.resolve([] as TickerItem[]),
        loadNewsIfEnabled(mode === 'macro'),
      ]);

      const crossPayload = tickersData.map((t) => {
        const info = getSymbolInfo(t.symbol);
        return {
          symbol: t.symbol,
          name: info.name,
          assetClass: METALS_SET.has(t.symbol) ? 'metals' : info.assetClass,
          price: t.price,
          changePct: Number(t.changePct.toFixed(2)),
          high24h: t.high24h,
          low24h: t.low24h,
          source: t.source,
        };
      });

      const newsPayload = newsData.map((n) => ({
        title: n.title,
        source: n.source,
        categories: n.categories,
      }));

      if (mode === 'macro') {
        const res = await runAiAnalysis({
          mode: 'macro',
          symbol: 'MULTI_ASSET',
          assetClass: 'macro',
          interval,
          lang,
          candlesSummary: {
            mode: 'Cross-asset macro snapshot across metals, stocks, indices, energy, bonds, FX & crypto',
            assetsLoaded: crossPayload.length,
          },
          indicators: {},
          crossMarket: crossPayload,
          newsHeadlines: newsPayload,
          backtest: aiConfig.feeds.backtest && lastBacktest ? lastBacktest.metrics : undefined,
          enabledFeeds: enabledFeedKeys,
        });
        setAnalysis(res.analysis);
        setAnalysisTitle(lang === 'ru' ? 'Мультирыночный макро-обзор' : 'Multi-Asset Macro Brief');
        return;
      }

      const info = getSymbolInfo(targetSym);
      const isCrypto = info.assetClass === 'crypto';
      let candlesSummary: Record<string, unknown> = {};
      let indicatorsPayload: Record<string, unknown> = {};

      if (aiConfig.feeds.ohlcv) {
        const k = await fetchKlines(targetSym, interval, 120);
        const bars = k.bars;
        const closes = bars.map((b) => b.close);
        const last = bars[bars.length - 1];
        const first = bars[0];
        const hi = Math.max(...bars.map((b) => b.high));
        const lo = Math.min(...bars.map((b) => b.low));

        const r14 = rsi(closes, 14);
        const e20 = ema(closes, 20);
        const e50 = ema(closes, 50);
        const a14 = atr(bars, 14);
        const m = macd(closes, 12, 26, 9);

        candlesSummary = {
          source: k.source,
          barsCount: bars.length,
          lastClose: last.close,
          periodHigh: hi,
          periodLow: lo,
          changePct: first.close ? ((last.close - first.close) / first.close) * 100 : 0,
        };
        indicatorsPayload = {
          rsi14: r14[r14.length - 1],
          ema20: e20[e20.length - 1],
          ema50: e50[e50.length - 1],
          atr14: a14[a14.length - 1],
          macdHist: m.hist[m.hist.length - 1],
        };
      }

      let depthSnap: Record<string, unknown> | undefined;
      if (aiConfig.feeds.orderflow) {
        try {
          const d = await fetchOrderBook(targetSym, 15);
          depthSnap = {
            spread: d.spread,
            imbalancePct: d.imbalance,
            bidVolume: d.bidVolume,
            askVolume: d.askVolume,
            source: d.source,
          };
        } catch {
          depthSnap = { note: 'L2 order book unavailable for this asset class/venue' };
        }
      }

      let derivSnap: Record<string, unknown> | undefined;
      if (isCrypto && aiConfig.feeds.crypto) {
        try {
          const dv = await fetchDerivatives(targetSym);
          if (dv.available) {
            derivSnap = {
              fundingRate: dv.fundingRate,
              openInterest: dv.openInterest,
              markPrice: dv.markPrice,
              source: dv.source,
            };
          }
        } catch {
          derivSnap = undefined;
        }
      }

      const res = await runAiAnalysis({
        mode: 'single',
        symbol: targetSym,
        assetClass: METALS_SET.has(targetSym) ? 'metals' : info.assetClass,
        interval,
        lang,
        candlesSummary,
        indicators: indicatorsPayload,
        orderFlow: depthSnap,
        derivatives: derivSnap,
        backtest: aiConfig.feeds.backtest && lastBacktest ? lastBacktest.metrics : undefined,
        crossMarket: crossPayload,
        newsHeadlines: newsPayload,
        enabledFeeds: enabledFeedKeys,
      });
      setAnalysis(res.analysis);
      setAnalysisTitle(`${targetSym} · ${interval}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Analysis error');
    } finally {
      setAnalyzing(null);
    }
  };

  const handleSend = async () => {
    const text = draft.trim();
    if (!text || chatLoading) return;
    const nextMsgs = [...messages, { role: 'user' as const, content: text }];
    setMessages(nextMsgs);
    setDraft('');
    setChatLoading(true);
    try {
      let liveCross = crossSnap;
      if (liveCross.length === 0 && aiConfig.autoCrossAsset) {
        liveCross = await buildCrossMarketSnapshot(false);
      }
      let liveNews = newsSnap;
      if (liveNews.length === 0 && aiConfig.feeds.news) {
        liveNews = await loadNewsIfEnabled(false);
      }

      const res = await sendAiChat({
        messages: nextMsgs,
        context: {
          activeSymbol: targetSym,
          activeAssetClass: getSymbolInfo(targetSym).assetClass,
          interval,
          enabledFeeds: enabledFeedKeys,
          latestAnalysis: analysis?.summary,
          crossMarketSnapshot: liveCross.map((t) => ({
            symbol: t.symbol,
            price: t.price,
            changePct: Number(t.changePct.toFixed(2)),
          })),
          newsHeadlines: liveNews.slice(0, 6).map((n) => ({ title: n.title, source: n.source })),
        },
        lang,
      });
      setMessages([...nextMsgs, { role: 'assistant', content: res.reply }]);
    } catch (err) {
      setMessages([
        ...nextMsgs,
        { role: 'assistant', content: `Error: ${err instanceof Error ? err.message : 'Request failed'}` },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const quickPrompts =
    lang === 'ru'
      ? [
          'Как DXY и US10Y влияют на золото и серебро?',
          'Сравни металлы: золото, медь, платина, палладий',
          'Обзор акций AAPL, NVDA, MSFT и SPX',
        ]
      : [
          'How do DXY & US10Y impact Gold and Silver?',
          'Compare metals: Gold, Copper, Platinum, Palladium',
          'Summary of AAPL, NVDA, MSFT & SPX',
        ];

  return (
    <div className="p-4 lg:p-6 space-y-4 overflow-y-auto h-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'AI-аналитика всех рынков и торговый ассистент' : 'Multi-Asset AI Analytics & Assistant'}
          </h1>
          <p className="text-xs text-slate-500">
            {lang === 'ru'
              ? 'Золото, серебро, медь, платина, палладий, акции, ETF, индексы, нефть, газ, US10Y, Forex, крипто, свечи OHLCV, стакан L2 и новости.'
              : 'Covers gold, metals, stocks, ETFs, indices, energy, bonds, FX, crypto, OHLCV indicators, L2 order flow, backtests, and news.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={targetSym}
            onChange={(e) => setTargetSym(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] max-w-[220px]"
          >
            {groupedSymbols.map((grp) => (
              <optgroup key={grp.label} label={grp.label}>
                {grp.items.map((s) => (
                  <option key={s.symbol} value={s.symbol}>
                    {s.symbol} — {s.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <select
            value={interval}
            onChange={(e) => setIntervalVal(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]"
          >
            {['15m', '1h', '4h', '1d'].map((tf) => (
              <option key={tf} value={tf}>{tf}</option>
            ))}
          </select>
          <button
            onClick={() => handleAnalyze('single')}
            disabled={analyzing !== null}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded bg-[#2962FF] text-white hover:bg-[#1e53e5] disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {analyzing === 'single'
              ? lang === 'ru'
                ? 'Анализ...'
                : 'Analyzing...'
              : lang === 'ru'
              ? 'Анализ актива'
              : 'Analyze Asset'}
          </button>
          <button
            onClick={() => handleAnalyze('macro')}
            disabled={analyzing !== null}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] text-slate-900 dark:text-slate-100 hover:border-[#2962FF] disabled:opacity-50 whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5 text-[#2962FF]" />
            {analyzing === 'macro'
              ? lang === 'ru'
                ? 'Сбор рынков...'
                : 'Scanning...'
              : lang === 'ru'
              ? 'Мультирыночный обзор'
              : 'Macro Brief'}
          </button>
        </div>
      </div>

      {/* Active Feeds & Settings Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5 text-slate-500 min-w-0">
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            {lang === 'ru' ? 'Подключённые API-потоки:' : 'Active API feeds:'}
          </span>
          <span className="font-mono text-slate-600 dark:text-slate-400">
            {enabledFeedKeys.length > 0
              ? enabledFeedKeys.map((k) => FEED_LABELS[k][lang]).join(' · ')
              : lang === 'ru'
              ? 'не выбраны'
              : 'none enabled'}
          </span>
        </div>
        <button
          onClick={onOpenSettings}
          className="flex items-center gap-1 text-[#2962FF] hover:underline font-medium shrink-0"
        >
          <Settings2 className="w-3.5 h-3.5" />
          {lang === 'ru' ? 'Настроить API и ИИ' : 'Configure AI & APIs'}
        </button>
      </div>

      {/* Live Cross-Market Snapshot Row */}
      {crossSnap.length > 0 && (
        <div className="flex overflow-x-auto gap-4 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] text-[11px] font-mono tabular-nums">
          {crossSnap.slice(0, 12).map((t) => (
            <button
              key={t.symbol}
              onClick={() => setTargetSym(t.symbol)}
              className="flex items-center gap-1.5 shrink-0 hover:text-[#2962FF]"
            >
              <span className="font-semibold text-slate-900 dark:text-slate-100">{t.symbol}</span>
              <span className="text-slate-600 dark:text-slate-400">{formatPrice(t.price, t.symbol)}</span>
              <span className={t.changePct >= 0 ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]'}>
                {t.changePct >= 0 ? '+' : ''}{t.changePct.toFixed(2)}%
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Safety reminder */}
      <div className="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] text-[11px] text-slate-500">
        <ShieldCheck className="w-4 h-4 text-[#0ECB81] shrink-0" />
        <span>
          {lang === 'ru'
            ? 'AI-модуль носит исключительно аналитический характер и никогда не открывает реальные позиции без явного подтверждения пользователя.'
            : 'AI analytics are advisory only and never execute live positions without explicit user confirmation.'}
        </span>
      </div>

      {error && <div className="p-3 rounded border border-[#F6465D]/40 text-xs text-[#F6465D]">{error}</div>}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Structured Report */}
        <div className="xl:col-span-7 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] p-5 space-y-4">
          {!analysis ? (
            <div className="py-12 text-center space-y-2 text-xs text-slate-500">
              <p>
                {lang === 'ru'
                  ? `Выберите любой актив (золото, серебро, медь, акции, индексы, нефть, облигации, Forex, крипто) и нажмите «Анализ актива» для отчёта по ${targetSym} (${interval}).`
                  : `Select any market (gold, silver, copper, stocks, indices, oil, bonds, FX, crypto) and click "Analyze Asset" for ${targetSym} (${interval}).`}
              </p>
              <p>
                {lang === 'ru'
                  ? 'Или нажмите «Мультирыночный обзор», чтобы AI сопоставил все рынки и новости сразу.'
                  : 'Or click "Macro Brief" to analyze all asset classes and news together.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-[#1F2633]/60">
                <div>
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{analysisTitle}</span>
                  <span className="ml-2 text-slate-500">· {analysis.marketRegime}</span>
                </div>
                <span
                  className={`font-mono font-semibold uppercase ${
                    analysis.bias === 'bullish'
                      ? 'text-[#089981] dark:text-[#0ECB81]'
                      : analysis.bias === 'bearish'
                      ? 'text-[#F23645] dark:text-[#F6465D]'
                      : 'text-[#F59E0B]'
                  }`}
                >
                  {analysis.bias}
                </span>
              </div>

              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{analysis.summary}</p>

              {(analysis.macroAlignment || analysis.volatilityOutlook) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1F2633]">
                  {analysis.macroAlignment && (
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 mb-0.5">
                        {lang === 'ru' ? 'Макро-фон и межрыночная картина' : 'Macro Alignment'}
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{analysis.macroAlignment}</p>
                    </div>
                  )}
                  {analysis.volatilityOutlook && (
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 mb-0.5">
                        {lang === 'ru' ? 'Волатильность' : 'Volatility Outlook'}
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{analysis.volatilityOutlook}</p>
                    </div>
                  )}
                </div>
              )}

              {analysis.crossMarketInsights && analysis.crossMarketInsights.length > 0 && (
                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                    {lang === 'ru' ? 'Межрыночные связи (металлы, акции, DXY, US10Y, нефть, крипто)' : 'Cross-Market Insights'}
                  </h4>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                    {analysis.crossMarketInsights.map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5">{lang === 'ru' ? 'Поддержка' : 'Support Levels'}</h4>
                  <ul className="space-y-1 font-mono text-[#089981] dark:text-[#0ECB81]">
                    {analysis.keySupportLevels.map((l, i) => <li key={i}>• {l}</li>)}
                  </ul>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5">{lang === 'ru' ? 'Сопротивление' : 'Resistance Levels'}</h4>
                  <ul className="space-y-1 font-mono text-[#F23645] dark:text-[#F6465D]">
                    {analysis.keyResistanceLevels.map((l, i) => <li key={i}>• {l}</li>)}
                  </ul>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5">{lang === 'ru' ? 'Паттерны' : 'Patterns'}</h4>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                    {analysis.patternsDetected.map((p, i) => <li key={i}>• {p}</li>)}
                  </ul>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5">{lang === 'ru' ? 'Риски' : 'Risk Factors'}</h4>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                    {analysis.riskFactors.map((r, i) => <li key={i}>• {r}</li>)}
                  </ul>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-[#1F2633]/60">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1">{lang === 'ru' ? 'Сценарии' : 'Scenarios'}</h4>
                <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                  {analysis.actionableScenarios.map((s, i) => <li key={i}>→ {s}</li>)}
                </ul>
              </div>

              <div className="pt-2 text-[11px] text-slate-500">
                <span className="font-medium">{lang === 'ru' ? 'Использованные данные:' : 'Data provenance:'}</span>{' '}
                {analysis.dataUsed.join(' · ')}
              </div>
            </div>
          )}
        </div>

        {/* Conversational Trading Assistant */}
        <div className="xl:col-span-5 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] flex flex-col h-[520px]">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1F2633] text-xs font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'Мультирыночный AI-ассистент' : 'Multi-Asset Research Assistant'}
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
            {messages.length === 0 && (
              <div className="space-y-3">
                <p className="text-slate-500">
                  {lang === 'ru'
                    ? `Спросите о золоте, серебре, меди, платине, палладии, акциях (AAPL/NVDA/MSFT), индексах (SPX/VIX/DXY), нефти, облигациях US10Y, Forex, крипто или стратегиях.`
                    : `Ask about gold, silver, copper, platinum, palladium, stocks, indices (SPX/VIX/DXY), oil, US10Y yields, FX, crypto, or strategies.`}
                </p>
                <div className="flex flex-col gap-1.5">
                  {quickPrompts.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => setDraft(qp)}
                      className="text-left px-3 py-2 rounded border border-slate-200 dark:border-[#1F2633] hover:border-[#2962FF] text-slate-700 dark:text-slate-300"
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-lg whitespace-pre-wrap leading-relaxed ${
                  m.role === 'user'
                    ? 'ml-8 bg-[#2962FF]/15 text-slate-900 dark:text-slate-100'
                    : 'mr-4 bg-slate-100 dark:bg-[#0B0E14] text-slate-800 dark:text-slate-200'
                }`}
              >
                {m.content}
              </div>
            ))}
            {chatLoading && <div className="text-slate-500 text-[11px]">{lang === 'ru' ? 'Думаю...' : 'Thinking...'}</div>}
          </div>
          <div className="p-3 border-t border-slate-200 dark:border-[#1F2633] flex gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSend();
              }}
              placeholder={
                lang === 'ru'
                  ? 'Спросите о золоте, акциях, металлах, FX или стратегии...'
                  : 'Ask about gold, stocks, metals, FX, or strategy...'
              }
              className="flex-1 px-3 py-2 text-xs rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14] focus:outline-none focus:border-[#2962FF]"
            />
            <button
              onClick={handleSend}
              disabled={chatLoading}
              className="px-3 py-2 rounded bg-[#2962FF] text-white hover:bg-[#1e53e5] disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
