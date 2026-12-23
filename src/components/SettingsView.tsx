import React, { useEffect, useState } from 'react';
import { RefreshCw, Download, Shield, Sparkles, Lock, CheckCircle2, XCircle, ArrowRight } from 'lucide-react';
import type {
  AIConnectionConfig,
  AIDataFeedKey,
  AIStatusResponse,
  AuditLogEntry,
  ConnectorStatus,
  Language,
  ThemeMode,
} from '../types/trading';
import { fetchAiStatus, fetchConnectors, testAiConnection, testCustomConnector } from '../lib/api';
import {
  ANDROID_KOTLIN_SPEC,
  DOCKER_COMPOSE_YML,
  downloadTextFile,
  FASTAPI_BACKEND_SPEC,
  TIMESCALE_SCHEMA_SQL,
} from '../lib/blueprintExports';

interface SettingsViewProps {
  lang: Language;
  setLang: (l: Language) => void;
  theme: ThemeMode;
  setTheme: (t: ThemeMode) => void;
  auditLog: AuditLogEntry[];
  aiConfig: AIConnectionConfig;
  setAiConfig: React.Dispatch<React.SetStateAction<AIConnectionConfig>>;
  onOpenAi?: () => void;
}

const LICENSE_AUDIT = [
  { pkg: 'React 19', license: 'MIT', commercial: 'Yes' },
  { pkg: 'TypeScript', license: 'Apache-2.0', commercial: 'Yes' },
  { pkg: 'Tailwind CSS v4', license: 'MIT', commercial: 'Yes' },
  { pkg: 'Lucide Icons', license: 'ISC', commercial: 'Yes' },
  { pkg: 'Express', license: 'MIT', commercial: 'Yes' },
  { pkg: 'TimescaleDB (Apache Edition)', license: 'Apache-2.0', commercial: 'Yes' },
  { pkg: 'FastAPI / NumPy / Pandas', license: 'MIT / BSD-3', commercial: 'Yes' },
  { pkg: 'Binance / Bybit / Kraken / OKX Public APIs', license: 'Public TOS', commercial: 'Verify exchange TOS' },
];

const FEED_META: Array<{ key: AIDataFeedKey; ru: string; en: string; descRu: string; descEn: string }> = [
  { key: 'metals', ru: 'Золото и металлы', en: 'Gold & Metals', descRu: 'XAU, XAG, медь, платина, палладий, GLD/SLV', descEn: 'XAU, XAG, copper, platinum, palladium, GLD/SLV' },
  { key: 'stocks', ru: 'Акции и ETF', en: 'Stocks & ETFs', descRu: 'AAPL, NVDA, MSFT, TSLA, SPY, QQQ, JPM', descEn: 'AAPL, NVDA, MSFT, TSLA, SPY, QQQ, JPM' },
  { key: 'indices', ru: 'Индексы и VIX/DXY', en: 'Indices & VIX/DXY', descRu: 'SPX, NDX, DJI, VIX, индекс доллара DXY', descEn: 'SPX, NDX, DJI, VIX, US Dollar Index' },
  { key: 'commodities', ru: 'Сырьё и энергетика', en: 'Energy & Commodities', descRu: 'Нефть WTI, Brent, природный газ', descEn: 'WTI Crude, Brent, Natural Gas' },
  { key: 'bonds', ru: 'Облигации (US10Y)', en: 'Bonds (US10Y)', descRu: 'Доходность 10-летних трежерис США', descEn: 'US 10Y Treasury Yield' },
  { key: 'forex', ru: 'Валютный рынок (FX)', en: 'Forex', descRu: 'EURUSD, GBPUSD, USDJPY, USDCHF, AUDUSD', descEn: 'EURUSD, GBPUSD, USDJPY, USDCHF, AUDUSD' },
  { key: 'crypto', ru: 'Крипторынок и деривативы', en: 'Crypto & Derivatives', descRu: 'BTC, ETH, SOL, фандинг, Open Interest', descEn: 'BTC, ETH, SOL, funding rate, Open Interest' },
  { key: 'ohlcv', ru: 'Свечи OHLCV и индикаторы', en: 'OHLCV & Indicators', descRu: 'RSI14, EMA20/50, ATR14, MACD', descEn: 'RSI14, EMA20/50, ATR14, MACD' },
  { key: 'orderflow', ru: 'Стакан L2 / Order Flow', en: 'L2 Book / Order Flow', descRu: 'Спред, дисбаланс bid/ask, объём стакана', descEn: 'Spread, bid/ask imbalance, book depth' },
  { key: 'backtest', ru: 'Результаты бэктеста', en: 'Backtest Metrics', descRu: 'Sharpe, drawdown, profit factor, win rate', descEn: 'Sharpe, drawdown, profit factor, win rate' },
  { key: 'news', ru: 'Рыночные новости', en: 'Market News', descRu: 'Свежие заголовки и новостной фон', descEn: 'Live market headlines feed' },
  { key: 'macro', ru: 'Межрыночные связи', en: 'Cross-Market Macro', descRu: 'Связь DXY/US10Y с золотом, VIX с акциями', descEn: 'DXY/US10Y vs Gold, VIX vs equities' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  lang,
  setLang,
  theme,
  setTheme,
  auditLog,
  aiConfig,
  setAiConfig,
  onOpenAi,
}) => {
  const [connectors, setConnectors] = useState<ConnectorStatus[]>([]);
  const [loading, setLoading] = useState(false);
  const [customUrl, setCustomUrl] = useState('https://api.binance.com/api/v3/ping');
  const [testRes, setTestRes] = useState('');

  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [aiStatusLoading, setAiStatusLoading] = useState(false);
  const [aiPingMsg, setAiPingMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [aiPinging, setAiPinging] = useState(false);
  const [endpointTestMsg, setEndpointTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [endpointTesting, setEndpointTesting] = useState(false);

  const loadConnectors = async () => {
    setLoading(true);
    try {
      const res = await fetchConnectors();
      setConnectors(res.connectors);
    } finally {
      setLoading(false);
    }
  };

  const loadAiStatus = async () => {
    setAiStatusLoading(true);
    try {
      const res = await fetchAiStatus();
      setAiStatus(res);
    } catch {
      setAiStatus(null);
    } finally {
      setAiStatusLoading(false);
    }
  };

  useEffect(() => {
    loadConnectors();
    loadAiStatus();
  }, []);

  const handleTest = async () => {
    setTestRes(lang === 'ru' ? 'Проверка...' : 'Checking...');
    const res = await testCustomConnector(customUrl);
    setTestRes(res.ok ? `OK · HTTP ${res.status} · ${res.latencyMs} ms` : `Blocked / Error: ${res.error || res.status}`);
  };

  const handlePingAi = async () => {
    setAiPinging(true);
    setAiPingMsg(null);
    try {
      const res = await testAiConnection();
      if (res.ok) {
        setAiPingMsg({
          ok: true,
          text: `${res.model || 'gemini-helium'} · ${res.latencyMs ?? 0} ms · ${res.reply || 'OK'}`,
        });
      } else {
        setAiPingMsg({
          ok: false,
          text: res.error || (lang === 'ru' ? 'Ошибка подключения к ИИ' : 'AI connection failed'),
        });
      }
    } catch (err) {
      setAiPingMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Request failed',
      });
    } finally {
      setAiPinging(false);
    }
  };

  const handleTestAiEndpoint = async () => {
    const url = aiConfig.customEndpointUrl.trim();
    if (!url) {
      setEndpointTestMsg({
        ok: false,
        text: lang === 'ru' ? 'Укажите HTTPS URL endpoint' : 'Enter an HTTPS endpoint URL',
      });
      return;
    }
    setEndpointTesting(true);
    setEndpointTestMsg(null);
    try {
      const res = await testCustomConnector(url);
      setEndpointTestMsg({
        ok: res.ok,
        text: res.ok
          ? `OK · HTTP ${res.status} · ${res.latencyMs} ms · ${res.host || ''}`
          : `${lang === 'ru' ? 'Заблокировано / ошибка' : 'Blocked / Error'}: ${res.error || res.status}`,
      });
    } catch (err) {
      setEndpointTestMsg({ ok: false, text: err instanceof Error ? err.message : 'Error' });
    } finally {
      setEndpointTesting(false);
    }
  };

  const toggleFeed = (key: AIDataFeedKey) => {
    setAiConfig((prev) => ({
      ...prev,
      feeds: {
        ...prev.feeds,
        [key]: !prev.feeds[key],
      },
    }));
  };

  const setAllFeeds = (enabled: boolean) => {
    setAiConfig((prev) => {
      const nextFeeds = { ...prev.feeds };
      for (const f of FEED_META) nextFeeds[f.key] = enabled;
      return { ...prev, feeds: nextFeeds };
    });
  };

  const enabledFeedsCount = FEED_META.filter((f) => aiConfig.feeds[f.key]).length;

  const secretItems = [
    {
      name: 'GEMINI_API_KEY',
      ok: Boolean(aiStatus?.configured),
      note: lang === 'ru' ? 'Встроенный серверный ИИ (gemini-helium)' : 'Built-in server-side AI (gemini-helium)',
    },
    {
      name: 'CUSTOM_AI_BASE_URL',
      ok: Boolean(aiStatus?.customEndpointConfigured),
      note: lang === 'ru' ? 'URL совместимого AI API (опционально)' : 'Compatible AI API base URL (optional)',
    },
    {
      name: 'CUSTOM_AI_MODEL',
      ok: Boolean(aiStatus?.customModel),
      note: aiStatus?.customModel
        ? `${lang === 'ru' ? 'Модель' : 'Model'}: ${aiStatus.customModel}`
        : lang === 'ru'
        ? 'Имя модели для своего endpoint'
        : 'Model name for custom endpoint',
    },
    {
      name: 'CUSTOM_AI_API_KEY',
      ok: Boolean(aiStatus?.customEndpointConfigured),
      note: lang === 'ru' ? 'Приватный ключ внешнего AI (только на сервере)' : 'Private external AI key (server-only)',
    },
    {
      name: 'ALPHAVANTAGE_API_KEY',
      ok: Boolean(aiStatus?.externalKeysConfigured.alphaVantage),
      note: lang === 'ru' ? 'Акции, металлы, макро (опционально)' : 'Stocks, metals & macro feed (optional)',
    },
    {
      name: 'TWELVEDATA_API_KEY',
      ok: Boolean(aiStatus?.externalKeysConfigured.twelveData),
      note: lang === 'ru' ? 'Forex, золото, индексы (опционально)' : 'Forex, gold & indices feed (optional)',
    },
    {
      name: 'FMP_API_KEY',
      ok: Boolean(aiStatus?.externalKeysConfigured.fmp),
      note: lang === 'ru' ? 'Фундаментал и отчётность компаний (опционально)' : 'Company fundamentals & earnings (optional)',
    },
  ];

  return (
    <div className="p-4 lg:p-6 space-y-6 overflow-y-auto h-full">
      <div>
        <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {lang === 'ru' ? 'Настройки, подключение ИИ и API данных' : 'Settings, AI & API Data Connections'}
        </h1>
        <p className="text-xs text-slate-500">
          {lang === 'ru'
            ? 'Удобное управление источниками рыночных данных для ИИ (золото, металлы, акции, индексы, сырьё, FX, облигации, крипто), темой, языком и экспортом.'
            : 'Configure AI provider status, multi-asset API data feeds, appearance, localization, live exchange connectors, and architecture exports.'}
        </p>
      </div>

      {/* Appearance & Language */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] flex flex-wrap items-center gap-6 text-xs">
        <div className="space-y-1.5">
          <div className="text-slate-500">{lang === 'ru' ? 'Тема оформления' : 'Theme'}</div>
          <div className="flex gap-1.5">
            <button onClick={() => setTheme('dark')} className={`px-3 py-1.5 rounded font-medium ${theme === 'dark' ? 'bg-[#2962FF] text-white' : 'border border-slate-200 dark:border-[#1F2633]'}`}>Dark</button>
            <button onClick={() => setTheme('light')} className={`px-3 py-1.5 rounded font-medium ${theme === 'light' ? 'bg-[#2962FF] text-white' : 'border border-slate-200 dark:border-[#1F2633]'}`}>Light</button>
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="text-slate-500">{lang === 'ru' ? 'Язык интерфейса' : 'Language'}</div>
          <div className="flex gap-1.5">
            <button onClick={() => setLang('ru')} className={`px-3 py-1.5 rounded font-medium ${lang === 'ru' ? 'bg-[#2962FF] text-white' : 'border border-slate-200 dark:border-[#1F2633]'}`}>Русский</button>
            <button onClick={() => setLang('en')} className={`px-3 py-1.5 rounded font-medium ${lang === 'en' ? 'bg-[#2962FF] text-white' : 'border border-slate-200 dark:border-[#1F2633]'}`}>English</button>
          </div>
        </div>
      </div>

      {/* AI & API Data Connections Hub */}
      <div className="rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1F2633] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#2962FF]" />
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'ru' ? 'Подключение ИИ и API данных' : 'AI & API Data Connections Hub'}
            </span>
            <span className="text-slate-500 font-mono">
              · {enabledFeedsCount}/{FEED_META.length} {lang === 'ru' ? 'потоков' : 'feeds'}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={loadAiStatus}
              className="flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${aiStatusLoading ? 'animate-spin' : ''}`} />
              {lang === 'ru' ? 'Обновить статус' : 'Refresh'}
            </button>
            {onOpenAi && (
              <button
                onClick={onOpenAi}
                className="flex items-center gap-1 text-[#2962FF] hover:underline font-medium"
              >
                {lang === 'ru' ? 'Открыть AI-аналитику' : 'Open AI Analytics'}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="p-4 space-y-5 text-xs">
          {/* Provider Status & Ping */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-slate-50/60 dark:bg-[#0B0E14] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {lang === 'ru' ? 'Статус серверного ИИ' : 'Server AI Connection'}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                    {aiStatus
                      ? `${aiStatus.model} · ${aiStatus.configured ? (lang === 'ru' ? 'Подключён' : 'Connected') : (lang === 'ru' ? 'Не настроен' : 'Not configured')}`
                      : lang === 'ru'
                      ? 'Загрузка статуса...'
                      : 'Loading status...'}
                  </div>
                </div>
                <span className={`flex items-center gap-1 font-mono text-[11px] font-medium ${aiStatus?.configured ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F59E0B]'}`}>
                  {aiStatus?.configured ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                  {aiStatus?.configured ? 'READY' : 'SETUP'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handlePingAi}
                  disabled={aiPinging}
                  className="px-3 py-1.5 rounded bg-[#2962FF] text-white font-medium hover:bg-[#1e53e5] disabled:opacity-50"
                >
                  {aiPinging
                    ? lang === 'ru'
                      ? 'Проверка ИИ...'
                      : 'Pinging AI...'
                    : lang === 'ru'
                    ? 'Проверить ИИ'
                    : 'Test AI Ping'}
                </button>
                {aiPingMsg && (
                  <span className={`font-mono text-[11px] ${aiPingMsg.ok ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]'}`}>
                    {aiPingMsg.text}
                  </span>
                )}
              </div>
            </div>

            {/* Provider Mode + Non-Secret Endpoint Config */}
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-slate-50/60 dark:bg-[#0B0E14] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'ru' ? 'Режим провайдера ИИ' : 'AI Provider Mode'}
                </span>
                <div className="flex gap-1">
                  <button
                    onClick={() => setAiConfig((p) => ({ ...p, mode: 'builtin' }))}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                      aiConfig.mode === 'builtin'
                        ? 'bg-[#2962FF] text-white'
                        : 'border border-slate-200 dark:border-[#1F2633] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {lang === 'ru' ? 'Встроенный' : 'Built-in'}
                  </button>
                  <button
                    onClick={() => setAiConfig((p) => ({ ...p, mode: 'custom_compatible' }))}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                      aiConfig.mode === 'custom_compatible'
                        ? 'bg-[#2962FF] text-white'
                        : 'border border-slate-200 dark:border-[#1F2633] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {lang === 'ru' ? 'Свой Endpoint' : 'Custom Endpoint'}
                  </button>
                </div>
              </div>

              {aiConfig.mode === 'builtin' ? (
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {lang === 'ru'
                    ? 'Запросы идут через защищённый серверный маршрут к встроенной модели gemini-helium. Ключ хранится только в Secrets на сервере.'
                    : 'Requests route securely through the backend to gemini-helium using server-side environment secrets.'}
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      value={aiConfig.customEndpointUrl}
                      onChange={(e) => setAiConfig((p) => ({ ...p, customEndpointUrl: e.target.value }))}
                      placeholder="https://api.example.com/v1/chat/completions"
                      className="sm:col-span-2 px-2.5 py-1.5 font-mono text-[11px] rounded border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]"
                    />
                    <input
                      value={aiConfig.customModel}
                      onChange={(e) => setAiConfig((p) => ({ ...p, customModel: e.target.value }))}
                      placeholder={lang === 'ru' ? 'Имя модели' : 'Model name'}
                      className="px-2.5 py-1.5 font-mono text-[11px] rounded border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={handleTestAiEndpoint}
                      disabled={endpointTesting}
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-[#1F2633] hover:bg-slate-100 dark:hover:bg-[#171D2A] text-[11px] font-medium disabled:opacity-50"
                    >
                      {endpointTesting
                        ? lang === 'ru'
                          ? 'Проверка...'
                          : 'Testing...'
                        : lang === 'ru'
                        ? 'Проверить Endpoint'
                        : 'Test Endpoint'}
                    </button>
                    {endpointTestMsg && (
                      <span className={`font-mono text-[11px] ${endpointTestMsg.ok ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]'}`}>
                        {endpointTestMsg.text}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {lang === 'ru'
                      ? 'Проверка Endpoint защищена от SSRF. Сам секретный API-ключ добавляется только в Settings → Secrets (CUSTOM_AI_API_KEY), а не в поля интерфейса.'
                      : 'Endpoint test is SSRF-protected. Add private keys only in Settings → Secrets (CUSTOM_AI_API_KEY), never in client UI fields.'}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Interactive Multi-Asset AI Data Feeds Grid */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'ru' ? 'Какие живые API-данные передавать в ИИ' : 'Live API Data Feeds Shared With AI'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {lang === 'ru'
                    ? 'Включите классы активов, чтобы ИИ анализировал не только свечи и L2, но и золото, металлы, акции, индексы, сырьё, облигации и новости.'
                    : 'Toggle which live market feeds are bundled into AI analysis and the research assistant.'}
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px]">
                <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={aiConfig.autoCrossAsset}
                    onChange={(e) => setAiConfig((p) => ({ ...p, autoCrossAsset: e.target.checked }))}
                    className="accent-[#2962FF]"
                  />
                  {lang === 'ru' ? 'Авто-межрыночный контекст' : 'Auto cross-asset context'}
                </label>
                <button onClick={() => setAllFeeds(true)} className="text-[#2962FF] hover:underline">
                  {lang === 'ru' ? 'Все вкл' : 'All on'}
                </button>
                <button onClick={() => setAllFeeds(false)} className="text-slate-500 hover:underline">
                  {lang === 'ru' ? 'Все выкл' : 'All off'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {FEED_META.map((f) => {
                const active = aiConfig.feeds[f.key];
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => toggleFeed(f.key)}
                    className={`text-left p-2.5 rounded-lg border transition-colors ${
                      active
                        ? 'border-[#2962FF] bg-[#2962FF]/8'
                        : 'border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#0B0E14] opacity-70 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {lang === 'ru' ? f.ru : f.en}
                      </span>
                      <span className={`font-mono text-[10px] font-semibold ${active ? 'text-[#2962FF]' : 'text-slate-400'}`}>
                        {active ? 'ON' : 'OFF'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      {lang === 'ru' ? f.descRu : f.descEn}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Read-only Server Secrets Checklist */}
          <div className="pt-3 border-t border-slate-200 dark:border-[#1F2633] space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <Lock className="w-3.5 h-3.5 text-slate-500" />
              {lang === 'ru'
                ? 'Серверные ключи и переменные (настраиваются в Settings → Secrets)'
                : 'Server Environment Keys (configured in Settings → Secrets)'}
            </div>
            <p className="text-[11px] text-slate-500">
              {lang === 'ru'
                ? 'Для безопасности интерфейс не содержит полей ввода приватных ключей. Публичные API Binance, Bybit, OKX, Kraken, Yahoo Finance (золото/металлы/акции/индексы/нефть/облигации), Frankfurter FX и новости уже работают без ключей.'
                : 'For security, private API keys are never entered in client UI fields. Public feeds for crypto, metals, stocks, indices, energy, bonds, FX, and news already work without keys.'}
            </p>
            <div className="divide-y divide-slate-100 dark:divide-[#1F2633]/60 border border-slate-200 dark:border-[#1F2633] rounded-lg overflow-hidden">
              {secretItems.map((s) => (
                <div key={s.name} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-slate-50/40 dark:bg-[#0B0E14]">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100">{s.name}</code>
                    <span className="text-[11px] text-slate-500">· {s.note}</span>
                  </div>
                  <span className={`font-mono text-[11px] ${s.ok ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-slate-400'}`}>
                    {s.ok ? (lang === 'ru' ? 'Настроен' : 'Configured') : (lang === 'ru' ? 'Не задан' : 'Not set')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Live Data Connectors */}
      <div className="rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1F2633] flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'Коннекторы рыночных данных (Live Ping)' : 'Live Market Data Connectors'}
          </span>
          <button onClick={loadConnectors} className="flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {lang === 'ru' ? 'Проверить' : 'Ping'}
          </button>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-[#1F2633]/60 text-xs font-mono">
          {connectors.map((c) => (
            <div key={c.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
              <div>
                <span className="font-sans font-semibold text-slate-900 dark:text-slate-100">{c.name}</span>
                <span className="ml-2 text-[11px] text-slate-500">· {c.license}</span>
              </div>
              <div className="flex items-center gap-3 tabular-nums">
                <span className="text-slate-500">{c.latencyMs} ms</span>
                <span className={c.status === 'online' ? 'text-[#0ECB81]' : c.status === 'degraded' ? 'text-[#F59E0B]' : 'text-[#F6465D]'}>
                  {c.status}
                </span>
              </div>
            </div>
          ))}
        </div>
        <div className="p-4 border-t border-slate-200 dark:border-[#1F2633] space-y-2 text-xs">
          <div className="font-medium text-slate-700 dark:text-slate-300">
            {lang === 'ru' ? 'Проверка пользовательского API endpoint (защита от приватных IP/SSRF)' : 'Custom API Endpoint Check (SSRF-protected)'}
          </div>
          <div className="flex gap-2">
            <input value={customUrl} onChange={(e) => setCustomUrl(e.target.value)} className="flex-1 px-3 py-1.5 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]" />
            <button onClick={handleTest} className="px-3 py-1.5 rounded border border-slate-200 dark:border-[#1F2633] hover:bg-slate-100 dark:hover:bg-[#171D2A]">Test</button>
          </div>
          {testRes && <div className="text-[11px] font-mono text-slate-500">{testRes}</div>}
        </div>
      </div>

      {/* Downloadable Deliverables */}
      <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] space-y-3">
        <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          {lang === 'ru' ? 'Экспорт производственных артефактов UTIP (Android / Backend / DB / Docker)' : 'Downloadable Architecture Deliverables'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <button onClick={() => downloadTextFile('UtChartCanvas.kt', ANDROID_KOTLIN_SPEC)} className="flex items-center justify-between px-3 py-2.5 rounded border border-slate-200 dark:border-[#1F2633] hover:border-[#2962FF]">
            <span className="font-mono">Android Kotlin Compose</span>
            <Download className="w-3.5 h-3.5 text-slate-400" />
          </button>
          <button onClick={() => downloadTextFile('main.py', FASTAPI_BACKEND_SPEC)} className="flex items-center justify-between px-3 py-2.5 rounded border border-slate-200 dark:border-[#1F2633] hover:border-[#2962FF]">
            <span className="font-mono">FastAPI Backend</span>
            <Download className="w-3.5 h-3.5 text-slate-400" />
          </button>
          <button onClick={() => downloadTextFile('timescale_schema.sql', TIMESCALE_SCHEMA_SQL)} className="flex items-center justify-between px-3 py-2.5 rounded border border-slate-200 dark:border-[#1F2633] hover:border-[#2962FF]">
            <span className="font-mono">TimescaleDB Schema</span>
            <Download className="w-3.5 h-3.5 text-slate-400" />
          </button>
          <button onClick={() => downloadTextFile('docker-compose.yml', DOCKER_COMPOSE_YML)} className="flex items-center justify-between px-3 py-2.5 rounded border border-slate-200 dark:border-[#1F2633] hover:border-[#2962FF]">
            <span className="font-mono">Docker Compose</span>
            <Download className="w-3.5 h-3.5 text-slate-400" />
          </button>
        </div>
      </div>

      {/* Security & License Matrix */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] space-y-2 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <Shield className="w-4 h-4 text-[#0ECB81]" />
            {lang === 'ru' ? 'Аудит безопасности и лицензий' : 'Open-Source License Matrix'}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-[#1F2633]/60">
            {LICENSE_AUDIT.map((l) => (
              <div key={l.pkg} className="py-1.5 flex justify-between gap-2">
                <span className="text-slate-800 dark:text-slate-200">{l.pkg}</span>
                <span className="font-mono text-slate-500">{l.license} · {l.commercial}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] space-y-2 text-xs">
          <div className="font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'ru' ? 'Журнал аудита действий' : 'Session Audit Log'}
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1F2633]/60 font-mono text-[11px]">
            {auditLog.map((a) => (
              <div key={a.id} className="py-1.5 flex justify-between gap-2">
                <span className="text-slate-700 dark:text-slate-300">{a.action}: {a.detail}</span>
                <span className="text-slate-500 shrink-0">{new Date(a.time).toLocaleTimeString('ru-RU')}</span>
              </div>
            ))}
            {auditLog.length === 0 && <div className="text-slate-500 py-4 font-sans">No recorded events yet.</div>}
          </div>
        </div>
      </div>
    </div>
  );
};
