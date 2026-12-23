export type Language = 'ru' | 'en';
export type ThemeMode = 'dark' | 'light';

export type NavSection =
  | 'dashboard'
  | 'charts'
  | 'scanner'
  | 'orderflow'
  | 'pine'
  | 'python'
  | 'metatrader'
  | 'backtest'
  | 'bots'
  | 'analytics'
  | 'ai'
  | 'portfolio'
  | 'calendar'
  | 'alerts'
  | 'journal'
  | 'settings';

export type AssetClass = 'crypto' | 'forex' | 'stocks' | 'indices' | 'commodities' | 'bonds';

export interface SymbolInfo {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  exchange: string;
  quote: string;
  precision: number;
}

export interface OHLCVBar {
  time: number; // Unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  quoteVolume: number;
  trades: number;
  takerBuyVolume: number;
}

export interface TickerItem {
  symbol: string;
  price: number;
  change: number;
  changePct: number;
  high24h: number;
  low24h: number;
  volume: number;
  quoteVolume: number;
  source: string;
}

export interface OrderBookLevel {
  price: number;
  size: number;
}

export interface OrderBookSnapshot {
  symbol: string;
  source: string;
  fetchedAt?: number;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  spread: number;
  spreadPct?: number;
  bidVolume?: number;
  askVolume?: number;
  imbalance: number;
  message?: string;
}

export interface TradePrint {
  id: string;
  price: number;
  size: number;
  notional: number;
  time: number;
  side: 'buy' | 'sell';
}

export interface DerivativesInfo {
  symbol: string;
  available: boolean;
  source?: string;
  markPrice?: number;
  indexPrice?: number;
  fundingRate?: number;
  nextFundingTime?: number;
  openInterest?: number;
  reason?: string;
}

export interface ConnectorStatus {
  id: string;
  name: string;
  license: string;
  status: 'online' | 'degraded' | 'offline';
  httpStatus: number;
  latencyMs: number;
  error?: string;
}

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  url: string;
  source: string;
  publishedAt: number;
  categories: string;
}

export type ChartType =
  | 'candlestick'
  | 'hollow'
  | 'bars'
  | 'heikin_ashi'
  | 'line'
  | 'area'
  | 'baseline'
  | 'volume_candles'
  | 'renko'
  | 'range_bars'
  | 'kagi'
  | 'point_figure'
  | 'line_break'
  | 'footprint'
  | 'market_profile'
  | 'volume_profile'
  | 'order_flow';

export type DrawingToolType =
  | 'cursor'
  | 'trendline'
  | 'ray'
  | 'horizontal'
  | 'vertical'
  | 'channel'
  | 'regression'
  | 'fib_retrace'
  | 'fib_ext'
  | 'pitchfork'
  | 'gann'
  | 'rectangle'
  | 'triangle'
  | 'long_pos'
  | 'short_pos'
  | 'price_range'
  | 'date_range'
  | 'text'
  | 'elliott';

export interface DrawingPoint {
  time: number;
  price: number;
}

export interface ChartDrawing {
  id: string;
  symbol: string;
  type: DrawingToolType;
  points: DrawingPoint[];
  color: string;
  lineWidth: number;
  text?: string;
}

export type IndicatorCategory =
  | 'trend'
  | 'momentum'
  | 'volatility'
  | 'volume'
  | 'smc'
  | 'statistical'
  | 'pivots'
  | 'oscillators';

export interface IndicatorDefinition {
  id: string;
  name: string;
  shortName: string;
  category: IndicatorCategory;
  placement: 'overlay' | 'pane';
  engineKey: string;
  defaultParams: Record<string, number>;
  defaultColor: string;
  description: string;
}

export interface ActiveIndicator {
  instanceId: string;
  id: string;
  params: Record<string, number>;
  color: string;
  visible: boolean;
}

export interface ChartPaneConfig {
  id: string;
  symbol: string;
  interval: string;
  chartType: ChartType;
  source: string;
  indicators: ActiveIndicator[];
  showVolume: boolean;
  showSmcOverlay: boolean;
  showGrid: boolean;
}

export type LayoutGrid = '1' | '2h' | '2v' | '4' | '6' | '8' | '12';

export interface WorkspacePreset {
  id: string;
  name: string;
  layout: LayoutGrid;
  syncSymbol: boolean;
  syncTimeframe: boolean;
  syncCrosshair: boolean;
  panes: ChartPaneConfig[];
  savedAt: number;
}

export interface PineScriptItem {
  id: string;
  name: string;
  version: number;
  code: string;
  updatedAt: number;
  history: Array<{ version: number; savedAt: number; code: string }>;
  enabledOnChart: boolean;
}

export interface PineDiagnostic {
  line: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export interface PinePlotOutput {
  title: string;
  color: string;
  values: Array<number | null>;
  placement: 'overlay' | 'pane';
}

export interface PineSignalOutput {
  index: number;
  time: number;
  price: number;
  type: 'buy' | 'sell';
  label: string;
}

export interface PythonScriptItem {
  id: string;
  name: string;
  code: string;
  strategyType: 'ema_cross' | 'rsi_reversion' | 'bb_squeeze' | 'zscore_mean_rev' | 'supertrend_macd';
  params: Record<string, number>;
  updatedAt: number;
}

export interface MT5Artifact {
  id: string;
  fileName: string;
  extension: '.mq4' | '.mq5' | '.ex4' | '.ex5';
  kind: 'EA' | 'Indicator' | 'Script';
  sizeBytes: number;
  version: string;
  notes: string;
  uploadedAt: number;
  codePreview?: string;
}

export interface BacktestConfig {
  symbol: string;
  interval: string;
  strategyId: string;
  initialCapital: number;
  positionSizePct: number;
  commissionPct: number;
  spreadBps: number;
  slippageBps: number;
  stopLossPct: number;
  takeProfitPct: number;
  trailingStopPct: number;
  paramA: number;
  paramB: number;
  paramC: number;
}

export interface BacktestTrade {
  id: number;
  side: 'long' | 'short';
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  qty: number;
  pnl: number;
  pnlPct: number;
  reason: string;
  rMultiple: number;
}

export interface BacktestResult {
  trades: BacktestTrade[];
  equityCurve: Array<{ time: number; equity: number; drawdownPct: number }>;
  metrics: {
    netProfit: number;
    netProfitPct: number;
    grossProfit: number;
    grossLoss: number;
    profitFactor: number;
    winRate: number;
    avgWin: number;
    avgLoss: number;
    riskReward: number;
    maxDrawdown: number;
    maxDrawdownPct: number;
    sharpeRatio: number;
    sortinoRatio: number;
    recoveryFactor: number;
    expectedPayoff: number;
    totalTrades: number;
    avgTrade: number;
    finalEquity: number;
  };
}

export interface TradingBot {
  id: string;
  name: string;
  symbol: string;
  interval: string;
  strategyId: string;
  status: 'running' | 'paused' | 'stopped';
  mode: 'paper';
  allocationUsd: number;
  leverage: number;
  stopLossPct: number;
  takeProfitPct: number;
  orderType: 'market' | 'limit' | 'oco' | 'bracket';
  trailingStop: boolean;
  lastSignal: string;
  realizedPnl: number;
  tradesCount: number;
  createdAt: number;
}

export interface RiskGuardrails {
  emergencyStop: boolean;
  maxDailyLossUsd: number;
  maxDrawdownPct: number;
  maxPositionSizeUsd: number;
  maxOpenPositions: number;
  sessionStartUtc: string;
  sessionEndUtc: string;
  sessionRestrictionEnabled: boolean;
}

export interface PaperPosition {
  id: string;
  symbol: string;
  side: 'long' | 'short';
  qty: number;
  entryPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  trailingPct?: number;
  openedAt: number;
  source: string;
}

export interface AlertRule {
  id: string;
  symbol: string;
  category: 'price' | 'indicator' | 'volume' | 'orderflow' | 'strategy' | 'risk';
  condition: 'above' | 'below' | 'cross_up' | 'cross_down';
  targetValue: number;
  note: string;
  channel: 'inapp' | 'push' | 'sound' | 'telegram' | 'webhook';
  active: boolean;
  triggered: boolean;
  triggeredAt?: number;
  lastPrice?: number;
}

export interface JournalEntry {
  id: string;
  symbol: string;
  side: 'long' | 'short';
  entryPrice: number;
  exitPrice: number;
  qty: number;
  pnl: number;
  rMultiple: number;
  setup: string;
  emotion: 'calm' | 'confident' | 'fomo' | 'hesitant' | 'revenge';
  rating: number;
  notes: string;
  date: string;
}

export interface AuditLogEntry {
  id: string;
  time: number;
  action: string;
  detail: string;
}

export type AIDataFeedKey =
  | 'ohlcv'
  | 'orderflow'
  | 'backtest'
  | 'metals'
  | 'stocks'
  | 'crypto'
  | 'forex'
  | 'indices'
  | 'commodities'
  | 'bonds'
  | 'news'
  | 'macro';

export interface AIConnectionConfig {
  mode: 'builtin' | 'custom_compatible';
  customEndpointUrl: string;
  customModel: string;
  autoCrossAsset: boolean;
  feeds: Record<AIDataFeedKey, boolean>;
}

export interface AIStatusResponse {
  configured: boolean;
  model: string;
  customEndpointConfigured: boolean;
  customModel: string;
  externalKeysConfigured: {
    alphaVantage: boolean;
    twelveData: boolean;
    fmp: boolean;
  };
  availableFeeds: string[];
}

export interface AIAnalysisResult {
  bias: 'bullish' | 'bearish' | 'neutral' | 'range';
  marketRegime: string;
  volatilityOutlook: string;
  macroAlignment?: string;
  summary: string;
  patternsDetected: string[];
  crossMarketInsights?: string[];
  keySupportLevels: string[];
  keyResistanceLevels: string[];
  riskFactors: string[];
  actionableScenarios: string[];
  dataUsed: string[];
}
