import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import net from 'net';
import dns from 'dns/promises';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Shared Gemini client (server-side only)
const geminiApiKey = process.env.GEMINI_API_KEY;
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();

function getCache<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCache<T>(key: string, value: T, ttlMs: number): void {
  if (cache.size > 400) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

interface NormalizedKline {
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

const ALLOWED_SYMBOL_RE = /^[A-Z0-9._^=-]{2,20}$/;

function sanitizeSymbol(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase();
  if (!ALLOWED_SYMBOL_RE.test(cleaned)) return null;
  return cleaned;
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
    if (lower.startsWith('::ffff:')) {
      return isPrivateIp(lower.slice(7));
    }
  }
  return false;
}

async function fetchJson(url: string, timeoutMs = 6000): Promise<unknown> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'User-Agent': 'UTIP-Trading-Platform/1.0',
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Upstream HTTP ${res.status} from ${new URL(url).hostname}`);
  }
  return res.json();
}

function aggregateKlines(bars: NormalizedKline[], bucketSeconds: number): NormalizedKline[] {
  if (!bars.length || bucketSeconds <= 0) return bars;
  const map = new Map<number, NormalizedKline>();
  for (const b of bars) {
    const bucket = Math.floor(b.time / bucketSeconds) * bucketSeconds;
    const prev = map.get(bucket);
    if (!prev) {
      map.set(bucket, { ...b, time: bucket });
    } else {
      prev.high = Math.max(prev.high, b.high);
      prev.low = Math.min(prev.low, b.low);
      prev.close = b.close;
      prev.volume += b.volume;
      prev.quoteVolume += b.quoteVolume;
      prev.trades += b.trades;
      prev.takerBuyVolume += b.takerBuyVolume;
    }
  }
  return Array.from(map.values()).sort((a, b) => a.time - b.time);
}

const BINANCE_SUPPORTED = new Set(['1s', '1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '8h', '12h', '1d', '1w', '1M']);

const INTERVAL_SECONDS: Record<string, number> = {
  '1s': 1,
  '5s': 5,
  '10s': 10,
  '15s': 15,
  '30s': 30,
  '1m': 60,
  '3m': 180,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '45m': 2700,
  '1h': 3600,
  '2h': 7200,
  '4h': 14400,
  '6h': 21600,
  '8h': 28800,
  '12h': 43200,
  '1d': 86400,
  '1w': 604800,
  '1M': 2592000,
};

const BYBIT_INTERVAL_MAP: Record<string, string> = {
  '1m': '1',
  '3m': '3',
  '5m': '5',
  '15m': '15',
  '30m': '30',
  '1h': '60',
  '2h': '120',
  '4h': '240',
  '6h': '360',
  '12h': '720',
  '1d': 'D',
  '1w': 'W',
  '1M': 'M',
};

const OKX_INTERVAL_MAP: Record<string, string> = {
  '1m': '1m',
  '3m': '3m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1H',
  '2h': '2H',
  '4h': '4H',
  '6h': '6H',
  '12h': '12H',
  '1d': '1D',
  '1w': '1W',
  '1M': '1M',
};

const KRAKEN_INTERVAL_MAP: Record<string, number> = {
  '1m': 1,
  '5m': 5,
  '15m': 15,
  '30m': 30,
  '1h': 60,
  '4h': 240,
  '1d': 1440,
  '1w': 10080,
};

function isCryptoSymbol(symbol: string): boolean {
  return (
    symbol.endsWith('USDT') ||
    symbol.endsWith('USDC') ||
    symbol.endsWith('BUSD') ||
    symbol.endsWith('FDUSD') ||
    symbol.endsWith('BTC') ||
    symbol.endsWith('ETH')
  );
}

function toYahooSymbol(symbol: string): string {
  if (symbol.includes('=') || symbol.startsWith('^')) return symbol;
  // Standard forex pairs (6 letters)
  const fxPairs = ['EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'NZDUSD', 'EURGBP', 'EURJPY', 'GBPJPY'];
  if (fxPairs.includes(symbol)) return `${symbol}=X`;
  if (symbol === 'XAUUSD') return 'GC=F';
  if (symbol === 'XAGUSD') return 'SI=F';
  if (symbol === 'COPPER') return 'HG=F';
  if (symbol === 'PLATINUM') return 'PL=F';
  if (symbol === 'PALLADIUM') return 'PA=F';
  if (symbol === 'USOIL' || symbol === 'WTI') return 'CL=F';
  if (symbol === 'BRENT') return 'BZ=F';
  if (symbol === 'NGAS') return 'NG=F';
  if (symbol === 'DXY') return 'DX-Y.NYB';
  if (symbol === 'SPX') return '^GSPC';
  if (symbol === 'NDX') return '^NDX';
  if (symbol === 'DJI') return '^DJI';
  if (symbol === 'VIX') return '^VIX';
  if (symbol === 'US10Y') return '^TNX';
  if (symbol.endsWith('USDT')) return `${symbol.slice(0, -4)}-USD`;
  return symbol;
}

function toOkxInstId(symbol: string): string {
  if (symbol.endsWith('USDT')) return `${symbol.slice(0, -4)}-USDT`;
  if (symbol.endsWith('USDC')) return `${symbol.slice(0, -4)}-USDC`;
  return symbol;
}

async function fetchBinanceKlines(symbol: string, interval: string, limit: number): Promise<NormalizedKline[]> {
  let upstreamInterval = interval;
  let upstreamLimit = Math.min(Math.max(limit, 20), 1000);
  let aggSeconds = 0;

  if (!BINANCE_SUPPORTED.has(interval)) {
    if (['5s', '10s', '15s', '30s'].includes(interval)) {
      upstreamInterval = '1s';
      aggSeconds = INTERVAL_SECONDS[interval];
      upstreamLimit = 1000;
    } else if (interval === '45m') {
      upstreamInterval = '15m';
      aggSeconds = 2700;
      upstreamLimit = Math.min(1000, limit * 3);
    } else {
      const customMatch = interval.match(/^(\d+)([mhd])$/);
      if (customMatch) {
        const val = Number(customMatch[1]);
        const unit = customMatch[2];
        if (unit === 'm') {
          upstreamInterval = val % 5 === 0 ? '5m' : '1m';
          aggSeconds = val * 60;
          upstreamLimit = Math.min(1000, Math.ceil((limit * val) / (upstreamInterval === '5m' ? 5 : 1)));
        } else if (unit === 'h') {
          upstreamInterval = '1h';
          aggSeconds = val * 3600;
          upstreamLimit = Math.min(1000, limit * val);
        } else {
          upstreamInterval = '1d';
          aggSeconds = val * 86400;
          upstreamLimit = Math.min(1000, limit * val);
        }
      } else {
        upstreamInterval = '1h';
      }
    }
  }

  const hosts = ['https://data-api.binance.vision', 'https://api.binance.com'];
  let lastErr: unknown;
  for (const host of hosts) {
    try {
      const url = `${host}/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(upstreamInterval)}&limit=${upstreamLimit}`;
      const raw = (await fetchJson(url, 6000)) as Array<Array<string | number>>;
      let bars: NormalizedKline[] = raw.map((row) => ({
        time: Math.floor(Number(row[0]) / 1000),
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[5]),
        quoteVolume: Number(row[7]),
        trades: Number(row[8]),
        takerBuyVolume: Number(row[9]),
      }));
      if (aggSeconds > 0) {
        bars = aggregateKlines(bars, aggSeconds);
      }
      return bars.slice(-limit);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function fetchBybitKlines(symbol: string, interval: string, limit: number): Promise<NormalizedKline[]> {
  const bybitInt = BYBIT_INTERVAL_MAP[interval] || '60';
  const url = `https://api.bybit.com/v5/market/kline?category=spot&symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(bybitInt)}&limit=${Math.min(limit, 500)}`;
  const raw = (await fetchJson(url, 6000)) as { result?: { list?: string[][] } };
  const list = raw?.result?.list || [];
  return list
    .map((row) => ({
      time: Math.floor(Number(row[0]) / 1000),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
      quoteVolume: Number(row[6]),
      trades: 0,
      takerBuyVolume: Number(row[5]) * 0.5,
    }))
    .reverse();
}

async function fetchOkxKlines(symbol: string, interval: string, limit: number): Promise<NormalizedKline[]> {
  const okxInt = OKX_INTERVAL_MAP[interval] || '1H';
  const instId = toOkxInstId(symbol);
  const url = `https://www.okx.com/api/v5/market/candles?instId=${encodeURIComponent(instId)}&bar=${encodeURIComponent(okxInt)}&limit=${Math.min(limit, 300)}`;
  const raw = (await fetchJson(url, 6000)) as { data?: string[][] };
  const list = raw?.data || [];
  return list
    .map((row) => ({
      time: Math.floor(Number(row[0]) / 1000),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
      quoteVolume: Number(row[6]),
      trades: 0,
      takerBuyVolume: Number(row[5]) * 0.5,
    }))
    .reverse();
}

async function fetchKrakenKlines(symbol: string, interval: string, limit: number): Promise<NormalizedKline[]> {
  const pair = symbol.replace('USDT', 'USD');
  const krakenInt = KRAKEN_INTERVAL_MAP[interval] || 60;
  const url = `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(pair)}&interval=${krakenInt}`;
  const raw = (await fetchJson(url, 6000)) as { result?: Record<string, unknown> };
  const result = raw?.result || {};
  const dataKey = Object.keys(result).find((k) => k !== 'last');
  const rows = (dataKey ? result[dataKey] : []) as Array<Array<string | number>>;
  return rows.slice(-limit).map((r) => ({
    time: Number(r[0]),
    open: Number(r[1]),
    high: Number(r[2]),
    low: Number(r[3]),
    close: Number(r[4]),
    volume: Number(r[6]),
    quoteVolume: Number(r[6]) * Number(r[4]),
    trades: Number(r[7]),
    takerBuyVolume: Number(r[6]) * 0.5,
  }));
}

async function fetchYahooKlines(symbol: string, interval: string, limit: number): Promise<{ bars: NormalizedKline[]; currency?: string; exchange?: string; prevClose?: number }> {
  const ySymbol = toYahooSymbol(symbol);
  let yInt = '1h';
  let yRange = '1mo';
  if (['1m', '3m', '5m'].includes(interval)) {
    yInt = interval === '3m' ? '1m' : interval;
    yRange = '5d';
  } else if (['15m', '30m', '45m'].includes(interval)) {
    yInt = interval === '45m' ? '15m' : interval;
    yRange = '1mo';
  } else if (['1h', '2h', '4h', '6h', '8h', '12h'].includes(interval)) {
    yInt = '60m';
    yRange = '3mo';
  } else if (interval === '1d') {
    yInt = '1d';
    yRange = '2y';
  } else if (interval === '1w') {
    yInt = '1wk';
    yRange = '5y';
  } else if (interval === '1M') {
    yInt = '1mo';
    yRange = '10y';
  } else if (['1s', '5s', '10s', '15s', '30s'].includes(interval)) {
    yInt = '1m';
    yRange = '1d';
  }

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ySymbol)}?range=${yRange}&interval=${yInt}&includePrePost=false`;
  const raw = (await fetchJson(url, 7000)) as {
    chart?: {
      result?: Array<{
        meta?: { currency?: string; exchangeName?: string; chartPreviousClose?: number; regularMarketPrice?: number };
        timestamp?: number[];
        indicators?: {
          quote?: Array<{
            open?: Array<number | null>;
            high?: Array<number | null>;
            low?: Array<number | null>;
            close?: Array<number | null>;
            volume?: Array<number | null>;
          }>;
        };
      }>;
    };
  };

  const res = raw?.chart?.result?.[0];
  if (!res?.timestamp || !res?.indicators?.quote?.[0]) {
    throw new Error(`No Yahoo chart data for ${ySymbol}`);
  }
  const q = res.indicators.quote[0];
  let bars: NormalizedKline[] = [];
  for (let i = 0; i < res.timestamp.length; i++) {
    const o = q.open?.[i];
    const h = q.high?.[i];
    const l = q.low?.[i];
    const c = q.close?.[i];
    if (o == null || h == null || l == null || c == null) continue;
    const v = Number(q.volume?.[i] ?? 0);
    bars.push({
      time: res.timestamp[i],
      open: o,
      high: h,
      low: l,
      close: c,
      volume: v,
      quoteVolume: v * c,
      trades: 0,
      takerBuyVolume: c >= o ? v * 0.56 : v * 0.44,
    });
  }
  if (interval === '3m') bars = aggregateKlines(bars, 180);
  if (interval === '45m') bars = aggregateKlines(bars, 2700);
  if (interval === '2h') bars = aggregateKlines(bars, 7200);
  if (interval === '4h') bars = aggregateKlines(bars, 14400);
  if (interval === '6h') bars = aggregateKlines(bars, 21600);
  if (interval === '8h') bars = aggregateKlines(bars, 28800);
  if (interval === '12h') bars = aggregateKlines(bars, 43200);

  return {
    bars: bars.slice(-limit),
    currency: res.meta?.currency,
    exchange: res.meta?.exchangeName,
    prevClose: res.meta?.chartPreviousClose,
  };
}

const app = express();
app.use(express.json({ limit: '2mb' }));

// Health
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    serverTime: new Date().toISOString(),
    aiConfigured: Boolean(ai),
  });
});

// Live Exchange / Data Connector diagnostics
app.get('/api/market/connectors', async (_req: Request, res: Response) => {
  const cached = getCache<unknown>('connectors');
  if (cached) {
    res.json(cached);
    return;
  }

  const probes = [
    { id: 'binance', name: 'Binance Spot', url: 'https://data-api.binance.vision/api/v3/ping', license: 'Public REST / WS' },
    { id: 'bybit', name: 'Bybit v5', url: 'https://api.bybit.com/v5/market/time', license: 'Public REST / WS' },
    { id: 'okx', name: 'OKX v5', url: 'https://www.okx.com/api/v5/public/time', license: 'Public REST / WS' },
    { id: 'kraken', name: 'Kraken Public', url: 'https://api.kraken.com/0/public/Time', license: 'Public REST / WS' },
    { id: 'coinbase', name: 'Coinbase Exchange', url: 'https://api.coinbase.com/v2/time', license: 'Public REST' },
    { id: 'frankfurter', name: 'Frankfurter ECB FX', url: 'https://api.frankfurter.app/latest?from=USD', license: 'Open Data (MIT)' },
    { id: 'yahoo', name: 'Yahoo Finance Chart', url: 'https://query1.finance.yahoo.com/v8/finance/chart/SPY?range=1d&interval=1h', license: 'Public Feed' },
  ];

  const results = await Promise.all(
    probes.map(async (p) => {
      const start = Date.now();
      try {
        const r = await fetch(p.url, {
          signal: AbortSignal.timeout(4000),
          headers: { 'User-Agent': 'UTIP-Trading-Platform/1.0' },
        });
        return {
          id: p.id,
          name: p.name,
          license: p.license,
          status: r.ok ? 'online' : 'degraded',
          httpStatus: r.status,
          latencyMs: Date.now() - start,
        };
      } catch (err) {
        return {
          id: p.id,
          name: p.name,
          license: p.license,
          status: 'offline',
          httpStatus: 0,
          latencyMs: Date.now() - start,
          error: err instanceof Error ? err.message : 'Unreachable',
        };
      }
    })
  );

  const payload = { checkedAt: Date.now(), connectors: results };
  setCache('connectors', payload, 30000);
  res.json(payload);
});

// Unified OHLCV Klines endpoint with failover
app.get('/api/market/klines', async (req: Request, res: Response) => {
  const symbol = sanitizeSymbol(req.query.symbol || 'BTCUSDT');
  if (!symbol) {
    res.status(400).json({ error: 'Invalid symbol parameter' });
    return;
  }
  const interval = typeof req.query.interval === 'string' ? req.query.interval.trim() : '1h';
  const limit = Math.min(Math.max(Number(req.query.limit || 240), 20), 1000);
  const preferredSource = typeof req.query.source === 'string' ? req.query.source.toLowerCase() : 'auto';
  const cacheKey = `klines:${preferredSource}:${symbol}:${interval}:${limit}`;

  const cached = getCache<unknown>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  const crypto = isCryptoSymbol(symbol);
  const errors: string[] = [];

  const sourcesOrder: string[] = [];
  if (preferredSource !== 'auto') sourcesOrder.push(preferredSource);
  if (crypto) {
    for (const s of ['binance', 'bybit', 'okx', 'kraken', 'yahoo']) {
      if (!sourcesOrder.includes(s)) sourcesOrder.push(s);
    }
  } else {
    if (!sourcesOrder.includes('yahoo')) sourcesOrder.push('yahoo');
  }

  for (const src of sourcesOrder) {
    try {
      let bars: NormalizedKline[] = [];
      let meta: Record<string, unknown> = {};
      if (src === 'binance' && crypto) {
        bars = await fetchBinanceKlines(symbol, interval, limit);
      } else if (src === 'bybit' && crypto) {
        bars = await fetchBybitKlines(symbol, interval, limit);
      } else if (src === 'okx' && crypto) {
        bars = await fetchOkxKlines(symbol, interval, limit);
      } else if (src === 'kraken' && crypto) {
        bars = await fetchKrakenKlines(symbol, interval, limit);
      } else if (src === 'yahoo') {
        const y = await fetchYahooKlines(symbol, interval, limit);
        bars = y.bars;
        meta = { currency: y.currency, exchange: y.exchange, prevClose: y.prevClose };
      } else {
        continue;
      }

      if (bars.length > 0) {
        const payload = {
          symbol,
          interval,
          source: src,
          fetchedAt: Date.now(),
          count: bars.length,
          meta,
          bars,
        };
        const ttl = ['1s', '5s', '10s', '15s', '30s'].includes(interval) ? 1500 : 6000;
        setCache(cacheKey, payload, ttl);
        res.json(payload);
        return;
      }
    } catch (err) {
      errors.push(`${src}: ${err instanceof Error ? err.message : 'failed'}`);
    }
  }

  res.status(502).json({
    error: `Failed to fetch live market data for ${symbol}`,
    details: errors,
  });
});

// Multi-asset live tickers
app.get('/api/market/tickers', async (req: Request, res: Response) => {
  const raw = typeof req.query.symbols === 'string' ? req.query.symbols : '';
  const symbols = raw
    .split(',')
    .map((s) => sanitizeSymbol(s))
    .filter((s): s is string => Boolean(s))
    .slice(0, 40);

  if (symbols.length === 0) {
    res.status(400).json({ error: 'Provide at least one valid symbol' });
    return;
  }

  const cacheKey = `tickers:${symbols.join(',')}`;
  const cached = getCache<unknown>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  const cryptoSyms = symbols.filter(isCryptoSymbol);
  const tradSyms = symbols.filter((s) => !isCryptoSymbol(s));

  const results: Array<{
    symbol: string;
    price: number;
    change: number;
    changePct: number;
    high24h: number;
    low24h: number;
    volume: number;
    quoteVolume: number;
    source: string;
  }> = [];

  if (cryptoSyms.length > 0) {
    try {
      const encoded = encodeURIComponent(JSON.stringify(cryptoSyms));
      const rawData = (await fetchJson(`https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${encoded}`, 6000)) as Array<{
        symbol: string;
        lastPrice: string;
        priceChange: string;
        priceChangePercent: string;
        highPrice: string;
        lowPrice: string;
        volume: string;
        quoteVolume: string;
      }>;
      for (const item of rawData) {
        results.push({
          symbol: item.symbol,
          price: Number(item.lastPrice),
          change: Number(item.priceChange),
          changePct: Number(item.priceChangePercent),
          high24h: Number(item.highPrice),
          low24h: Number(item.lowPrice),
          volume: Number(item.volume),
          quoteVolume: Number(item.quoteVolume),
          source: 'binance',
        });
      }
    } catch {
      // Fallback: Bybit spot tickers
      try {
        const rawBybit = (await fetchJson('https://api.bybit.com/v5/market/tickers?category=spot', 6000)) as {
          result?: { list?: Array<Record<string, string>> };
        };
        const map = new Map<string, Record<string, string>>();
        for (const row of rawBybit?.result?.list || []) {
          map.set(row.symbol, row);
        }
        for (const sym of cryptoSyms) {
          const item = map.get(sym);
          if (!item) continue;
          const last = Number(item.lastPrice);
          const prev = Number(item.prevPrice24h) || last;
          results.push({
            symbol: sym,
            price: last,
            change: last - prev,
            changePct: Number(item.price24hPcnt || 0) * 100,
            high24h: Number(item.highPrice24h || last),
            low24h: Number(item.lowPrice24h || last),
            volume: Number(item.volume24h || 0),
            quoteVolume: Number(item.turnover24h || 0),
            source: 'bybit',
          });
        }
      } catch {
        // Leave missing symbols empty rather than inventing prices
      }
    }
  }

  if (tradSyms.length > 0) {
    const settled = await Promise.allSettled(
      tradSyms.map(async (sym) => {
        const ySym = toYahooSymbol(sym);
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ySym)}?range=2d&interval=1d`;
        const data = (await fetchJson(url, 6000)) as {
          chart?: {
            result?: Array<{
              meta?: {
                regularMarketPrice?: number;
                chartPreviousClose?: number;
                regularMarketDayHigh?: number;
                regularMarketDayLow?: number;
                regularMarketVolume?: number;
              };
            }>;
          };
        };
        const meta = data?.chart?.result?.[0]?.meta;
        if (!meta?.regularMarketPrice) return null;
        const price = meta.regularMarketPrice;
        const prev = meta.chartPreviousClose || price;
        return {
          symbol: sym,
          price,
          change: price - prev,
          changePct: prev ? ((price - prev) / prev) * 100 : 0,
          high24h: meta.regularMarketDayHigh || price,
          low24h: meta.regularMarketDayLow || price,
          volume: meta.regularMarketVolume || 0,
          quoteVolume: (meta.regularMarketVolume || 0) * price,
          source: 'yahoo',
        };
      })
    );
    for (const r of settled) {
      if (r.status === 'fulfilled' && r.value) {
        results.push(r.value);
      }
    }
  }

  const payload = { fetchedAt: Date.now(), tickers: results };
  setCache(cacheKey, payload, 4000);
  res.json(payload);
});

// Live Order Book / Level 2 Depth
app.get('/api/market/depth', async (req: Request, res: Response) => {
  const symbol = sanitizeSymbol(req.query.symbol || 'BTCUSDT');
  if (!symbol) {
    res.status(400).json({ error: 'Invalid symbol' });
    return;
  }
  const limit = Math.min(Math.max(Number(req.query.limit || 25), 5), 100);
  const cacheKey = `depth:${symbol}:${limit}`;
  const cached = getCache<unknown>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  if (!isCryptoSymbol(symbol)) {
    res.json({
      symbol,
      source: 'unavailable',
      message: 'Level 2 order book requires a licensed broker/exchange L2 feed for equities, FX, or futures.',
      bids: [],
      asks: [],
      spread: 0,
      imbalance: 0,
    });
    return;
  }

  try {
    const raw = (await fetchJson(`https://data-api.binance.vision/api/v3/depth?symbol=${encodeURIComponent(symbol)}&limit=${limit}`, 5000)) as {
      bids: string[][];
      asks: string[][];
      lastUpdateId: number;
    };
    const bids = raw.bids.map(([p, q]) => ({ price: Number(p), size: Number(q) }));
    const asks = raw.asks.map(([p, q]) => ({ price: Number(p), size: Number(q) }));
    const bidVol = bids.reduce((acc, b) => acc + b.size, 0);
    const askVol = asks.reduce((acc, a) => acc + a.size, 0);
    const bestBid = bids[0]?.price || 0;
    const bestAsk = asks[0]?.price || 0;
    const payload = {
      symbol,
      source: 'binance',
      fetchedAt: Date.now(),
      lastUpdateId: raw.lastUpdateId,
      bids,
      asks,
      spread: bestAsk && bestBid ? bestAsk - bestBid : 0,
      spreadPct: bestBid ? ((bestAsk - bestBid) / bestBid) * 100 : 0,
      bidVolume: bidVol,
      askVolume: askVol,
      imbalance: bidVol + askVol > 0 ? ((bidVol - askVol) / (bidVol + askVol)) * 100 : 0,
    };
    setCache(cacheKey, payload, 2000);
    res.json(payload);
    return;
  } catch {
    try {
      const rawBybit = (await fetchJson(`https://api.bybit.com/v5/market/orderbook?category=spot&symbol=${encodeURIComponent(symbol)}&limit=${limit}`, 5000)) as {
        result?: { b: string[][]; a: string[][] };
      };
      const bids = (rawBybit?.result?.b || []).map(([p, q]) => ({ price: Number(p), size: Number(q) }));
      const asks = (rawBybit?.result?.a || []).map(([p, q]) => ({ price: Number(p), size: Number(q) }));
      const bidVol = bids.reduce((acc, b) => acc + b.size, 0);
      const askVol = asks.reduce((acc, a) => acc + a.size, 0);
      const bestBid = bids[0]?.price || 0;
      const bestAsk = asks[0]?.price || 0;
      const payload = {
        symbol,
        source: 'bybit',
        fetchedAt: Date.now(),
        bids,
        asks,
        spread: bestAsk && bestBid ? bestAsk - bestBid : 0,
        spreadPct: bestBid ? ((bestAsk - bestBid) / bestBid) * 100 : 0,
        bidVolume: bidVol,
        askVolume: askVol,
        imbalance: bidVol + askVol > 0 ? ((bidVol - askVol) / (bidVol + askVol)) * 100 : 0,
      };
      setCache(cacheKey, payload, 2000);
      res.json(payload);
      return;
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Depth unavailable' });
    }
  }
});

// Live Recent Trades / Time & Sales
app.get('/api/market/trades', async (req: Request, res: Response) => {
  const symbol = sanitizeSymbol(req.query.symbol || 'BTCUSDT');
  if (!symbol) {
    res.status(400).json({ error: 'Invalid symbol' });
    return;
  }
  const limit = Math.min(Math.max(Number(req.query.limit || 60), 10), 200);
  if (!isCryptoSymbol(symbol)) {
    res.json({ symbol, source: 'unavailable', trades: [] });
    return;
  }

  try {
    const raw = (await fetchJson(`https://data-api.binance.vision/api/v3/aggTrades?symbol=${encodeURIComponent(symbol)}&limit=${limit}`, 5000)) as Array<{
      a: number;
      p: string;
      q: string;
      T: number;
      m: boolean;
    }>;
    const trades = raw
      .map((t) => ({
        id: String(t.a),
        price: Number(t.p),
        size: Number(t.q),
        notional: Number(t.p) * Number(t.q),
        time: t.T,
        side: t.m ? 'sell' : 'buy',
      }))
      .reverse();
    res.json({ symbol, source: 'binance', fetchedAt: Date.now(), trades });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Trades unavailable' });
  }
});

// Derivatives: Funding Rate & Open Interest
app.get('/api/market/derivatives', async (req: Request, res: Response) => {
  const symbol = sanitizeSymbol(req.query.symbol || 'BTCUSDT');
  if (!symbol || !isCryptoSymbol(symbol)) {
    res.json({ symbol, available: false, reason: 'Crypto perpetual futures only' });
    return;
  }
  const cacheKey = `deriv:${symbol}`;
  const cached = getCache<unknown>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    const [premRes, oiRes] = await Promise.allSettled([
      fetchJson(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${encodeURIComponent(symbol)}`, 4500),
      fetchJson(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${encodeURIComponent(symbol)}`, 4500),
    ]);
    if (premRes.status !== 'fulfilled') {
      throw new Error('Binance Futures premium index unavailable');
    }
    const prem = premRes.value as {
      markPrice?: string;
      indexPrice?: string;
      lastFundingRate?: string;
      nextFundingTime?: number;
    };
    const oi = oiRes.status === 'fulfilled' ? (oiRes.value as { openInterest?: string }) : null;
    const payload = {
      symbol,
      available: true,
      source: 'binance-futures',
      markPrice: Number(prem.markPrice || 0),
      indexPrice: Number(prem.indexPrice || 0),
      fundingRate: Number(prem.lastFundingRate || 0),
      nextFundingTime: prem.nextFundingTime || 0,
      openInterest: Number(oi?.openInterest || 0),
      fetchedAt: Date.now(),
    };
    setCache(cacheKey, payload, 10000);
    res.json(payload);
  } catch (err) {
    // Fallback to Bybit linear perpetual
    try {
      const bybit = (await fetchJson(`https://api.bybit.com/v5/market/tickers?category=linear&symbol=${encodeURIComponent(symbol)}`, 5000)) as {
        result?: { list?: Array<Record<string, string>> };
      };
      const row = bybit?.result?.list?.[0];
      if (!row) throw new Error('Not listed on Bybit linear');
      const payload = {
        symbol,
        available: true,
        source: 'bybit-linear',
        markPrice: Number(row.markPrice || 0),
        indexPrice: Number(row.indexPrice || 0),
        fundingRate: Number(row.fundingRate || 0),
        nextFundingTime: Number(row.nextFundingTime || 0),
        openInterest: Number(row.openInterest || 0),
        fetchedAt: Date.now(),
      };
      setCache(cacheKey, payload, 10000);
      res.json(payload);
    } catch {
      res.json({
        symbol,
        available: false,
        reason: err instanceof Error ? err.message : 'Derivatives feed unavailable',
      });
    }
  }
});

// Safe Custom Connector URL Ping (SSRF protected)
app.post('/api/market/test-connector', async (req: Request, res: Response) => {
  const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  if (!rawUrl) {
    res.status(400).json({ ok: false, error: 'URL is required' });
    return;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    res.status(400).json({ ok: false, error: 'Malformed URL' });
    return;
  }
  if (!['https:', 'http:'].includes(parsed.protocol)) {
    res.status(400).json({ ok: false, error: 'Only http/https protocols are allowed' });
    return;
  }
  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    res.status(403).json({ ok: false, error: 'Private or loopback hosts are blocked' });
    return;
  }

  try {
    if (net.isIP(hostname) && isPrivateIp(hostname)) {
      res.status(403).json({ ok: false, error: 'Private IP addresses are blocked' });
      return;
    }
    const resolved = await dns.lookup(hostname, { all: true });
    if (resolved.some((entry) => isPrivateIp(entry.address))) {
      res.status(403).json({ ok: false, error: 'Resolved host points to a private network address' });
      return;
    }
  } catch {
    res.status(400).json({ ok: false, error: 'DNS resolution failed' });
    return;
  }

  const start = Date.now();
  try {
    const r = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(4500),
      headers: { 'User-Agent': 'UTIP-Connector-Check/1.0' },
    });
    res.json({
      ok: r.ok || (r.status >= 200 && r.status < 400),
      status: r.status,
      latencyMs: Date.now() - start,
      host: parsed.hostname,
    });
  } catch (err) {
    res.json({
      ok: false,
      status: 0,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Request failed',
    });
  }
});

// Public Crypto News Feed (CoinGecko / CryptoCompare public endpoint if reachable)
app.get('/api/market/news', async (req: Request, res: Response) => {
  const category = typeof req.query.category === 'string' ? req.query.category : 'ALL';
  const cacheKey = `news:${category}`;
  const cached = getCache<unknown>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    const raw = (await fetchJson('https://min-api.cryptocompare.com/data/v2/news/?lang=EN', 5500)) as {
      Data?: Array<{
        id: string;
        title: string;
        body: string;
        url: string;
        source: string;
        published_on: number;
        categories: string;
      }>;
    };
    const items = (raw?.Data || []).slice(0, 30).map((n) => ({
      id: String(n.id),
      title: n.title,
      summary: n.body.slice(0, 220),
      url: n.url && (n.url.startsWith('https://') || n.url.startsWith('http://')) ? n.url : '',
      source: n.source,
      publishedAt: n.published_on * 1000,
      categories: n.categories,
    }));
    const payload = { source: 'cryptocompare', fetchedAt: Date.now(), items };
    setCache(cacheKey, payload, 120000);
    res.json(payload);
  } catch {
    res.json({
      source: 'unavailable',
      fetchedAt: Date.now(),
      items: [],
      message: 'Public news feed unavailable. Configure a licensed provider (Alpha Vantage / FMP / NewsAPI) in Settings.',
    });
  }
});

// AI Server Connection Status (never exposes secret values)
app.get('/api/ai/status', (_req: Request, res: Response) => {
  res.json({
    configured: Boolean(ai),
    model: 'gemini-helium',
    customEndpointConfigured: Boolean(process.env.CUSTOM_AI_BASE_URL),
    customModel: process.env.CUSTOM_AI_MODEL || '',
    externalKeysConfigured: {
      alphaVantage: Boolean(process.env.ALPHAVANTAGE_API_KEY),
      twelveData: Boolean(process.env.TWELVEDATA_API_KEY),
      fmp: Boolean(process.env.FMP_API_KEY),
    },
    availableFeeds: [
      'binance',
      'bybit',
      'okx',
      'kraken',
      'yahoo_stocks_indices_metals',
      'frankfurter_ecb_fx',
      'cryptocompare_news',
      'binance_futures_derivatives',
    ],
  });
});

// Live AI Connection Test (fast ping)
app.post('/api/ai/test', async (_req: Request, res: Response) => {
  if (!ai) {
    res.status(503).json({
      ok: false,
      error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
    });
    return;
  }
  const start = Date.now();
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: 'Reply with exactly: OK',
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });
    res.json({
      ok: true,
      model: 'gemini-helium',
      latencyMs: Date.now() - start,
      reply: (interaction.output_text || 'OK').trim().slice(0, 40),
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'AI ping failed',
    });
  }
});

// Server-side Gemini AI Market & Cross-Asset Analysis
app.post('/api/ai/analyze', async (req: Request, res: Response) => {
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
    });
    return;
  }

  const {
    mode = 'single',
    symbol,
    assetClass,
    interval,
    lang,
    candlesSummary,
    indicators,
    orderFlow,
    derivatives,
    backtest,
    crossMarket,
    newsHeadlines,
    enabledFeeds,
  } = req.body || {};
  const outputLang = lang === 'en' ? 'English' : 'Russian';

  const systemInstruction = `You are a senior multi-asset quantitative strategist and macro analyst embedded inside UTIP (Universal Trading Intelligence Platform).
You analyze ALL financial markets seamlessly: Gold (XAUUSD), Silver (XAGUSD), Copper, Platinum, Palladium, Stocks & ETFs, Indices (SPX, NDX, DJI, VIX, DXY), Forex, Energy (WTI/Brent/Gas), Bonds (US10Y), Crypto, Order Flow, Backtests, and News.
Respond strictly in ${outputLang} using the exact requested JSON schema.
Ground EVERY observation strictly in the provided live API snapshots — NEVER invent prices, levels, or news not present in the input.
When cross-market snapshots (gold, metals, equities, indices, FX, bonds, oil, crypto, news) are supplied, explicitly explain cross-asset relationships (e.g. DXY/US10Y impact on Gold & Silver, VIX/SPX risk-on/risk-off regime, metals divergence, crypto correlation with Nasdaq).
Explicitly state data limitations and risk warnings. Never guarantee profits and always keep analysis advisory only.`;

  const prompt =
    mode === 'macro'
      ? `Generate a comprehensive MULTI-ASSET CROSS-MARKET MACRO BRIEF covering Gold, Silver, Industrial/Precious Metals, Equities/ETFs, Indices/VIX/DXY, Forex, Oil/Gas, US10Y Yields, Crypto, and latest News based strictly on these live API snapshots:

Enabled API Data Feeds:
${JSON.stringify(enabledFeeds || [], null, 2)}

Live Cross-Market Asset Snapshots (Gold, Metals, Stocks, Indices, FX, Commodities, Bonds, Crypto):
${JSON.stringify(crossMarket || [], null, 2)}

Latest News Headlines:
${JSON.stringify(newsHeadlines || [], null, 2)}

Backtest Context (if any):
${JSON.stringify(backtest || {}, null, 2)}`
      : `Analyze the following live multi-source snapshot for ${String(symbol || 'UNKNOWN')} (${String(assetClass || 'asset')}, ${String(interval || '')}):

Enabled API Data Feeds:
${JSON.stringify(enabledFeeds || [], null, 2)}

Target Asset OHLCV Summary:
${JSON.stringify(candlesSummary || {}, null, 2)}

Technical Indicators:
${JSON.stringify(indicators || {}, null, 2)}

Order Flow / Depth Snapshot:
${JSON.stringify(orderFlow || {}, null, 2)}

Derivatives (Funding / Open Interest):
${JSON.stringify(derivatives || {}, null, 2)}

Live Cross-Market Context (Gold, Silver, Metals, Stocks, Indices, VIX, DXY, Oil, US10Y, FX, Crypto):
${JSON.stringify(crossMarket || [], null, 2)}

Latest News Headlines:
${JSON.stringify(newsHeadlines || [], null, 2)}

Backtest Context (if any):
${JSON.stringify(backtest || {}, null, 2)}`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            bias: { type: 'string', enum: ['bullish', 'bearish', 'neutral', 'range'] },
            marketRegime: { type: 'string' },
            volatilityOutlook: { type: 'string' },
            macroAlignment: { type: 'string' },
            summary: { type: 'string' },
            patternsDetected: { type: 'array', items: { type: 'string' } },
            crossMarketInsights: { type: 'array', items: { type: 'string' } },
            keySupportLevels: { type: 'array', items: { type: 'string' } },
            keyResistanceLevels: { type: 'array', items: { type: 'string' } },
            riskFactors: { type: 'array', items: { type: 'string' } },
            actionableScenarios: { type: 'array', items: { type: 'string' } },
            dataUsed: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'bias',
            'marketRegime',
            'volatilityOutlook',
            'macroAlignment',
            'summary',
            'patternsDetected',
            'crossMarketInsights',
            'keySupportLevels',
            'keyResistanceLevels',
            'riskFactors',
            'actionableScenarios',
            'dataUsed',
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{}';
    const analysis = JSON.parse(rawText);
    res.json({ ok: true, model: 'gemini-helium', analysis, generatedAt: Date.now() });
  } catch (err) {
    console.error('AI analyze error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'AI analysis failed',
    });
  }
});

// Server-side Gemini Natural Language Multi-Asset Trading Assistant
app.post('/api/ai/chat', async (req: Request, res: Response) => {
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
    });
    return;
  }

  const { messages, context, lang } = req.body || {};
  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: 'Messages array is required' });
    return;
  }

  const outputLang = lang === 'en' ? 'English' : 'Russian';
  const systemInstruction = `You are the UTIP Multi-Asset Quantitative Research & Trading Assistant. Reply concisely and clearly in ${outputLang}.
You analyze ALL markets: Gold (XAUUSD), Silver (XAGUSD), Copper, Platinum, Palladium, Equities & ETFs (AAPL, NVDA, MSFT, GLD, SPY, QQQ), Indices (SPX, NDX, VIX, DXY), Forex, Energy (WTI/Brent/Gas), Bonds (US10Y), Crypto, News, Smart Money Concepts, Pine Script v5/v6, Python strategies, backtest metrics, Order Flow/DOM imbalances, and risk sizing.
Ground numeric answers strictly in the live workspace API snapshot provided below. Never promise profits and never claim to execute live broker orders automatically.
Current live API context: ${JSON.stringify(context || {}).slice(0, 12000)}`;

  const inputBlocks = messages.slice(-12).map((m: { role?: string; content?: string }) =>
    m.role === 'assistant'
      ? {
          type: 'model_output' as const,
          content: [{ type: 'text' as const, text: String(m.content || '').slice(0, 4000) }],
        }
      : {
          type: 'user_input' as const,
          content: [{ type: 'text' as const, text: String(m.content || '').slice(0, 4000) }],
        }
  );

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: inputBlocks,
      store: false,
    });
    res.json({
      ok: true,
      reply: interaction.output_text || '',
      model: 'gemini-helium',
    });
  } catch (err) {
    console.error('AI chat error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'AI assistant error',
    });
  }
});

// Server-side AI Trading Journal Review
app.post('/api/ai/journal-review', async (req: Request, res: Response) => {
  if (!ai) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured in Settings > Secrets.' });
    return;
  }
  const { entries, lang } = req.body || {};
  const outputLang = lang === 'en' ? 'English' : 'Russian';
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `You are a professional trading performance coach. Review the trader's journal entries strictly based on the provided data and respond in ${outputLang} with concrete behavioral, risk, and execution insights.`,
      input: `Trading Journal entries:\n${JSON.stringify(Array.isArray(entries) ? entries.slice(0, 50) : [], null, 2)}`,
      store: false,
    });
    res.json({ ok: true, review: interaction.output_text || '' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Journal review failed' });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`UTIP server listening on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start UTIP server:', err);
  process.exit(1);
});
