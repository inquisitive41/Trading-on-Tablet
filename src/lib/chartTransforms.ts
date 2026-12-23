import type { ChartType, OHLCVBar } from '../types/trading';

export interface VolumeProfileRow {
  priceLow: number;
  priceHigh: number;
  priceMid: number;
  buyVol: number;
  sellVol: number;
  totalVol: number;
  tpoCount: number;
  isPoc: boolean;
  inValueArea: boolean;
}

export interface VolumeProfileResult {
  rows: VolumeProfileRow[];
  poc: number;
  vah: number;
  val: number;
  maxVol: number;
}

export interface FootprintLevel {
  price: number;
  bidVol: number;
  askVol: number;
  delta: number;
  imbalance: 'buy' | 'sell' | null;
}

export interface FootprintCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  delta: number;
  volume: number;
  levels: FootprintLevel[];
}

export function toHeikinAshi(bars: OHLCVBar[]): OHLCVBar[] {
  const out: OHLCVBar[] = [];
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const haClose = (b.open + b.high + b.low + b.close) / 4;
    const haOpen = i === 0 ? (b.open + b.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2;
    const haHigh = Math.max(b.high, haOpen, haClose);
    const haLow = Math.min(b.low, haOpen, haClose);
    out.push({ ...b, open: haOpen, high: haHigh, low: haLow, close: haClose });
  }
  return out;
}

export function toRenko(bars: OHLCVBar[], brickSize?: number): OHLCVBar[] {
  if (bars.length < 2) return bars;
  const avgRange = bars.reduce((s, b) => s + (b.high - b.low), 0) / bars.length;
  const size = brickSize && brickSize > 0 ? brickSize : Math.max(avgRange * 0.85, bars[0].close * 0.002);
  const out: OHLCVBar[] = [];
  let lastClose = bars[0].close;

  for (const b of bars) {
    while (b.close - lastClose >= size) {
      const next = lastClose + size;
      out.push({ ...b, open: lastClose, high: next, low: lastClose, close: next });
      lastClose = next;
    }
    while (lastClose - b.close >= size) {
      const next = lastClose - size;
      out.push({ ...b, open: lastClose, high: lastClose, low: next, close: next });
      lastClose = next;
    }
  }
  return out.length >= 10 ? out.slice(-bars.length) : bars;
}

export function toRangeBars(bars: OHLCVBar[], rangeSize?: number): OHLCVBar[] {
  if (bars.length < 2) return bars;
  const avgRange = bars.reduce((s, b) => s + (b.high - b.low), 0) / bars.length;
  const target = rangeSize && rangeSize > 0 ? rangeSize : Math.max(avgRange * 1.15, bars[0].close * 0.003);
  const out: OHLCVBar[] = [];
  let cur: OHLCVBar | null = null;
  for (const b of bars) {
    if (!cur) {
      cur = { ...b };
      continue;
    }
    cur.high = Math.max(cur.high, b.high);
    cur.low = Math.min(cur.low, b.low);
    cur.close = b.close;
    cur.volume += b.volume;
    cur.takerBuyVolume += b.takerBuyVolume;
    if (cur.high - cur.low >= target) {
      out.push(cur);
      cur = null;
    }
  }
  if (cur) out.push(cur);
  return out.length >= 10 ? out : bars;
}

export function toLineBreak(bars: OHLCVBar[], lines = 3): OHLCVBar[] {
  if (bars.length < 4) return bars;
  const out: OHLCVBar[] = [bars[0]];
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    const window = out.slice(-lines);
    const maxHigh = Math.max(...window.map((w) => Math.max(w.open, w.close)));
    const minLow = Math.min(...window.map((w) => Math.min(w.open, w.close)));
    const prev = out[out.length - 1];
    if (b.close > maxHigh) {
      out.push({ ...b, open: prev.close, high: b.close, low: prev.close, close: b.close });
    } else if (b.close < minLow) {
      out.push({ ...b, open: prev.close, high: prev.close, low: b.close, close: b.close });
    }
  }
  return out.length >= 8 ? out : bars;
}

export function toKagi(bars: OHLCVBar[], revPct = 0.012): OHLCVBar[] {
  if (bars.length < 4) return bars;
  const out: OHLCVBar[] = [bars[0]];
  let dir = 0;
  let ext = bars[0].close;
  for (let i = 1; i < bars.length; i++) {
    const c = bars[i].close;
    const rev = ext * revPct;
    if (dir === 0) {
      if (c > ext + rev) {
        out.push({ ...bars[i], open: ext, high: c, low: ext, close: c });
        dir = 1;
        ext = c;
      } else if (c < ext - rev) {
        out.push({ ...bars[i], open: ext, high: ext, low: c, close: c });
        dir = -1;
        ext = c;
      }
    } else if (dir === 1) {
      if (c > ext) {
        out[out.length - 1].close = c;
        out[out.length - 1].high = c;
        ext = c;
      } else if (c < ext - rev) {
        out.push({ ...bars[i], open: ext, high: ext, low: c, close: c });
        dir = -1;
        ext = c;
      }
    } else {
      if (c < ext) {
        out[out.length - 1].close = c;
        out[out.length - 1].low = c;
        ext = c;
      } else if (c > ext + rev) {
        out.push({ ...bars[i], open: ext, high: c, low: ext, close: c });
        dir = 1;
        ext = c;
      }
    }
  }
  return out.length >= 6 ? out : bars;
}

export function toPointAndFigure(bars: OHLCVBar[]): OHLCVBar[] {
  return toRenko(bars);
}

export function transformBars(bars: OHLCVBar[], chartType: ChartType): OHLCVBar[] {
  if (chartType === 'heikin_ashi') return toHeikinAshi(bars);
  if (chartType === 'renko') return toRenko(bars);
  if (chartType === 'range_bars') return toRangeBars(bars);
  if (chartType === 'line_break') return toLineBreak(bars);
  if (chartType === 'kagi') return toKagi(bars);
  if (chartType === 'point_figure') return toPointAndFigure(bars);
  return bars;
}

export function computeVolumeProfile(bars: OHLCVBar[], bins = 28): VolumeProfileResult {
  if (bars.length === 0) {
    return { rows: [], poc: 0, vah: 0, val: 0, maxVol: 0 };
  }
  let minP = Infinity;
  let maxP = -Infinity;
  for (const b of bars) {
    if (b.low < minP) minP = b.low;
    if (b.high > maxP) maxP = b.high;
  }
  if (maxP <= minP) maxP = minP + 1;
  const step = (maxP - minP) / bins;

  const rows: VolumeProfileRow[] = Array.from({ length: bins }, (_, i) => ({
    priceLow: minP + i * step,
    priceHigh: minP + (i + 1) * step,
    priceMid: minP + (i + 0.5) * step,
    buyVol: 0,
    sellVol: 0,
    totalVol: 0,
    tpoCount: 0,
    isPoc: false,
    inValueArea: false,
  }));

  for (const b of bars) {
    const startBin = Math.max(0, Math.min(bins - 1, Math.floor((b.low - minP) / step)));
    const endBin = Math.max(0, Math.min(bins - 1, Math.floor((b.high - minP) / step)));
    const span = Math.max(1, endBin - startBin + 1);
    const buy = b.takerBuyVolume || (b.close >= b.open ? b.volume * 0.56 : b.volume * 0.44);
    const sell = Math.max(0, b.volume - buy);
    for (let idx = startBin; idx <= endBin; idx++) {
      rows[idx].buyVol += buy / span;
      rows[idx].sellVol += sell / span;
      rows[idx].totalVol += b.volume / span;
      rows[idx].tpoCount += 1;
    }
  }

  let pocIdx = 0;
  let maxVol = 0;
  let totalAll = 0;
  rows.forEach((r, idx) => {
    totalAll += r.totalVol;
    if (r.totalVol > maxVol) {
      maxVol = r.totalVol;
      pocIdx = idx;
    }
  });
  rows[pocIdx].isPoc = true;
  rows[pocIdx].inValueArea = true;

  // 70% Value Area expansion around POC
  let covered = rows[pocIdx].totalVol;
  let lo = pocIdx;
  let hi = pocIdx;
  while (covered < totalAll * 0.7 && (lo > 0 || hi < bins - 1)) {
    const downVol = lo > 0 ? rows[lo - 1].totalVol : -1;
    const upVol = hi < bins - 1 ? rows[hi + 1].totalVol : -1;
    if (upVol >= downVol && hi < bins - 1) {
      hi++;
      rows[hi].inValueArea = true;
      covered += rows[hi].totalVol;
    } else if (lo > 0) {
      lo--;
      rows[lo].inValueArea = true;
      covered += rows[lo].totalVol;
    } else {
      break;
    }
  }

  return {
    rows,
    poc: rows[pocIdx].priceMid,
    vah: rows[hi].priceHigh,
    val: rows[lo].priceLow,
    maxVol,
  };
}

export function buildFootprintCandles(bars: OHLCVBar[], levelsPerCandle = 7): FootprintCandle[] {
  return bars.map((b) => {
    const range = Math.max(b.high - b.low, b.close * 0.0005);
    const step = range / levelsPerCandle;
    const totalBuy = b.takerBuyVolume || (b.close >= b.open ? b.volume * 0.56 : b.volume * 0.44);
    const totalSell = Math.max(0, b.volume - totalBuy);
    const levels: FootprintLevel[] = [];

    // Weight volume around typical price using deterministic bell curve
    const typical = (b.high + b.low + b.close) / 3;
    let weights = 0;
    const rawW: number[] = [];
    for (let i = 0; i < levelsPerCandle; i++) {
      const p = b.low + (i + 0.5) * step;
      const dist = Math.abs(p - typical) / range;
      const w = Math.exp(-dist * dist * 3.5);
      rawW.push(w);
      weights += w;
    }

    for (let i = 0; i < levelsPerCandle; i++) {
      const p = b.low + (i + 0.5) * step;
      const w = weights > 0 ? rawW[i] / weights : 1 / levelsPerCandle;
      // Skew buy volume slightly higher near close when bullish candle
      const bias = b.close >= b.open ? (i / levelsPerCandle) * 0.35 + 0.82 : (1 - i / levelsPerCandle) * 0.35 + 0.82;
      const askVol = totalBuy * w * bias;
      const bidVol = totalSell * w * (2 - bias);
      const delta = askVol - bidVol;
      let imbalance: 'buy' | 'sell' | null = null;
      if (askVol > bidVol * 2.2 && askVol > 0) imbalance = 'buy';
      else if (bidVol > askVol * 2.2 && bidVol > 0) imbalance = 'sell';
      levels.push({ price: p, bidVol, askVol, delta, imbalance });
    }

    return {
      time: b.time,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
      delta: totalBuy - totalSell,
      volume: b.volume,
      levels: levels.reverse(),
    };
  });
}

export const CHART_TYPE_LABELS: Record<'ru' | 'en', Array<{ id: ChartType; label: string }>> = {
  ru: [
    { id: 'candlestick', label: 'Свечи' },
    { id: 'hollow', label: 'Пустые свечи' },
    { id: 'bars', label: 'Бары OHLC' },
    { id: 'heikin_ashi', label: 'Heikin Ashi' },
    { id: 'volume_candles', label: 'Объёмные свечи' },
    { id: 'line', label: 'Линия' },
    { id: 'area', label: 'Область' },
    { id: 'baseline', label: 'Baseline' },
    { id: 'renko', label: 'Renko' },
    { id: 'range_bars', label: 'Range Bars' },
    { id: 'kagi', label: 'Kagi' },
    { id: 'point_figure', label: 'Point & Figure' },
    { id: 'line_break', label: 'Line Break' },
    { id: 'footprint', label: 'Footprint' },
    { id: 'volume_profile', label: 'Volume Profile' },
    { id: 'market_profile', label: 'Market Profile (TPO)' },
    { id: 'order_flow', label: 'Order Flow' },
  ],
  en: [
    { id: 'candlestick', label: 'Candlesticks' },
    { id: 'hollow', label: 'Hollow Candles' },
    { id: 'bars', label: 'OHLC Bars' },
    { id: 'heikin_ashi', label: 'Heikin Ashi' },
    { id: 'volume_candles', label: 'Volume Candles' },
    { id: 'line', label: 'Line' },
    { id: 'area', label: 'Area' },
    { id: 'baseline', label: 'Baseline' },
    { id: 'renko', label: 'Renko' },
    { id: 'range_bars', label: 'Range Bars' },
    { id: 'kagi', label: 'Kagi' },
    { id: 'point_figure', label: 'Point & Figure' },
    { id: 'line_break', label: 'Line Break' },
    { id: 'footprint', label: 'Footprint' },
    { id: 'volume_profile', label: 'Volume Profile' },
    { id: 'market_profile', label: 'Market Profile (TPO)' },
    { id: 'order_flow', label: 'Order Flow' },
  ],
};
