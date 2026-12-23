import type {
  AIAnalysisResult,
  AIConnectionConfig,
  AIStatusResponse,
  ConnectorStatus,
  DerivativesInfo,
  NewsItem,
  OHLCVBar,
  OrderBookSnapshot,
  TickerItem,
  TradePrint,
} from '../types/trading';

export const DEFAULT_AI_CONFIG: AIConnectionConfig = {
  mode: 'builtin',
  customEndpointUrl: '',
  customModel: 'gemini-helium',
  autoCrossAsset: true,
  feeds: {
    ohlcv: true,
    orderflow: true,
    backtest: true,
    metals: true,
    stocks: true,
    crypto: true,
    forex: true,
    indices: true,
    commodities: true,
    bonds: true,
    news: true,
    macro: true,
  },
};

export interface KlinesResponse {
  symbol: string;
  interval: string;
  source: string;
  fetchedAt: number;
  count: number;
  bars: OHLCVBar[];
}

export async function fetchKlines(
  symbol: string,
  interval = '1h',
  limit = 260,
  source = 'auto'
): Promise<KlinesResponse> {
  const qs = new URLSearchParams({ symbol, interval, limit: String(limit), source });
  const res = await fetch(`/api/market/klines?${qs.toString()}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Failed to load klines (${res.status})`);
  }
  return data as KlinesResponse;
}

export async function fetchTickers(symbols: string[]): Promise<TickerItem[]> {
  if (!symbols.length) return [];
  const qs = new URLSearchParams({ symbols: symbols.join(',') });
  const res = await fetch(`/api/market/tickers?${qs.toString()}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Failed to load tickers (${res.status})`);
  }
  return (data.tickers || []) as TickerItem[];
}

export async function fetchOrderBook(symbol: string, limit = 24): Promise<OrderBookSnapshot> {
  const qs = new URLSearchParams({ symbol, limit: String(limit) });
  const res = await fetch(`/api/market/depth?${qs.toString()}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Order book unavailable (${res.status})`);
  }
  return data as OrderBookSnapshot;
}

export async function fetchRecentTrades(symbol: string, limit = 50): Promise<{ source: string; trades: TradePrint[] }> {
  const qs = new URLSearchParams({ symbol, limit: String(limit) });
  const res = await fetch(`/api/market/trades?${qs.toString()}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Trades unavailable (${res.status})`);
  }
  return { source: data.source || 'unknown', trades: (data.trades || []) as TradePrint[] };
}

export async function fetchDerivatives(symbol: string): Promise<DerivativesInfo> {
  const qs = new URLSearchParams({ symbol });
  const res = await fetch(`/api/market/derivatives?${qs.toString()}`);
  return (await res.json()) as DerivativesInfo;
}

export async function fetchConnectors(): Promise<{ checkedAt: number; connectors: ConnectorStatus[] }> {
  const res = await fetch('/api/market/connectors');
  if (!res.ok) throw new Error('Connector check failed');
  return res.json();
}

export async function testCustomConnector(url: string): Promise<{ ok: boolean; status: number; latencyMs: number; error?: string; host?: string }> {
  const res = await fetch('/api/market/test-connector', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  return res.json();
}

export async function fetchNews(category = 'ALL'): Promise<{ source: string; items: NewsItem[]; message?: string }> {
  const res = await fetch(`/api/market/news?category=${encodeURIComponent(category)}`);
  return res.json();
}

export async function fetchAiStatus(): Promise<AIStatusResponse> {
  const res = await fetch('/api/ai/status');
  if (!res.ok) throw new Error('Failed to load AI status');
  return res.json();
}

export async function testAiConnection(): Promise<{ ok: boolean; model?: string; latencyMs?: number; reply?: string; error?: string }> {
  const res = await fetch('/api/ai/test', { method: 'POST' });
  return res.json();
}

export async function runAiAnalysis(payload: {
  mode?: 'single' | 'macro';
  symbol: string;
  assetClass?: string;
  interval: string;
  lang: 'ru' | 'en';
  candlesSummary: Record<string, unknown>;
  indicators: Record<string, unknown>;
  orderFlow?: Record<string, unknown>;
  derivatives?: Record<string, unknown>;
  backtest?: Record<string, unknown>;
  crossMarket?: Array<Record<string, unknown>>;
  newsHeadlines?: Array<Record<string, unknown>>;
  enabledFeeds?: string[];
}): Promise<{ analysis: AIAnalysisResult; model: string; generatedAt: number }> {
  const res = await fetch('/api/ai/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'AI analysis error');
  return data;
}

export async function sendAiChat(payload: {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  context: Record<string, unknown>;
  lang: 'ru' | 'en';
}): Promise<{ reply: string; model: string }> {
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'AI chat error');
  return data;
}

export async function reviewJournalWithAi(
  entries: unknown[],
  lang: 'ru' | 'en'
): Promise<{ review: string }> {
  const res = await fetch('/api/ai/journal-review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entries, lang }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Journal AI review failed');
  return data;
}

export function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveStored<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}
