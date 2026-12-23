/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  CandlestickChart,
  Radar,
  Layers3,
  FileCode2,
  Terminal,
  PlugZap,
  FlaskConical,
  Bot,
  Sigma,
  Sparkles,
  Briefcase,
  CalendarDays,
  Bell,
  BookOpen,
  Settings,
  Sun,
  Moon,
  ShieldAlert,
  Menu,
  X,
} from 'lucide-react';
import type {
  AIConnectionConfig,
  AlertRule,
  AuditLogEntry,
  BacktestResult,
  JournalEntry,
  Language,
  NavSection,
  PaperPosition,
  PinePlotOutput,
  PineSignalOutput,
  RiskGuardrails,
  ThemeMode,
  TickerItem,
  TradingBot,
} from './types/trading';
import { NAV_LABELS } from './lib/i18n';
import { DEFAULT_WATCHLIST, formatPrice } from './lib/symbols';
import { DEFAULT_AI_CONFIG, fetchTickers, loadStored, saveStored } from './lib/api';

import { DashboardView } from './components/DashboardView';
import { ChartsWorkspace } from './components/ChartsWorkspace';
import { ScannerView } from './components/ScannerView';
import { OrderFlowView } from './components/OrderFlowView';
import { PineEditorView } from './components/PineEditorView';
import { PythonIdeView } from './components/PythonIdeView';
import { MetaTraderView } from './components/MetaTraderView';
import { StrategyTesterView } from './components/StrategyTesterView';
import { BotsView } from './components/BotsView';
import { AnalyticsView } from './components/AnalyticsView';
import { AiAnalyticsView } from './components/AiAnalyticsView';
import { PortfolioView } from './components/PortfolioView';
import { CalendarNewsView } from './components/CalendarNewsView';
import { AlertsView } from './components/AlertsView';
import { JournalView } from './components/JournalView';
import { SettingsView } from './components/SettingsView';

const NAV_ITEMS: Array<{ id: NavSection; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', icon: LayoutDashboard },
  { id: 'charts', icon: CandlestickChart },
  { id: 'scanner', icon: Radar },
  { id: 'orderflow', icon: Layers3 },
  { id: 'pine', icon: FileCode2 },
  { id: 'python', icon: Terminal },
  { id: 'metatrader', icon: PlugZap },
  { id: 'backtest', icon: FlaskConical },
  { id: 'bots', icon: Bot },
  { id: 'analytics', icon: Sigma },
  { id: 'ai', icon: Sparkles },
  { id: 'portfolio', icon: Briefcase },
  { id: 'calendar', icon: CalendarDays },
  { id: 'alerts', icon: Bell },
  { id: 'journal', icon: BookOpen },
  { id: 'settings', icon: Settings },
];

const DEFAULT_RISK: RiskGuardrails = {
  emergencyStop: false,
  maxDailyLossUsd: 1500,
  maxDrawdownPct: 10,
  maxPositionSizeUsd: 10000,
  maxOpenPositions: 8,
  sessionStartUtc: '00:00',
  sessionEndUtc: '23:59',
  sessionRestrictionEnabled: false,
};

export default function App() {
  const [lang, setLang] = useState<Language>(() => loadStored<Language>('utip_lang', 'ru'));
  const [theme, setTheme] = useState<ThemeMode>(() => loadStored<ThemeMode>('utip_theme', 'dark'));
  const [activeNav, setActiveNav] = useState<NavSection>('charts');
  const [activeSymbol, setActiveSymbol] = useState<string>('BTCUSDT');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Live Market Tickers
  const [tickers, setTickers] = useState<TickerItem[]>([]);
  const [feedOnline, setFeedOnline] = useState(false);

  // Shared platform state (persisted in localStorage)
  const [cashBalance, setCashBalance] = useState<number>(() => loadStored('utip_cash', 100000));
  const [positions, setPositions] = useState<PaperPosition[]>(() => loadStored('utip_positions', []));
  const [bots, setBots] = useState<TradingBot[]>(() => loadStored('utip_bots', []));
  const [risk, setRisk] = useState<RiskGuardrails>(() => loadStored('utip_risk', DEFAULT_RISK));
  const [alerts, setAlerts] = useState<AlertRule[]>(() => loadStored('utip_alerts', []));
  const [journal, setJournal] = useState<JournalEntry[]>(() => loadStored('utip_journal', []));
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>(() => loadStored('utip_audit', []));
  const [aiConfig, setAiConfig] = useState<AIConnectionConfig>(() => {
    const stored = loadStored<Partial<AIConnectionConfig>>('utip_ai_config', {});
    return {
      ...DEFAULT_AI_CONFIG,
      ...stored,
      feeds: { ...DEFAULT_AI_CONFIG.feeds, ...(stored.feeds || {}) },
    };
  });

  // Cross-module outputs
  const [pinePlots, setPinePlots] = useState<PinePlotOutput[]>([]);
  const [pineSignals, setPineSignals] = useState<PineSignalOutput[]>([]);
  const [lastBacktest, setLastBacktest] = useState<BacktestResult | null>(null);
  const [toast, setToast] = useState<string>('');

  const logAction = (action: string, detail: string) => {
    setAuditLog((prev) => [{ id: `log_${Date.now()}`, time: Date.now(), action, detail }, ...prev].slice(0, 60));
  };

  // Sync Tailwind v4 dark class & persistence
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    saveStored('utip_theme', theme);
  }, [theme]);

  useEffect(() => saveStored('utip_lang', lang), [lang]);
  useEffect(() => saveStored('utip_cash', cashBalance), [cashBalance]);
  useEffect(() => saveStored('utip_positions', positions), [positions]);
  useEffect(() => saveStored('utip_bots', bots), [bots]);
  useEffect(() => saveStored('utip_risk', risk), [risk]);
  useEffect(() => saveStored('utip_alerts', alerts), [alerts]);
  useEffect(() => saveStored('utip_journal', journal), [journal]);
  useEffect(() => saveStored('utip_audit', auditLog), [auditLog]);
  useEffect(() => saveStored('utip_ai_config', aiConfig), [aiConfig]);

  // Poll live market tickers every 6s
  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const data = await fetchTickers(DEFAULT_WATCHLIST);
        if (!active) return;
        setTickers(data);
        setFeedOnline(data.length > 0);
      } catch {
        if (active) setFeedOnline(false);
      }
    };
    poll();
    const t = window.setInterval(poll, 6000);
    return () => {
      active = false;
      window.clearInterval(t);
    };
  }, []);

  // Evaluate armed alerts against live prices
  useEffect(() => {
    if (tickers.length === 0 || alerts.length === 0) return;
    let changed = false;
    const next = alerts.map((a) => {
      if (!a.active || a.triggered) return a;
      const live = tickers.find((t) => t.symbol === a.symbol)?.price;
      if (!live) return a;
      const hit =
        ((a.condition === 'above' || a.condition === 'cross_up') && live >= a.targetValue) ||
        ((a.condition === 'below' || a.condition === 'cross_down') && live <= a.targetValue);
      if (hit) {
        changed = true;
        setToast(`Alert: ${a.symbol} ${a.condition} ${formatPrice(a.targetValue, a.symbol)}`);
        setTimeout(() => setToast(''), 4000);
        logAction('ALERT_TRIGGERED', `${a.symbol} @ ${live}`);
        return { ...a, triggered: true, triggeredAt: Date.now(), lastPrice: live };
      }
      return a;
    });
    if (changed) setAlerts(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tickers]);

  const handleQuickOrder = (
    side: 'long' | 'short',
    symbol: string,
    price: number,
    usdSize: number,
    slPct: number,
    tpPct: number
  ) => {
    if (risk.emergencyStop) return;
    if (positions.length >= risk.maxOpenPositions) {
      setToast(lang === 'ru' ? 'Превышен лимит открытых позиций' : 'Max open positions limit reached');
      setTimeout(() => setToast(''), 3000);
      return;
    }
    const cappedUsd = Math.min(usdSize, risk.maxPositionSizeUsd);
    const qty = cappedUsd / Math.max(price, 1e-8);
    const pos: PaperPosition = {
      id: `pos_${Date.now()}`,
      symbol,
      side,
      qty,
      entryPrice: price,
      stopLoss: side === 'long' ? price * (1 - slPct / 100) : price * (1 + slPct / 100),
      takeProfit: side === 'long' ? price * (1 + tpPct / 100) : price * (1 - tpPct / 100),
      openedAt: Date.now(),
      source: 'QuickTicket',
    };
    setPositions((prev) => [pos, ...prev]);
    logAction('PAPER_ORDER', `${side.toUpperCase()} ${symbol} $${cappedUsd} @ ${formatPrice(price, symbol)}`);
  };

  const handleClosePosition = (id: string, currentPrice: number, fraction: number) => {
    const pos = positions.find((p) => p.id === id);
    if (!pos) return;
    const closeQty = pos.qty * fraction;
    const pnl = pos.side === 'long' ? (currentPrice - pos.entryPrice) * closeQty : (pos.entryPrice - currentPrice) * closeQty;
    setCashBalance((prev) => prev + pnl);
    if (fraction >= 0.99) {
      setPositions((prev) => prev.filter((p) => p.id !== id));
    } else {
      setPositions((prev) => prev.map((p) => (p.id === id ? { ...p, qty: p.qty - closeQty } : p)));
    }
    logAction('CLOSE_POSITION', `${pos.symbol} (${Math.round(fraction * 100)}%) PnL ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}`);
  };

  const navigate = (section: NavSection, sym?: string) => {
    if (sym) setActiveSymbol(sym);
    setActiveNav(section);
    setMobileMenuOpen(false);
  };

  const activeTicker = tickers.find((t) => t.symbol === activeSymbol);

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-[#E6EBF5]">
      {/* Desktop / Tablet Landscape Left Sidebar */}
      <aside className="hidden md:flex w-48 shrink-0 flex-col border-r border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
        <div className="h-12 px-4 flex items-center border-b border-slate-200 dark:border-[#1F2633]">
          <button
            onClick={() => navigate('dashboard')}
            className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap"
          >
            UTIP
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#2962FF]/12 text-[#2962FF]'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#171D2A] hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{NAV_LABELS[lang][item.id]}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Mobile drawer overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="w-60 bg-white dark:bg-[#111620] border-r border-slate-200 dark:border-[#1F2633] flex flex-col">
            <div className="h-12 px-4 flex items-center justify-between border-b border-slate-200 dark:border-[#1F2633]">
              <span className="font-bold text-base">UTIP</span>
              <button onClick={() => setMobileMenuOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded text-xs font-medium ${
                      activeNav === item.id ? 'bg-[#2962FF]/12 text-[#2962FF]' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{NAV_LABELS[lang][item.id]}</span>
                  </button>
                );
              })}
            </nav>
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Clean 3-Zone Top Bar */}
        <header className="h-12 shrink-0 px-3 lg:px-4 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
          {/* Left: Mobile menu + Section title + active live quote */}
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setMobileMenuOpen(true)} className="md:hidden p-1.5 text-slate-600 dark:text-slate-300">
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
              {NAV_LABELS[lang][activeNav]}
            </span>
            {activeTicker && (
              <span className="hidden sm:inline-flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500">
                <span aria-hidden="true">·</span>
                <span className="text-slate-900 dark:text-slate-100 font-semibold">{activeTicker.symbol}</span>
                <span>{formatPrice(activeTicker.price, activeTicker.symbol)}</span>
                <span className={activeTicker.changePct >= 0 ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]'}>
                  {activeTicker.changePct >= 0 ? '+' : ''}{activeTicker.changePct.toFixed(2)}%
                </span>
              </span>
            )}
          </div>

          {/* Right: Live indicator + Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <span
              className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500 pr-1"
              title={feedOnline ? 'Connected to live market feeds' : 'Connecting...'}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${feedOnline ? 'bg-[#0ECB81]' : 'bg-[#F59E0B]'}`} />
              {feedOnline ? (lang === 'ru' ? 'Онлайн' : 'Live') : (lang === 'ru' ? 'Связь...' : 'Sync')}
            </span>

            {risk.emergencyStop && (
              <button
                onClick={() => navigate('bots')}
                className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-[#F6465D] text-white whitespace-nowrap"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                STOP
              </button>
            )}

            <button
              onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')}
              className="px-2 py-1 rounded text-[11px] font-mono font-semibold border border-slate-200 dark:border-[#1F2633] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#171D2A]"
            >
              {lang.toUpperCase()}
            </button>
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="p-1.5 rounded border border-slate-200 dark:border-[#1F2633] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#171D2A]"
              title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 min-h-0 overflow-hidden">
          {activeNav === 'dashboard' && (
            <DashboardView
              lang={lang}
              theme={theme}
              tickers={tickers}
              positions={positions}
              cashBalance={cashBalance}
              bots={bots}
              activeAlertsCount={alerts.filter((a) => a.active && !a.triggered).length}
              onNavigate={navigate}
            />
          )}
          {activeNav === 'charts' && (
            <ChartsWorkspace
              lang={lang}
              theme={theme}
              activeSymbol={activeSymbol}
              onSymbolChange={setActiveSymbol}
              tickers={tickers}
              onQuickOrder={handleQuickOrder}
              emergencyStop={risk.emergencyStop}
              pinePlots={pinePlots}
              pineSignals={pineSignals}
              onNavigateAi={() => navigate('ai')}
            />
          )}
          {activeNav === 'scanner' && (
            <ScannerView lang={lang} onOpenChart={(sym) => navigate('charts', sym)} />
          )}
          {activeNav === 'orderflow' && (
            <OrderFlowView lang={lang} symbol={activeSymbol} onSymbolChange={setActiveSymbol} />
          )}
          {activeNav === 'pine' && (
            <PineEditorView
              lang={lang}
              symbol={activeSymbol}
              onApplyToChart={(plots, signals) => {
                setPinePlots(plots);
                setPineSignals(signals);
                navigate('charts');
              }}
            />
          )}
          {activeNav === 'python' && <PythonIdeView lang={lang} symbol={activeSymbol} />}
          {activeNav === 'metatrader' && <MetaTraderView lang={lang} />}
          {activeNav === 'backtest' && (
            <StrategyTesterView lang={lang} symbol={activeSymbol} onResultReady={setLastBacktest} />
          )}
          {activeNav === 'bots' && (
            <BotsView lang={lang} bots={bots} setBots={setBots} risk={risk} setRisk={setRisk} tickers={tickers} />
          )}
          {activeNav === 'analytics' && <AnalyticsView lang={lang} />}
          {activeNav === 'ai' && (
            <AiAnalyticsView
              lang={lang}
              symbol={activeSymbol}
              lastBacktest={lastBacktest}
              aiConfig={aiConfig}
              onOpenSettings={() => navigate('settings')}
            />
          )}
          {activeNav === 'portfolio' && (
            <PortfolioView
              lang={lang}
              positions={positions}
              cashBalance={cashBalance}
              tickers={tickers}
              onClosePosition={handleClosePosition}
            />
          )}
          {activeNav === 'calendar' && <CalendarNewsView lang={lang} />}
          {activeNav === 'alerts' && (
            <AlertsView lang={lang} alerts={alerts} setAlerts={setAlerts} tickers={tickers} />
          )}
          {activeNav === 'journal' && (
            <JournalView lang={lang} entries={journal} setEntries={setJournal} />
          )}
          {activeNav === 'settings' && (
            <SettingsView
              lang={lang}
              setLang={setLang}
              theme={theme}
              setTheme={setTheme}
              auditLog={auditLog}
              aiConfig={aiConfig}
              setAiConfig={setAiConfig}
              onOpenAi={() => navigate('ai')}
            />
          )}
        </main>
      </div>

      {/* Live Toast notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-lg bg-[#111620] text-white border border-[#2962FF] text-xs font-mono shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
