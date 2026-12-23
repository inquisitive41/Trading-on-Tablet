import type { AssetClass, SymbolInfo } from '../types/trading';

export const SYMBOLS: SymbolInfo[] = [
  // Crypto
  { symbol: 'BTCUSDT', name: 'Bitcoin / Tether', assetClass: 'crypto', exchange: 'Binance', quote: 'USDT', precision: 2 },
  { symbol: 'ETHUSDT', name: 'Ethereum / Tether', assetClass: 'crypto', exchange: 'Binance', quote: 'USDT', precision: 2 },
  { symbol: 'SOLUSDT', name: 'Solana / Tether', assetClass: 'crypto', exchange: 'Binance', quote: 'USDT', precision: 2 },
  { symbol: 'BNBUSDT', name: 'BNB / Tether', assetClass: 'crypto', exchange: 'Binance', quote: 'USDT', precision: 2 },
  { symbol: 'XRPUSDT', name: 'XRP / Tether', assetClass: 'crypto', exchange: 'Binance', quote: 'USDT', precision: 4 },
  { symbol: 'ADAUSDT', name: 'Cardano / Tether', assetClass: 'crypto', exchange: 'Binance', quote: 'USDT', precision: 4 },
  { symbol: 'DOGEUSDT', name: 'Dogecoin / Tether', assetClass: 'crypto', exchange: 'Binance', quote: 'USDT', precision: 5 },
  { symbol: 'AVAXUSDT', name: 'Avalanche / Tether', assetClass: 'crypto', exchange: 'Binance', quote: 'USDT', precision: 2 },
  { symbol: 'LINKUSDT', name: 'Chainlink / Tether', assetClass: 'crypto', exchange: 'Binance', quote: 'USDT', precision: 3 },
  { symbol: 'DOTUSDT', name: 'Polkadot / Tether', assetClass: 'crypto', exchange: 'Binance', quote: 'USDT', precision: 3 },
  { symbol: 'SUIUSDT', name: 'Sui / Tether', assetClass: 'crypto', exchange: 'Binance', quote: 'USDT', precision: 4 },
  { symbol: 'ARBUSDT', name: 'Arbitrum / Tether', assetClass: 'crypto', exchange: 'Binance', quote: 'USDT', precision: 4 },
  // Forex
  { symbol: 'EURUSD', name: 'Euro / US Dollar', assetClass: 'forex', exchange: 'FX', quote: 'USD', precision: 5 },
  { symbol: 'GBPUSD', name: 'British Pound / USD', assetClass: 'forex', exchange: 'FX', quote: 'USD', precision: 5 },
  { symbol: 'USDJPY', name: 'US Dollar / Japanese Yen', assetClass: 'forex', exchange: 'FX', quote: 'JPY', precision: 3 },
  { symbol: 'USDCHF', name: 'US Dollar / Swiss Franc', assetClass: 'forex', exchange: 'FX', quote: 'CHF', precision: 5 },
  { symbol: 'AUDUSD', name: 'Australian Dollar / USD', assetClass: 'forex', exchange: 'FX', quote: 'USD', precision: 5 },
  { symbol: 'USDCAD', name: 'US Dollar / Canadian Dollar', assetClass: 'forex', exchange: 'FX', quote: 'CAD', precision: 5 },
  // Stocks
  { symbol: 'AAPL', name: 'Apple Inc.', assetClass: 'stocks', exchange: 'NASDAQ', quote: 'USD', precision: 2 },
  { symbol: 'NVDA', name: 'NVIDIA Corporation', assetClass: 'stocks', exchange: 'NASDAQ', quote: 'USD', precision: 2 },
  { symbol: 'MSFT', name: 'Microsoft Corp.', assetClass: 'stocks', exchange: 'NASDAQ', quote: 'USD', precision: 2 },
  { symbol: 'TSLA', name: 'Tesla Inc.', assetClass: 'stocks', exchange: 'NASDAQ', quote: 'USD', precision: 2 },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', assetClass: 'stocks', exchange: 'NASDAQ', quote: 'USD', precision: 2 },
  { symbol: 'META', name: 'Meta Platforms Inc.', assetClass: 'stocks', exchange: 'NASDAQ', quote: 'USD', precision: 2 },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', assetClass: 'stocks', exchange: 'NASDAQ', quote: 'USD', precision: 2 },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF', assetClass: 'stocks', exchange: 'NYSE', quote: 'USD', precision: 2 },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust (NDX)', assetClass: 'stocks', exchange: 'NASDAQ', quote: 'USD', precision: 2 },
  { symbol: 'GLD', name: 'SPDR Gold Shares ETF', assetClass: 'stocks', exchange: 'NYSE', quote: 'USD', precision: 2 },
  { symbol: 'SLV', name: 'iShares Silver Trust ETF', assetClass: 'stocks', exchange: 'NYSE', quote: 'USD', precision: 2 },
  { symbol: 'GDX', name: 'VanEck Gold Miners ETF', assetClass: 'stocks', exchange: 'NYSE', quote: 'USD', precision: 2 },
  { symbol: 'JPM', name: 'JPMorgan Chase & Co.', assetClass: 'stocks', exchange: 'NYSE', quote: 'USD', precision: 2 },
  // Indices
  { symbol: 'SPX', name: 'S&P 500 Index', assetClass: 'indices', exchange: 'CBOE', quote: 'USD', precision: 2 },
  { symbol: 'NDX', name: 'NASDAQ 100 Index', assetClass: 'indices', exchange: 'NASDAQ', quote: 'USD', precision: 2 },
  { symbol: 'DJI', name: 'Dow Jones Industrial', assetClass: 'indices', exchange: 'CBOT', quote: 'USD', precision: 2 },
  { symbol: 'VIX', name: 'CBOE Volatility Index', assetClass: 'indices', exchange: 'CBOE', quote: 'IDX', precision: 2 },
  { symbol: 'DXY', name: 'US Dollar Index', assetClass: 'indices', exchange: 'ICE', quote: 'IDX', precision: 2 },
  // Precious Metals, Energy & Commodities
  { symbol: 'XAUUSD', name: 'Gold Futures (Золото)', assetClass: 'commodities', exchange: 'COMEX', quote: 'USD', precision: 2 },
  { symbol: 'XAGUSD', name: 'Silver Futures (Серебро)', assetClass: 'commodities', exchange: 'COMEX', quote: 'USD', precision: 3 },
  { symbol: 'COPPER', name: 'Copper Futures (Медь)', assetClass: 'commodities', exchange: 'COMEX', quote: 'USD', precision: 4 },
  { symbol: 'PLATINUM', name: 'Platinum Futures (Платина)', assetClass: 'commodities', exchange: 'NYMEX', quote: 'USD', precision: 2 },
  { symbol: 'PALLADIUM', name: 'Palladium Futures (Палладий)', assetClass: 'commodities', exchange: 'NYMEX', quote: 'USD', precision: 2 },
  { symbol: 'USOIL', name: 'WTI Crude Oil (Нефть WTI)', assetClass: 'commodities', exchange: 'NYMEX', quote: 'USD', precision: 2 },
  { symbol: 'BRENT', name: 'Brent Crude Oil (Нефть Brent)', assetClass: 'commodities', exchange: 'ICE', quote: 'USD', precision: 2 },
  { symbol: 'NGAS', name: 'Natural Gas Futures (Газ)', assetClass: 'commodities', exchange: 'NYMEX', quote: 'USD', precision: 3 },
  // Bonds
  { symbol: 'US10Y', name: 'US 10Y Treasury Yield', assetClass: 'bonds', exchange: 'CBOE', quote: '%', precision: 3 },
];

export const DEFAULT_WATCHLIST = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'EURUSD',
  'GBPUSD',
  'XAUUSD',
  'AAPL',
  'NVDA',
  'MSFT',
  'SPX',
];

export function getSymbolInfo(symbol: string): SymbolInfo {
  const found = SYMBOLS.find((s) => s.symbol === symbol.toUpperCase());
  if (found) return found;
  return {
    symbol: symbol.toUpperCase(),
    name: symbol.toUpperCase(),
    assetClass: symbol.toUpperCase().endsWith('USDT') ? 'crypto' : 'stocks',
    exchange: 'API',
    quote: 'USD',
    precision: symbol.toUpperCase().endsWith('USDT') ? 2 : 2,
  };
}

export function formatPrice(price: number, symbol?: string): string {
  if (!Number.isFinite(price)) return '—';
  const info = symbol ? getSymbolInfo(symbol) : null;
  let prec = info?.precision ?? 2;
  if (!info) {
    const abs = Math.abs(price);
    if (abs === 0) prec = 2;
    else if (abs < 0.01) prec = 6;
    else if (abs < 1) prec = 4;
    else if (abs < 20) prec = 3;
    else prec = 2;
  }
  return price.toLocaleString('en-US', {
    minimumFractionDigits: prec,
    maximumFractionDigits: prec,
  });
}

export function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toFixed(2);
}

export const ASSET_CLASS_LABELS: Record<'ru' | 'en', Record<AssetClass | 'all', string>> = {
  ru: {
    all: 'Все',
    crypto: 'Крипто',
    forex: 'Forex',
    stocks: 'Акции',
    indices: 'Индексы',
    commodities: 'Сырьё',
    bonds: 'Облигации',
  },
  en: {
    all: 'All',
    crypto: 'Crypto',
    forex: 'Forex',
    stocks: 'Stocks',
    indices: 'Indices',
    commodities: 'Commodities',
    bonds: 'Bonds',
  },
};

export const TIMEFRAMES = [
  '1s', '5s', '10s', '15s', '30s',
  '1m', '3m', '5m', '15m', '30m', '45m',
  '1h', '2h', '4h', '6h', '8h', '12h',
  '1d', '1w', '1M',
];

export const QUICK_TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'];
