import React, { useEffect, useState } from 'react';
import {
  Grid2x2,
  MousePointer2,
  TrendingUp,
  Minus,
  SeparatorVertical,
  Square,
  Triangle,
  Type,
  SlidersHorizontal,
  Trash2,
  RefreshCw,
  Ruler,
  ArrowUpRight,
  ArrowDownRight,
  Layers,
  Save,
  Play,
  Pause,
  SkipForward,
  Search,
  Sparkles,
} from 'lucide-react';
import type {
  ChartDrawing,
  ChartPaneConfig,
  ChartType,
  DrawingToolType,
  Language,
  LayoutGrid,
  OHLCVBar,
  PinePlotOutput,
  PineSignalOutput,
  ThemeMode,
  TickerItem,
  WorkspacePreset,
} from '../types/trading';
import { ChartCanvas } from './ChartCanvas';
import { IndicatorsModal } from './IndicatorsModal';
import { CHART_TYPE_LABELS } from '../lib/chartTransforms';
import { getIndicatorDef } from '../lib/indicators';
import { formatPrice, QUICK_TIMEFRAMES, SYMBOLS, TIMEFRAMES } from '../lib/symbols';
import { fetchKlines, loadStored, saveStored } from '../lib/api';

interface ChartsWorkspaceProps {
  lang: Language;
  theme: ThemeMode;
  activeSymbol: string;
  onSymbolChange: (symbol: string) => void;
  tickers: TickerItem[];
  onQuickOrder: (side: 'long' | 'short', symbol: string, price: number, usdSize: number, slPct: number, tpPct: number) => void;
  emergencyStop: boolean;
  pinePlots: PinePlotOutput[];
  pineSignals: PineSignalOutput[];
  onNavigateAi: () => void;
}

const LAYOUT_OPTIONS: Array<{ id: LayoutGrid; label: string; count: number; cols: string }> = [
  { id: '1', label: '1', count: 1, cols: 'grid-cols-1' },
  { id: '2h', label: '2H', count: 2, cols: 'grid-cols-1 md:grid-cols-2' },
  { id: '2v', label: '2V', count: 2, cols: 'grid-cols-1' },
  { id: '4', label: '4', count: 4, cols: 'grid-cols-1 md:grid-cols-2' },
  { id: '6', label: '6', count: 6, cols: 'grid-cols-2 lg:grid-cols-3' },
  { id: '8', label: '8', count: 8, cols: 'grid-cols-2 lg:grid-cols-4' },
  { id: '12', label: '12', count: 12, cols: 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4' },
];

const DEFAULT_PANES: ChartPaneConfig[] = [
  { id: 'p1', symbol: 'BTCUSDT', interval: '1h', chartType: 'candlestick', source: 'auto', indicators: [{ instanceId: 'i1', id: 'ema_21', params: { period: 21 }, color: '#3B82F6', visible: true }], showVolume: true, showSmcOverlay: false, showGrid: true },
  { id: 'p2', symbol: 'ETHUSDT', interval: '1h', chartType: 'candlestick', source: 'auto', indicators: [], showVolume: true, showSmcOverlay: false, showGrid: true },
  { id: 'p3', symbol: 'SOLUSDT', interval: '15m', chartType: 'heikin_ashi', source: 'auto', indicators: [], showVolume: true, showSmcOverlay: false, showGrid: true },
  { id: 'p4', symbol: 'EURUSD', interval: '1h', chartType: 'candlestick', source: 'auto', indicators: [], showVolume: false, showSmcOverlay: false, showGrid: true },
  { id: 'p5', symbol: 'XAUUSD', interval: '4h', chartType: 'candlestick', source: 'auto', indicators: [], showVolume: false, showSmcOverlay: false, showGrid: true },
  { id: 'p6', symbol: 'AAPL', interval: '1d', chartType: 'candlestick', source: 'auto', indicators: [], showVolume: true, showSmcOverlay: false, showGrid: true },
  { id: 'p7', symbol: 'NVDA', interval: '1d', chartType: 'candlestick', source: 'auto', indicators: [], showVolume: true, showSmcOverlay: false, showGrid: true },
  { id: 'p8', symbol: 'SPX', interval: '1d', chartType: 'area', source: 'auto', indicators: [], showVolume: false, showSmcOverlay: false, showGrid: true },
  { id: 'p9', symbol: 'BNBUSDT', interval: '1h', chartType: 'candlestick', source: 'auto', indicators: [], showVolume: true, showSmcOverlay: false, showGrid: true },
  { id: 'p10', symbol: 'XRPUSDT', interval: '1h', chartType: 'candlestick', source: 'auto', indicators: [], showVolume: true, showSmcOverlay: false, showGrid: true },
  { id: 'p11', symbol: 'GBPUSD', interval: '1h', chartType: 'candlestick', source: 'auto', indicators: [], showVolume: false, showSmcOverlay: false, showGrid: true },
  { id: 'p12', symbol: 'USOIL', interval: '4h', chartType: 'candlestick', source: 'auto', indicators: [], showVolume: true, showSmcOverlay: false, showGrid: true },
];

const DRAWING_TOOLS: Array<{ id: DrawingToolType; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'cursor', label: 'Cursor', icon: MousePointer2 },
  { id: 'trendline', label: 'Trend Line', icon: TrendingUp },
  { id: 'horizontal', label: 'Horizontal', icon: Minus },
  { id: 'vertical', label: 'Vertical', icon: SeparatorVertical },
  { id: 'fib_retrace', label: 'Fib Retracement', icon: Layers },
  { id: 'fib_ext', label: 'Fib Extension', icon: Layers },
  { id: 'channel', label: 'Parallel Channel', icon: Grid2x2 },
  { id: 'rectangle', label: 'Rectangle', icon: Square },
  { id: 'triangle', label: 'Triangle', icon: Triangle },
  { id: 'long_pos', label: 'Long R/R', icon: ArrowUpRight },
  { id: 'short_pos', label: 'Short R/R', icon: ArrowDownRight },
  { id: 'price_range', label: 'Price Range', icon: Ruler },
  { id: 'text', label: 'Note / Text', icon: Type },
];

export const ChartsWorkspace: React.FC<ChartsWorkspaceProps> = ({
  lang,
  theme,
  activeSymbol,
  onSymbolChange,
  tickers,
  onQuickOrder,
  emergencyStop,
  pinePlots,
  pineSignals,
  onNavigateAi,
}) => {
  const [layout, setLayout] = useState<LayoutGrid>(() => loadStored<LayoutGrid>('utip_layout', '1'));
  const [panes, setPanes] = useState<ChartPaneConfig[]>(() => loadStored<ChartPaneConfig[]>('utip_panes', DEFAULT_PANES));
  const [focusedPaneId, setFocusedPaneId] = useState<string>('p1');
  const [syncSymbol, setSyncSymbol] = useState(false);
  const [syncTf, setSyncTf] = useState(false);
  const [syncCrosshair, setSyncCrosshair] = useState(true);
  const [syncedTime, setSyncedTime] = useState<number | null>(null);

  const [barsByPane, setBarsByPane] = useState<Record<string, { bars: OHLCVBar[]; source: string; loading: boolean; error?: string }>>({});
  const [selectedTool, setSelectedTool] = useState<DrawingToolType>('cursor');
  const [drawings, setDrawings] = useState<ChartDrawing[]>(() => loadStored<ChartDrawing[]>('utip_drawings', []));
  const [indModalOpen, setIndModalOpen] = useState(false);
  const [symbolPickerOpen, setSymbolPickerOpen] = useState(false);
  const [symbolQuery, setSymbolQuery] = useState('');
  const [customTf, setCustomTf] = useState('');
  const [workspaces, setWorkspaces] = useState<WorkspacePreset[]>(() => loadStored<WorkspacePreset[]>('utip_workspaces', []));
  const [rightOpen, setRightOpen] = useState(true);

  // Market replay state
  const [replayMode, setReplayMode] = useState(false);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replayIdx, setReplayIdx] = useState(80);

  // Quick paper order state
  const [orderUsd, setOrderUsd] = useState(1000);
  const [orderSl, setOrderSl] = useState(2);
  const [orderTp, setOrderTp] = useState(4);
  const [orderFeedback, setOrderFeedback] = useState('');

  useEffect(() => saveStored('utip_layout', layout), [layout]);
  useEffect(() => saveStored('utip_panes', panes), [panes]);
  useEffect(() => saveStored('utip_drawings', drawings), [drawings]);
  useEffect(() => saveStored('utip_workspaces', workspaces), [workspaces]);

  const activeLayout = LAYOUT_OPTIONS.find((l) => l.id === layout) || LAYOUT_OPTIONS[0];
  const visiblePanes = panes.slice(0, activeLayout.count);
  const focusedPane = visiblePanes.find((p) => p.id === focusedPaneId) || visiblePanes[0];

  // Sync external activeSymbol into focused pane
  useEffect(() => {
    if (activeSymbol && focusedPane && focusedPane.symbol !== activeSymbol) {
      setPanes((prev) =>
        prev.map((p) => (p.id === focusedPane.id || syncSymbol ? { ...p, symbol: activeSymbol } : p))
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSymbol]);

  const loadPaneData = async (pane: ChartPaneConfig) => {
    setBarsByPane((prev) => ({
      ...prev,
      [pane.id]: { bars: prev[pane.id]?.bars || [], source: prev[pane.id]?.source || 'auto', loading: true },
    }));
    try {
      const res = await fetchKlines(pane.symbol, pane.interval, activeLayout.count > 4 ? 140 : 260, pane.source);
      setBarsByPane((prev) => ({
        ...prev,
        [pane.id]: { bars: res.bars, source: res.source, loading: false },
      }));
    } catch (err) {
      setBarsByPane((prev) => ({
        ...prev,
        [pane.id]: {
          bars: prev[pane.id]?.bars || [],
          source: 'error',
          loading: false,
          error: err instanceof Error ? err.message : 'Failed to load',
        },
      }));
    }
  };

  useEffect(() => {
    visiblePanes.forEach((p) => {
      loadPaneData(p);
    });
    const timer = window.setInterval(() => {
      if (!replayMode) {
        visiblePanes.slice(0, 4).forEach((p) => loadPaneData(p));
      }
    }, 15000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visiblePanes.map((p) => `${p.id}:${p.symbol}:${p.interval}:${p.source}`).join('|'), layout, replayMode]);

  // Replay timer
  useEffect(() => {
    if (!replayMode || !replayPlaying) return;
    const focusedBars = barsByPane[focusedPane.id]?.bars || [];
    const t = window.setInterval(() => {
      setReplayIdx((prev) => {
        if (prev >= focusedBars.length) {
          setReplayPlaying(false);
          return focusedBars.length;
        }
        return prev + 1;
      });
    }, 450);
    return () => window.clearInterval(t);
  }, [replayMode, replayPlaying, barsByPane, focusedPane.id]);

  const updateFocusedPane = (patch: Partial<ChartPaneConfig>, applyAll = false) => {
    setPanes((prev) =>
      prev.map((p) => (applyAll || p.id === focusedPane.id ? { ...p, ...patch } : p))
    );
  };

  const handleSelectSymbol = (sym: string) => {
    updateFocusedPane({ symbol: sym }, syncSymbol);
    onSymbolChange(sym);
    setSymbolPickerOpen(false);
    setSymbolQuery('');
  };

  const handleSelectInterval = (tf: string) => {
    updateFocusedPane({ interval: tf }, syncTf);
  };

  const handleAddIndicator = (id: string) => {
    const def = getIndicatorDef(id);
    if (!def) return;
    const inst = {
      instanceId: `ind_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      id,
      params: { ...def.defaultParams },
      color: def.defaultColor,
      visible: true,
    };
    updateFocusedPane({ indicators: [...focusedPane.indicators, inst] });
  };

  const handleSaveWorkspace = () => {
    const preset: WorkspacePreset = {
      id: `ws_${Date.now()}`,
      name: `${focusedPane.symbol} · ${activeLayout.label}`,
      layout,
      syncSymbol,
      syncTimeframe: syncTf,
      syncCrosshair,
      panes,
      savedAt: Date.now(),
    };
    setWorkspaces((prev) => [preset, ...prev].slice(0, 6));
  };

  const focusedData = barsByPane[focusedPane.id];
  const focusedLastPrice = focusedData?.bars[focusedData.bars.length - 1]?.close ?? tickers.find((t) => t.symbol === focusedPane.symbol)?.price ?? 0;

  const filteredSymbols = SYMBOLS.filter(
    (s) =>
      s.symbol.toLowerCase().includes(symbolQuery.toLowerCase()) ||
      s.name.toLowerCase().includes(symbolQuery.toLowerCase())
  );

  return (
    <div className="flex flex-col h-full min-h-0 bg-slate-50 dark:bg-[#0B0E14]">
      {/* Primary Chart Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 border-b border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
        {/* Symbol Picker Button */}
        <div className="relative">
          <button
            onClick={() => setSymbolPickerOpen((v) => !v)}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded text-xs font-semibold bg-slate-100 dark:bg-[#171D2A] text-slate-900 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-[#1F2633] whitespace-nowrap shrink-0"
          >
            <span>{focusedPane.symbol}</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {focusedLastPrice ? formatPrice(focusedLastPrice, focusedPane.symbol) : '—'}
            </span>
          </button>
          {symbolPickerOpen && (
            <div className="absolute left-0 top-full mt-1 w-72 z-40 rounded-lg border border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] shadow-xl overflow-hidden">
              <div className="p-2 border-b border-slate-200 dark:border-[#1F2633] relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  autoFocus
                  value={symbolQuery}
                  onChange={(e) => setSymbolQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && symbolQuery.trim()) {
                      handleSelectSymbol(symbolQuery.trim().toUpperCase());
                    }
                  }}
                  placeholder={lang === 'ru' ? 'Тикер (BTCUSDT, AAPL, EURUSD)...' : 'Ticker (BTCUSDT, AAPL, EURUSD)...'}
                  className="w-full pl-8 pr-2 py-1.5 text-xs rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#2962FF]"
                />
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1F2633]/60">
                {filteredSymbols.map((s) => (
                  <button
                    key={s.symbol}
                    onClick={() => handleSelectSymbol(s.symbol)}
                    className="w-full flex items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-[#171D2A]"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{s.symbol}</div>
                      <div className="text-[11px] text-slate-500">{s.name}</div>
                    </div>
                    <span className="text-[10px] text-slate-400">{s.exchange}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="h-5 w-px bg-slate-200 dark:bg-[#1F2633] mx-0.5" />

        {/* Quick Timeframes + Dropdown */}
        <div className="flex items-center gap-0.5">
          {QUICK_TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              onClick={() => handleSelectInterval(tf)}
              className={`px-2 py-1 rounded text-xs font-mono whitespace-nowrap shrink-0 transition-colors ${
                focusedPane.interval === tf
                  ? 'bg-[#2962FF]/15 text-[#2962FF] font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#171D2A]'
              }`}
            >
              {tf}
            </button>
          ))}
          <select
            value={TIMEFRAMES.includes(focusedPane.interval) ? focusedPane.interval : 'custom'}
            onChange={(e) => {
              if (e.target.value !== 'custom') handleSelectInterval(e.target.value);
            }}
            className="ml-0.5 px-1.5 py-1 text-xs font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-transparent text-slate-700 dark:text-slate-300"
          >
            {TIMEFRAMES.map((tf) => (
              <option key={tf} value={tf} className="dark:bg-[#111620]">
                {tf}
              </option>
            ))}
          </select>
          <input
            value={customTf}
            onChange={(e) => setCustomTf(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && /^\d+[mhd]$/.test(customTf.trim())) {
                handleSelectInterval(customTf.trim());
                setCustomTf('');
              }
            }}
            placeholder="7m"
            title={lang === 'ru' ? 'Свой интервал (напр. 7m, 3h) + Enter' : 'Custom interval (e.g. 7m, 3h) + Enter'}
            className="w-10 px-1.5 py-1 text-[11px] font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-transparent text-slate-700 dark:text-slate-300 hidden xl:block"
          />
        </div>

        <div className="h-5 w-px bg-slate-200 dark:bg-[#1F2633] mx-0.5" />

        {/* Chart Type */}
        <select
          value={focusedPane.chartType}
          onChange={(e) => updateFocusedPane({ chartType: e.target.value as ChartType })}
          className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14] text-slate-800 dark:text-slate-200"
        >
          {CHART_TYPE_LABELS[lang].map((ct) => (
            <option key={ct.id} value={ct.id}>
              {ct.label}
            </option>
          ))}
        </select>

        {/* Indicators */}
        <button
          onClick={() => setIndModalOpen(true)}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#171D2A] border border-slate-200 dark:border-[#1F2633] whitespace-nowrap shrink-0"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          {lang === 'ru' ? 'Индикаторы' : 'Indicators'} ({focusedPane.indicators.length})
        </button>

        {/* SMC Overlay Toggle */}
        <button
          onClick={() => updateFocusedPane({ showSmcOverlay: !focusedPane.showSmcOverlay })}
          className={`px-2 py-1 rounded text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
            focusedPane.showSmcOverlay
              ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[#A78BFA]'
              : 'border-slate-200 dark:border-[#1F2633] text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#171D2A]'
          }`}
        >
          SMC
        </button>

        {/* Market Replay */}
        <button
          onClick={() => {
            if (!replayMode) {
              const len = focusedData?.bars.length || 120;
              setReplayIdx(Math.max(30, Math.floor(len * 0.6)));
              setReplayMode(true);
            } else {
              setReplayMode(false);
              setReplayPlaying(false);
            }
          }}
          className={`px-2 py-1 rounded text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
            replayMode
              ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
              : 'border-slate-200 dark:border-[#1F2633] text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#171D2A]'
          }`}
        >
          {lang === 'ru' ? 'Реплей' : 'Replay'}
        </button>

        {/* Multi-chart Layout Selector */}
        <div className="flex items-center gap-0.5 ml-auto">
          {LAYOUT_OPTIONS.map((l) => (
            <button
              key={l.id}
              onClick={() => setLayout(l.id)}
              className={`px-2 py-1 rounded text-[11px] font-mono whitespace-nowrap shrink-0 transition-colors ${
                layout === l.id
                  ? 'bg-[#2962FF] text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#171D2A]'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>

        {/* Sync toggles */}
        <div className="hidden 2xl:flex items-center gap-1 text-[11px] border-l border-slate-200 dark:border-[#1F2633] pl-2">
          <button
            onClick={() => setSyncSymbol((v) => !v)}
            className={`px-1.5 py-1 rounded ${syncSymbol ? 'text-[#2962FF] bg-[#2962FF]/10' : 'text-slate-500'}`}
          >
            Sym
          </button>
          <button
            onClick={() => setSyncTf((v) => !v)}
            className={`px-1.5 py-1 rounded ${syncTf ? 'text-[#2962FF] bg-[#2962FF]/10' : 'text-slate-500'}`}
          >
            TF
          </button>
          <button
            onClick={() => setSyncCrosshair((v) => !v)}
            className={`px-1.5 py-1 rounded ${syncCrosshair ? 'text-[#2962FF] bg-[#2962FF]/10' : 'text-slate-500'}`}
          >
            CH
          </button>
        </div>

        <button
          onClick={handleSaveWorkspace}
          title={lang === 'ru' ? 'Сохранить рабочий стол' : 'Save Workspace'}
          className="p-1.5 rounded text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#171D2A]"
        >
          <Save className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onNavigateAi}
          className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium bg-[#2962FF]/12 text-[#2962FF] hover:bg-[#2962FF]/20 whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5" />
          AI
        </button>
        <button
          onClick={() => loadPaneData(focusedPane)}
          className="p-1.5 rounded text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#171D2A]"
          title={lang === 'ru' ? 'Обновить' : 'Refresh'}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${focusedData?.loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Replay Bar */}
      {replayMode && (
        <div className="flex items-center gap-3 px-4 py-1.5 border-b border-slate-200 dark:border-[#1F2633] bg-[#F59E0B]/10 text-xs">
          <span className="font-semibold text-[#F59E0B]">{lang === 'ru' ? 'Режим реплея' : 'Market Replay'}</span>
          <button onClick={() => setReplayPlaying((v) => !v)} className="p-1 rounded bg-white dark:bg-[#111620] border border-slate-200 dark:border-[#1F2633]">
            {replayPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button onClick={() => setReplayIdx((v) => Math.min((focusedData?.bars.length || 1), v + 1))} className="p-1 rounded bg-white dark:bg-[#111620] border border-slate-200 dark:border-[#1F2633]">
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <input
            type="range"
            min={20}
            max={Math.max(21, focusedData?.bars.length || 100)}
            value={replayIdx}
            onChange={(e) => setReplayIdx(Number(e.target.value))}
            className="flex-1 max-w-md accent-[#F59E0B]"
          />
          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
            {replayIdx} / {focusedData?.bars.length || 0}
          </span>
        </div>
      )}

      {/* Main Split: Left Drawing Rail | Multi-Chart Grid | Right Watchlist & Ticket */}
      <div className="flex-1 flex min-h-0">
        {/* Left Drawing Toolbar */}
        <aside className="w-10 shrink-0 border-r border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620] flex flex-col items-center py-2 gap-1 overflow-y-auto">
          {DRAWING_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                title={tool.label}
                onClick={() => setSelectedTool(tool.id)}
                className={`w-7 h-7 flex items-center justify-center rounded transition-colors ${
                  selectedTool === tool.id
                    ? 'bg-[#2962FF] text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#171D2A]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}
          <div className="w-6 h-px bg-slate-200 dark:bg-[#1F2633] my-1" />
          <button
            title={lang === 'ru' ? 'Очистить рисунки инструмента' : 'Clear symbol drawings'}
            onClick={() => setDrawings((prev) => prev.filter((d) => d.symbol !== focusedPane.symbol))}
            className="w-7 h-7 flex items-center justify-center rounded text-slate-500 hover:text-[#F6465D] hover:bg-slate-100 dark:hover:bg-[#171D2A]"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </aside>

        {/* Chart Grid */}
        <div className={`flex-1 grid ${activeLayout.cols} gap-px bg-slate-200 dark:bg-[#1F2633] min-w-0 min-h-0`}>
          {visiblePanes.map((pane) => {
            const data = barsByPane[pane.id];
            const isFocused = pane.id === focusedPane.id;
            const paneBars =
              replayMode && isFocused && data?.bars
                ? data.bars.slice(0, Math.max(20, replayIdx))
                : data?.bars || [];

            return (
              <div
                key={pane.id}
                onClick={() => {
                  setFocusedPaneId(pane.id);
                  if (pane.symbol !== activeSymbol) onSymbolChange(pane.symbol);
                }}
                className={`relative flex flex-col min-w-0 min-h-0 bg-white dark:bg-[#0B0E14] ${
                  activeLayout.count > 1 && isFocused ? 'ring-1 ring-inset ring-[#2962FF]' : ''
                }`}
              >
                {activeLayout.count > 1 && (
                  <div className="flex items-center justify-between px-2 py-0.5 border-b border-slate-100 dark:border-[#1F2633]/80 text-[11px] bg-slate-50 dark:bg-[#111620]">
                    <span className="font-semibold font-mono text-slate-900 dark:text-slate-100">{pane.symbol}</span>
                    <span className="text-slate-500 font-mono">
                      {pane.interval} · {data?.source || '…'}
                    </span>
                  </div>
                )}
                <div className="flex-1 min-h-0 relative">
                  {data?.error && paneBars.length === 0 ? (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-xs text-slate-500">
                      <p className="mb-2">{data.error}</p>
                      <button
                        onClick={() => loadPaneData(pane)}
                        className="px-3 py-1 rounded border border-slate-300 dark:border-[#1F2633] hover:bg-slate-100 dark:hover:bg-[#171D2A]"
                      >
                        {lang === 'ru' ? 'Повторить' : 'Retry'}
                      </button>
                    </div>
                  ) : (
                    <ChartCanvas
                      bars={paneBars}
                      symbol={pane.symbol}
                      interval={pane.interval}
                      chartType={pane.chartType}
                      theme={theme}
                      activeIndicators={pane.indicators}
                      showVolume={pane.showVolume}
                      showSmc={pane.showSmcOverlay}
                      showGrid={pane.showGrid}
                      drawings={drawings}
                      selectedTool={isFocused ? selectedTool : 'cursor'}
                      onAddDrawing={(d) => setDrawings((prev) => [...prev, d])}
                      onCrosshairMove={(t) => {
                        if (syncCrosshair && isFocused) setSyncedTime(t);
                      }}
                      syncedCrosshairTime={syncCrosshair && !isFocused ? syncedTime : null}
                      pinePlots={isFocused ? pinePlots : []}
                      pineSignals={isFocused ? pineSignals : []}
                      compact={activeLayout.count >= 4}
                    />
                  )}
                  {data?.loading && paneBars.length === 0 && (
                    <div className="absolute inset-0 flex items-center justify-center bg-white/60 dark:bg-[#0B0E14]/60 text-xs text-slate-500">
                      {lang === 'ru' ? 'Загрузка...' : 'Loading...'}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Dockable Panel: Watchlist + Quick Paper Order */}
        {rightOpen && (
          <aside className="hidden lg:flex w-64 shrink-0 flex-col border-l border-slate-200 dark:border-[#1F2633] bg-white dark:bg-[#111620]">
            {/* Watchlist */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 dark:border-[#1F2633]">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'ru' ? 'Котировки' : 'Watchlist'}
              </span>
              <button onClick={() => setRightOpen(false)} className="text-[11px] text-slate-400 hover:text-slate-200">
                ×
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1F2633]/60">
              {tickers.map((t) => {
                const pos = t.changePct >= 0;
                const isSel = t.symbol === focusedPane.symbol;
                return (
                  <button
                    key={t.symbol}
                    onClick={() => handleSelectSymbol(t.symbol)}
                    className={`w-full flex items-center justify-between px-3 py-2 text-left transition-colors ${
                      isSel ? 'bg-[#2962FF]/10' : 'hover:bg-slate-50 dark:hover:bg-[#171D2A]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold font-mono text-slate-900 dark:text-slate-100">{t.symbol}</div>
                      <div className="text-[10px] text-slate-500">{t.source}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-xs text-slate-900 dark:text-slate-100">{formatPrice(t.price, t.symbol)}</div>
                      <div className={`text-[10px] ${pos ? 'text-[#089981] dark:text-[#0ECB81]' : 'text-[#F23645] dark:text-[#F6465D]'}`}>
                        {pos ? '+' : ''}{t.changePct.toFixed(2)}%
                      </div>
                    </div>
                  </button>
                );
              })}
              {tickers.length === 0 && (
                <div className="p-4 text-xs text-slate-500 text-center">
                  {lang === 'ru' ? 'Загрузка тикеров...' : 'Loading tickers...'}
                </div>
              )}
            </div>

            {/* Saved Workspaces */}
            {workspaces.length > 0 && (
              <div className="border-t border-slate-200 dark:border-[#1F2633] p-2.5">
                <div className="text-[11px] font-semibold text-slate-500 mb-1.5">
                  {lang === 'ru' ? 'Сохранённые столы' : 'Saved Workspaces'}
                </div>
                <div className="space-y-1 max-h-24 overflow-y-auto">
                  {workspaces.map((ws) => (
                    <button
                      key={ws.id}
                      onClick={() => {
                        setLayout(ws.layout);
                        setPanes(ws.panes);
                      }}
                      className="w-full text-left px-2 py-1 text-[11px] rounded bg-slate-50 dark:bg-[#0B0E14] hover:bg-slate-100 dark:hover:bg-[#171D2A] text-slate-700 dark:text-slate-300 truncate"
                    >
                      {ws.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quick Paper Order Ticket */}
            <div className="border-t border-slate-200 dark:border-[#1F2633] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {lang === 'ru' ? 'Быстрый ордер' : 'Quick Order'}
                </span>
                <span className="text-[10px] text-slate-500">{lang === 'ru' ? 'Симуляция' : 'Paper'}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                <label className="space-y-0.5">
                  <span className="text-slate-500">USD</span>
                  <input
                    type="number"
                    value={orderUsd}
                    onChange={(e) => setOrderUsd(Math.max(50, Number(e.target.value)))}
                    className="w-full px-1.5 py-1 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-slate-500">SL %</span>
                  <input
                    type="number"
                    value={orderSl}
                    step={0.5}
                    onChange={(e) => setOrderSl(Math.max(0.2, Number(e.target.value)))}
                    className="w-full px-1.5 py-1 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-slate-500">TP %</span>
                  <input
                    type="number"
                    value={orderTp}
                    step={0.5}
                    onChange={(e) => setOrderTp(Math.max(0.5, Number(e.target.value)))}
                    className="w-full px-1.5 py-1 font-mono rounded border border-slate-200 dark:border-[#1F2633] bg-slate-50 dark:bg-[#0B0E14]"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  disabled={emergencyStop || !focusedLastPrice}
                  onClick={() => {
                    onQuickOrder('long', focusedPane.symbol, focusedLastPrice, orderUsd, orderSl, orderTp);
                    setOrderFeedback(`BUY ${focusedPane.symbol} @ ${formatPrice(focusedLastPrice, focusedPane.symbol)}`);
                    setTimeout(() => setOrderFeedback(''), 2500);
                  }}
                  className="py-1.5 rounded text-xs font-semibold bg-[#0ECB81] text-[#052e16] hover:opacity-90 disabled:opacity-40"
                >
                  Buy / Long
                </button>
                <button
                  disabled={emergencyStop || !focusedLastPrice}
                  onClick={() => {
                    onQuickOrder('short', focusedPane.symbol, focusedLastPrice, orderUsd, orderSl, orderTp);
                    setOrderFeedback(`SELL ${focusedPane.symbol} @ ${formatPrice(focusedLastPrice, focusedPane.symbol)}`);
                    setTimeout(() => setOrderFeedback(''), 2500);
                  }}
                  className="py-1.5 rounded text-xs font-semibold bg-[#F6465D] text-white hover:opacity-90 disabled:opacity-40"
                >
                  Sell / Short
                </button>
              </div>
              {orderFeedback && (
                <div className="text-[10px] font-mono text-[#0ECB81] text-center">{orderFeedback}</div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Indicators Library Modal */}
      <IndicatorsModal
        open={indModalOpen}
        onClose={() => setIndModalOpen(false)}
        active={focusedPane.indicators}
        onAdd={handleAddIndicator}
        onRemove={(instId) =>
          updateFocusedPane({ indicators: focusedPane.indicators.filter((i) => i.instanceId !== instId) })
        }
        onToggle={(instId) =>
          updateFocusedPane({
            indicators: focusedPane.indicators.map((i) =>
              i.instanceId === instId ? { ...i, visible: !i.visible } : i
            ),
          })
        }
        onUpdateParam={(instId, k, val) =>
          updateFocusedPane({
            indicators: focusedPane.indicators.map((i) =>
              i.instanceId === instId ? { ...i, params: { ...i.params, [k]: val } } : i
            ),
          })
        }
        lang={lang}
      />
    </div>
  );
};
