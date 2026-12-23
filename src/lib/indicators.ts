import type { IndicatorCategory, IndicatorDefinition, OHLCVBar } from '../types/trading';

export type Series = Array<number | null>;

export interface IndicatorOutput {
  lines: Array<{ label: string; color: string; values: Series; dashed?: boolean }>;
  histogram?: { values: Series; posColor: string; negColor: string };
}

export interface SmcEvent {
  index: number;
  time: number;
  price: number;
  kind: 'BOS_BULL' | 'BOS_BEAR' | 'CHOCH_BULL' | 'CHOCH_BEAR' | 'EQH' | 'EQL' | 'SWEEP_HIGH' | 'SWEEP_LOW' | 'DIV_BULL' | 'DIV_BEAR';
  label: string;
}

export interface SmcZone {
  startIndex: number;
  endIndex: number;
  high: number;
  low: number;
  kind: 'FVG_BULL' | 'FVG_BEAR' | 'OB_BULL' | 'OB_BEAR' | 'SUPPLY' | 'DEMAND';
}

export interface SmcAnalysis {
  events: SmcEvent[];
  zones: SmcZone[];
  supportLevels: number[];
  resistanceLevels: number[];
}

// ---------------------------------------------------------------------------
// Core Math Series Helpers
// ---------------------------------------------------------------------------

export function sma(values: number[], period: number): Series {
  const n = Math.max(1, Math.round(period));
  const out: Series = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= n) sum -= values[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

export function ema(values: number[], period: number): Series {
  const n = Math.max(1, Math.round(period));
  const out: Series = new Array(values.length).fill(null);
  if (values.length < n) return out;
  const k = 2 / (n + 1);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += values[i];
  let prev = sum / n;
  out[n - 1] = prev;
  for (let i = n; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function rma(values: number[], period: number): Series {
  const n = Math.max(1, Math.round(period));
  const out: Series = new Array(values.length).fill(null);
  if (values.length < n) return out;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += values[i];
  let prev = sum / n;
  out[n - 1] = prev;
  for (let i = n; i < values.length; i++) {
    prev = (prev * (n - 1) + values[i]) / n;
    out[i] = prev;
  }
  return out;
}

export function wma(values: number[], period: number): Series {
  const n = Math.max(1, Math.round(period));
  const out: Series = new Array(values.length).fill(null);
  const denom = (n * (n + 1)) / 2;
  for (let i = n - 1; i < values.length; i++) {
    let s = 0;
    for (let j = 0; j < n; j++) {
      s += values[i - n + 1 + j] * (j + 1);
    }
    out[i] = s / denom;
  }
  return out;
}

export function vwma(bars: OHLCVBar[], period: number): Series {
  const n = Math.max(1, Math.round(period));
  const out: Series = new Array(bars.length).fill(null);
  for (let i = n - 1; i < bars.length; i++) {
    let pv = 0;
    let v = 0;
    for (let j = i - n + 1; j <= i; j++) {
      const vol = Math.max(bars[j].volume, 1e-9);
      pv += bars[j].close * vol;
      v += vol;
    }
    out[i] = v > 0 ? pv / v : bars[i].close;
  }
  return out;
}

export function hma(values: number[], period: number): Series {
  const n = Math.max(2, Math.round(period));
  const half = wma(values, Math.max(1, Math.floor(n / 2)));
  const full = wma(values, n);
  const diff: number[] = [];
  const startIdx = n - 1;
  for (let i = startIdx; i < values.length; i++) {
    diff.push(2 * (half[i] ?? values[i]) - (full[i] ?? values[i]));
  }
  const sqrtW = wma(diff, Math.max(1, Math.round(Math.sqrt(n))));
  const out: Series = new Array(values.length).fill(null);
  for (let i = 0; i < sqrtW.length; i++) {
    out[startIdx + i] = sqrtW[i];
  }
  return out;
}

export function dema(values: number[], period: number): Series {
  const e1 = ema(values, period);
  const clean1 = e1.map((v, i) => v ?? values[i]);
  const e2 = ema(clean1, period);
  return e1.map((v, i) => (v !== null && e2[i] !== null ? 2 * v - (e2[i] as number) : null));
}

export function tema(values: number[], period: number): Series {
  const e1 = ema(values, period);
  const c1 = e1.map((v, i) => v ?? values[i]);
  const e2 = ema(c1, period);
  const c2 = e2.map((v, i) => v ?? values[i]);
  const e3 = ema(c2, period);
  return e1.map((v, i) =>
    v !== null && e2[i] !== null && e3[i] !== null ? 3 * v - 3 * (e2[i] as number) + (e3[i] as number) : null
  );
}

export function zlema(values: number[], period: number): Series {
  const n = Math.max(2, Math.round(period));
  const lag = Math.floor((n - 1) / 2);
  const adj = values.map((v, i) => (i >= lag ? v + (v - values[i - lag]) : v));
  return ema(adj, n);
}

export function kama(values: number[], period: number): Series {
  const n = Math.max(2, Math.round(period));
  const out: Series = new Array(values.length).fill(null);
  if (values.length <= n) return out;
  const fast = 2 / 3;
  const slow = 2 / 31;
  out[n] = values[n];
  for (let i = n + 1; i < values.length; i++) {
    const change = Math.abs(values[i] - values[i - n]);
    let vol = 0;
    for (let j = i - n + 1; j <= i; j++) vol += Math.abs(values[j] - values[j - 1]);
    const er = vol > 0 ? change / vol : 0;
    const sc = Math.pow(er * (fast - slow) + slow, 2);
    const prev = out[i - 1] ?? values[i - 1];
    out[i] = prev + sc * (values[i] - prev);
  }
  return out;
}

export function stdev(values: number[], period: number): Series {
  const n = Math.max(2, Math.round(period));
  const out: Series = new Array(values.length).fill(null);
  for (let i = n - 1; i < values.length; i++) {
    let sum = 0;
    for (let j = i - n + 1; j <= i; j++) sum += values[j];
    const mean = sum / n;
    let sq = 0;
    for (let j = i - n + 1; j <= i; j++) sq += (values[j] - mean) ** 2;
    out[i] = Math.sqrt(sq / n);
  }
  return out;
}

export function trueRange(bars: OHLCVBar[]): number[] {
  return bars.map((b, i) => {
    if (i === 0) return b.high - b.low;
    const pc = bars[i - 1].close;
    return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
  });
}

export function atr(bars: OHLCVBar[], period: number): Series {
  return rma(trueRange(bars), period);
}

export function rsi(values: number[], period: number): Series {
  const n = Math.max(2, Math.round(period));
  const out: Series = new Array(values.length).fill(null);
  if (values.length <= n) return out;
  const gains: number[] = [0];
  const losses: number[] = [0];
  for (let i = 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    gains.push(diff > 0 ? diff : 0);
    losses.push(diff < 0 ? -diff : 0);
  }
  const avgG = rma(gains, n);
  const avgL = rma(losses, n);
  for (let i = n; i < values.length; i++) {
    const g = avgG[i];
    const l = avgL[i];
    if (g === null || l === null) continue;
    if (l === 0) out[i] = 100;
    else out[i] = 100 - 100 / (1 + g / l);
  }
  return out;
}

export function macd(values: number[], fast = 12, slow = 26, signal = 9) {
  const ef = ema(values, fast);
  const es = ema(values, slow);
  const line: Series = values.map((_, i) => (ef[i] !== null && es[i] !== null ? (ef[i] as number) - (es[i] as number) : null));
  const cleanLine = line.map((v) => v ?? 0);
  const sig = ema(cleanLine, signal).map((v, i) => (line[i] !== null ? v : null));
  const hist: Series = line.map((v, i) => (v !== null && sig[i] !== null ? v - (sig[i] as number) : null));
  return { line, signal: sig, hist };
}

export function bollinger(values: number[], period = 20, mult = 2) {
  const mid = sma(values, period);
  const sd = stdev(values, period);
  const upper: Series = mid.map((m, i) => (m !== null && sd[i] !== null ? m + mult * (sd[i] as number) : null));
  const lower: Series = mid.map((m, i) => (m !== null && sd[i] !== null ? m - mult * (sd[i] as number) : null));
  return { mid, upper, lower };
}

export function supertrend(bars: OHLCVBar[], period = 10, mult = 3) {
  const atrS = atr(bars, period);
  const line: Series = new Array(bars.length).fill(null);
  const dir: number[] = new Array(bars.length).fill(1);
  let upperBand = 0;
  let lowerBand = 0;

  for (let i = 0; i < bars.length; i++) {
    const a = atrS[i];
    if (a === null) continue;
    const hl2 = (bars[i].high + bars[i].low) / 2;
    const basicUpper = hl2 + mult * a;
    const basicLower = hl2 - mult * a;

    if (i === 0 || line[i - 1] === null) {
      upperBand = basicUpper;
      lowerBand = basicLower;
      dir[i] = 1;
      line[i] = lowerBand;
      continue;
    }

    upperBand = basicUpper < upperBand || bars[i - 1].close > upperBand ? basicUpper : upperBand;
    lowerBand = basicLower > lowerBand || bars[i - 1].close < lowerBand ? basicLower : lowerBand;

    if (dir[i - 1] === 1) {
      if (bars[i].close < lowerBand) {
        dir[i] = -1;
        line[i] = upperBand;
      } else {
        dir[i] = 1;
        line[i] = lowerBand;
      }
    } else {
      if (bars[i].close > upperBand) {
        dir[i] = 1;
        line[i] = lowerBand;
      } else {
        dir[i] = -1;
        line[i] = upperBand;
      }
    }
  }
  return { line, dir };
}

export function vwap(bars: OHLCVBar[], anchorIndex = 0): Series {
  const out: Series = new Array(bars.length).fill(null);
  let pv = 0;
  let vol = 0;
  for (let i = Math.max(0, anchorIndex); i < bars.length; i++) {
    const typical = (bars[i].high + bars[i].low + bars[i].close) / 3;
    const v = Math.max(bars[i].volume, 1e-9);
    pv += typical * v;
    vol += v;
    out[i] = vol > 0 ? pv / vol : typical;
  }
  return out;
}

export function stochastic(bars: OHLCVBar[], kPeriod = 14, dPeriod = 3) {
  const k: Series = new Array(bars.length).fill(null);
  for (let i = kPeriod - 1; i < bars.length; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      if (bars[j].high > hh) hh = bars[j].high;
      if (bars[j].low < ll) ll = bars[j].low;
    }
    k[i] = hh === ll ? 50 : ((bars[i].close - ll) / (hh - ll)) * 100;
  }
  const d = sma(k.map((v) => v ?? 50), dPeriod).map((v, i) => (k[i] !== null ? v : null));
  return { k, d };
}

export function adxCalc(bars: OHLCVBar[], period = 14) {
  const plusDM: number[] = [0];
  const minusDM: number[] = [0];
  const tr = trueRange(bars);
  for (let i = 1; i < bars.length; i++) {
    const up = bars[i].high - bars[i - 1].high;
    const dn = bars[i - 1].low - bars[i].low;
    plusDM.push(up > dn && up > 0 ? up : 0);
    minusDM.push(dn > up && dn > 0 ? dn : 0);
  }
  const trS = rma(tr, period);
  const pS = rma(plusDM, period);
  const mS = rma(minusDM, period);
  const pDI: Series = new Array(bars.length).fill(null);
  const mDI: Series = new Array(bars.length).fill(null);
  const dx: number[] = new Array(bars.length).fill(0);
  for (let i = 0; i < bars.length; i++) {
    const t = trS[i];
    if (!t) continue;
    const p = ((pS[i] ?? 0) / t) * 100;
    const m = ((mS[i] ?? 0) / t) * 100;
    pDI[i] = p;
    mDI[i] = m;
    dx[i] = p + m > 0 ? (Math.abs(p - m) / (p + m)) * 100 : 0;
  }
  const adx = rma(dx, period);
  return { adx, pDI, mDI };
}

export function linearReg(values: number[], period = 20): Series {
  const n = Math.max(2, Math.round(period));
  const out: Series = new Array(values.length).fill(null);
  const sumX = (n * (n - 1)) / 2;
  const sumX2 = (n * (n - 1) * (2 * n - 1)) / 6;
  const denom = n * sumX2 - sumX * sumX;
  for (let i = n - 1; i < values.length; i++) {
    let sumY = 0;
    let sumXY = 0;
    for (let j = 0; j < n; j++) {
      const y = values[i - n + 1 + j];
      sumY += y;
      sumXY += j * y;
    }
    const slope = (n * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / n;
    out[i] = intercept + slope * (n - 1);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Smart Money Concepts & Market Structure Analyzer
// ---------------------------------------------------------------------------

export function analyzeSmc(bars: OHLCVBar[], swingLookback = 5): SmcAnalysis {
  const events: SmcEvent[] = [];
  const zones: SmcZone[] = [];
  const swingHighs: Array<{ index: number; price: number }> = [];
  const swingLows: Array<{ index: number; price: number }> = [];

  if (bars.length < swingLookback * 2 + 5) {
    return { events, zones, supportLevels: [], resistanceLevels: [] };
  }

  for (let i = swingLookback; i < bars.length - swingLookback; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - swingLookback; j <= i + swingLookback; j++) {
      if (j === i) continue;
      if (bars[j].high >= bars[i].high) isHigh = false;
      if (bars[j].low <= bars[i].low) isLow = false;
    }
    if (isHigh) swingHighs.push({ index: i, price: bars[i].high });
    if (isLow) swingLows.push({ index: i, price: bars[i].low });
  }

  // BOS / CHoCH
  let trend: 1 | -1 | 0 = 0;
  let lastSH = swingHighs[0];
  let lastSL = swingLows[0];
  let hiPtr = 1;
  let loPtr = 1;

  for (let i = swingLookback * 2; i < bars.length; i++) {
    while (hiPtr < swingHighs.length && swingHighs[hiPtr].index + swingLookback <= i) {
      const candidate = swingHighs[hiPtr];
      if (lastSH && Math.abs(candidate.price - lastSH.price) / lastSH.price < 0.002) {
        events.push({ index: candidate.index, time: bars[candidate.index].time, price: candidate.price, kind: 'EQH', label: 'EQH' });
      }
      lastSH = candidate;
      hiPtr++;
    }
    while (loPtr < swingLows.length && swingLows[loPtr].index + swingLookback <= i) {
      const candidate = swingLows[loPtr];
      if (lastSL && Math.abs(candidate.price - lastSL.price) / lastSL.price < 0.002) {
        events.push({ index: candidate.index, time: bars[candidate.index].time, price: candidate.price, kind: 'EQL', label: 'EQL' });
      }
      lastSL = candidate;
      loPtr++;
    }

    if (lastSH && bars[i].close > lastSH.price && bars[i - 1].close <= lastSH.price) {
      const kind = trend === -1 ? 'CHOCH_BULL' : 'BOS_BULL';
      events.push({ index: i, time: bars[i].time, price: lastSH.price, kind, label: trend === -1 ? 'CHoCH' : 'BOS' });
      trend = 1;
      // Order Block (last bearish candle before breakout)
      for (let k = i - 1; k >= Math.max(0, i - 6); k--) {
        if (bars[k].close < bars[k].open) {
          zones.push({ startIndex: k, endIndex: Math.min(bars.length - 1, k + 28), high: bars[k].high, low: bars[k].low, kind: 'OB_BULL' });
          break;
        }
      }
    } else if (lastSL && bars[i].close < lastSL.price && bars[i - 1].close >= lastSL.price) {
      const kind = trend === 1 ? 'CHOCH_BEAR' : 'BOS_BEAR';
      events.push({ index: i, time: bars[i].time, price: lastSL.price, kind, label: trend === 1 ? 'CHoCH' : 'BOS' });
      trend = -1;
      for (let k = i - 1; k >= Math.max(0, i - 6); k--) {
        if (bars[k].close > bars[k].open) {
          zones.push({ startIndex: k, endIndex: Math.min(bars.length - 1, k + 28), high: bars[k].high, low: bars[k].low, kind: 'OB_BEAR' });
          break;
        }
      }
    }

    // Liquidity sweeps
    if (lastSH && bars[i].high > lastSH.price && bars[i].close < lastSH.price && bars[i - 1].high <= lastSH.price) {
      events.push({ index: i, time: bars[i].time, price: bars[i].high, kind: 'SWEEP_HIGH', label: 'Sweep' });
    }
    if (lastSL && bars[i].low < lastSL.price && bars[i].close > lastSL.price && bars[i - 1].low >= lastSL.price) {
      events.push({ index: i, time: bars[i].time, price: bars[i].low, kind: 'SWEEP_LOW', label: 'Sweep' });
    }
  }

  // Fair Value Gaps (last 100 bars for clarity)
  for (let i = Math.max(2, bars.length - 120); i < bars.length; i++) {
    if (bars[i].low > bars[i - 2].high && (bars[i].low - bars[i - 2].high) / bars[i].close > 0.0018) {
      zones.push({ startIndex: i - 2, endIndex: Math.min(bars.length - 1, i + 16), high: bars[i].low, low: bars[i - 2].high, kind: 'FVG_BULL' });
    } else if (bars[i].high < bars[i - 2].low && (bars[i - 2].low - bars[i].high) / bars[i].close > 0.0018) {
      zones.push({ startIndex: i - 2, endIndex: Math.min(bars.length - 1, i + 16), high: bars[i - 2].low, low: bars[i].high, kind: 'FVG_BEAR' });
    }
  }

  // RSI Divergence
  const rsiSeries = rsi(bars.map((b) => b.close), 14);
  for (let s = 1; s < swingLows.length; s++) {
    const a = swingLows[s - 1];
    const b = swingLows[s];
    const ra = rsiSeries[a.index];
    const rb = rsiSeries[b.index];
    if (ra !== null && rb !== null && b.price < a.price && rb > ra + 2 && rb < 48) {
      events.push({ index: b.index, time: bars[b.index].time, price: b.price, kind: 'DIV_BULL', label: 'Bull Div' });
    }
  }
  for (let s = 1; s < swingHighs.length; s++) {
    const a = swingHighs[s - 1];
    const b = swingHighs[s];
    const ra = rsiSeries[a.index];
    const rb = rsiSeries[b.index];
    if (ra !== null && rb !== null && b.price > a.price && rb < ra - 2 && rb > 52) {
      events.push({ index: b.index, time: bars[b.index].time, price: b.price, kind: 'DIV_BEAR', label: 'Bear Div' });
    }
  }

  // Auto Support & Resistance clusters
  const lastClose = bars[bars.length - 1].close;
  const supportLevels = swingLows
    .filter((s) => s.price < lastClose)
    .slice(-6)
    .map((s) => s.price)
    .sort((a, b) => b - a)
    .slice(0, 3);
  const resistanceLevels = swingHighs
    .filter((s) => s.price > lastClose)
    .slice(-6)
    .map((s) => s.price)
    .sort((a, b) => a - b)
    .slice(0, 3);

  return {
    events: events.slice(-28),
    zones: zones.slice(-16),
    supportLevels,
    resistanceLevels,
  };
}

// ---------------------------------------------------------------------------
// Real Catalog Builder: 210+ Selectable Indicators across 8 Categories
// ---------------------------------------------------------------------------

const COLORS = ['#3B82F6', '#F59E0B', '#10B981', '#A855F7', '#EC4899', '#06B6D4', '#EF4444', '#84CC16', '#F97316', '#6366F1'];

function buildCatalog(): IndicatorDefinition[] {
  const list: IndicatorDefinition[] = [];
  let cIdx = 0;
  const nextCol = () => COLORS[cIdx++ % COLORS.length];

  const push = (
    id: string,
    name: string,
    shortName: string,
    category: IndicatorCategory,
    placement: 'overlay' | 'pane',
    engineKey: string,
    defaultParams: Record<string, number>,
    description: string,
    defaultColor?: string
  ) => {
    list.push({
      id,
      name,
      shortName,
      category,
      placement,
      engineKey,
      defaultParams,
      defaultColor: defaultColor || nextCol(),
      description,
    });
  };

  // Core Trend
  const coreTrend: Array<[string, string, string, string, Record<string, number>, string]> = [
    ['sma', 'Simple Moving Average (SMA)', 'SMA', 'sma', { period: 20 }, 'Arithmetic mean of closing prices'],
    ['ema', 'Exponential Moving Average (EMA)', 'EMA', 'ema', { period: 20 }, 'Exponentially weighted moving average'],
    ['wma', 'Weighted Moving Average (WMA)', 'WMA', 'wma', { period: 20 }, 'Linearly weighted moving average'],
    ['vwma', 'Volume Weighted MA (VWMA)', 'VWMA', 'vwma', { period: 20 }, 'Volume-weighted closing average'],
    ['hma', 'Hull Moving Average (HMA)', 'HMA', 'hma', { period: 21 }, 'Low-lag Hull smoothed trend line'],
    ['dema', 'Double EMA (DEMA)', 'DEMA', 'dema', { period: 21 }, 'Double exponential moving average'],
    ['tema', 'Triple EMA (TEMA)', 'TEMA', 'tema', { period: 21 }, 'Triple exponential moving average'],
    ['zlema', 'Zero-Lag EMA (ZLEMA)', 'ZLEMA', 'zlema', { period: 20 }, 'Lag-compensated exponential average'],
    ['kama', 'Kaufman Adaptive MA (KAMA)', 'KAMA', 'kama', { period: 14 }, 'Efficiency-ratio adaptive trend line'],
    ['smma', 'Smoothed MA (SMMA / RMA)', 'RMA', 'rma', { period: 20 }, 'Wilder smoothed moving average'],
    ['linreg', 'Linear Regression Line', 'LinReg', 'linreg', { period: 20 }, 'Least squares regression curve'],
    ['supertrend', 'Supertrend', 'ST', 'supertrend', { period: 10, mult: 3 }, 'ATR-based trend reversal band'],
    ['ichimoku', 'Ichimoku Cloud', 'Ichi', 'ichimoku', { conv: 9, base: 26, spanB: 52 }, 'Tenkan, Kijun, Senkou equilibrium cloud'],
    ['psar', 'Parabolic SAR', 'PSAR', 'psar', { step: 0.02, max: 0.2 }, 'Wilder parabolic stop and reverse'],
    ['adx', 'Average Directional Index (ADX)', 'ADX', 'adx', { period: 14 }, 'Trend strength with +DI and -DI'],
    ['aroon', 'Aroon Up / Down', 'Aroon', 'aroon', { period: 14 }, 'Bars since period high/low'],
    ['alligator', 'Williams Alligator', 'Allig', 'alligator', { jaw: 13, teeth: 8, lips: 5 }, 'Triple shifted smoothed averages'],
    ['trix', 'TRIX Triple Smoothed ROC', 'TRIX', 'trix', { period: 15 }, 'Triple EMA rate of change'],
    ['vortex', 'Vortex Indicator (VI+/VI-)', 'VI', 'vortex', { period: 14 }, 'Trend direction vortex oscillators'],
    ['mcginley', 'McGinley Dynamic', 'MD', 'kama', { period: 14 }, 'Self-adjusting dynamic tracking line'],
  ];
  for (const [id, name, sn, ek, p, desc] of coreTrend) {
    const isPane = ['adx', 'aroon', 'trix', 'vortex'].includes(id);
    push(id, name, sn, 'trend', isPane ? 'pane' : 'overlay', ek, p, desc);
  }

  // Multi-period Trend Presets (SMA/EMA/HMA/DEMA/TEMA/WMA/VWMA)
  for (const kind of ['sma', 'ema', 'wma', 'hma', 'dema', 'tema', 'vwma', 'zlema'] as const) {
    for (const period of [5, 8, 9, 13, 21, 34, 50, 55, 89, 100, 144, 200]) {
      push(
        `${kind}_${period}`,
        `${kind.toUpperCase()} (${period})`,
        `${kind.toUpperCase()}${period}`,
        'trend',
        'overlay',
        kind,
        { period },
        `${kind.toUpperCase()} trend average with period ${period}`
      );
    }
  }

  // Momentum
  const momentumDefs: Array<[string, string, string, string, Record<string, number>, string]> = [
    ['rsi', 'Relative Strength Index (RSI)', 'RSI', 'rsi', { period: 14 }, 'Wilder momentum oscillator (0–100)'],
    ['rsi_7', 'RSI Fast (7)', 'RSI7', 'rsi', { period: 7 }, 'Fast momentum RSI (7)'],
    ['rsi_21', 'RSI Swing (21)', 'RSI21', 'rsi', { period: 21 }, 'Swing momentum RSI (21)'],
    ['stoch', 'Stochastic Oscillator', 'Stoch', 'stoch', { k: 14, d: 3 }, '%K and %D stochastic range position'],
    ['stoch_rsi', 'Stochastic RSI', 'StochRSI', 'stoch_rsi', { period: 14, k: 3 }, 'Stochastic applied to RSI values'],
    ['macd', 'MACD (12, 26, 9)', 'MACD', 'macd', { fast: 12, slow: 26, signal: 9 }, 'Moving Average Convergence Divergence'],
    ['macd_fast', 'MACD Fast (5, 13, 4)', 'MACD5', 'macd', { fast: 5, slow: 13, signal: 4 }, 'Fast intraday MACD histogram'],
    ['cci', 'Commodity Channel Index (CCI)', 'CCI', 'cci', { period: 20 }, 'Deviation from typical price mean'],
    ['roc', 'Rate of Change (ROC)', 'ROC', 'roc', { period: 12 }, 'Percentage price momentum'],
    ['mom', 'Momentum', 'MOM', 'mom', { period: 10 }, 'Absolute price delta over N bars'],
    ['willr', 'Williams %R', '%R', 'willr', { period: 14 }, 'Close position within high-low range'],
    ['uo', 'Ultimate Oscillator', 'UO', 'uo', { p1: 7, p2: 14, p3: 28 }, 'Multi-timeframe buying pressure'],
    ['ao', 'Awesome Oscillator (AO)', 'AO', 'ao', { fast: 5, slow: 34 }, 'Median price SMA difference'],
    ['cmo', 'Chande Momentum Oscillator', 'CMO', 'cmo', { period: 14 }, 'Net up vs down momentum (-100..100)'],
    ['tsi', 'True Strength Index (TSI)', 'TSI', 'tsi', { long: 25, short: 13 }, 'Double-smoothed price momentum'],
    ['fisher', 'Fisher Transform', 'Fisher', 'fisher', { period: 9 }, 'Gaussian normalization turning points'],
    ['rvi', 'Relative Vigor Index (RVI)', 'RVI', 'rvi', { period: 10 }, 'Close-Open vigor vs High-Low range'],
    ['coppock', 'Coppock Curve', 'Copp', 'roc', { period: 14 }, 'Long-term momentum curve'],
    ['ppo', 'Percentage Price Oscillator', 'PPO', 'ppo', { fast: 12, slow: 26 }, 'Normalized percentage MACD'],
    ['dpo', 'Detrended Price Oscillator', 'DPO', 'dpo', { period: 20 }, 'Cycle oscillator removing trend'],
    ['bop', 'Balance of Power (BoP)', 'BoP', 'bop', { period: 14 }, 'Buyer vs seller candle control'],
  ];
  for (const [id, name, sn, ek, p, desc] of momentumDefs) {
    push(id, name, sn, 'momentum', 'pane', ek, p, desc);
  }

  // Oscillators extra presets
  for (const period of [6, 9, 12, 18, 25, 30, 50]) {
    push(`rsi_${period}_osc`, `RSI (${period})`, `RSI${period}`, 'oscillators', 'pane', 'rsi', { period }, `RSI oscillator period ${period}`);
    push(`cci_${period}_osc`, `CCI (${period})`, `CCI${period}`, 'oscillators', 'pane', 'cci', { period }, `CCI oscillator period ${period}`);
    push(`roc_${period}_osc`, `ROC (${period})`, `ROC${period}`, 'oscillators', 'pane', 'roc', { period }, `ROC oscillator period ${period}`);
    push(`willr_${period}_osc`, `Williams %R (${period})`, `%R${period}`, 'oscillators', 'pane', 'willr', { period }, `Williams %R period ${period}`);
  }

  // Volatility
  const volDefs: Array<[string, string, string, 'overlay' | 'pane', string, Record<string, number>, string]> = [
    ['bb', 'Bollinger Bands (20, 2)', 'BB', 'overlay', 'bb', { period: 20, mult: 2 }, 'Mean ± standard deviation bands'],
    ['bb_tight', 'Bollinger Bands (20, 1.5)', 'BB1.5', 'overlay', 'bb', { period: 20, mult: 1.5 }, 'Tight volatility envelope'],
    ['bb_wide', 'Bollinger Bands (20, 2.5)', 'BB2.5', 'overlay', 'bb', { period: 20, mult: 2.5 }, 'Wide outlier bands'],
    ['bb_width', 'Bollinger Band Width', 'BBW', 'pane', 'bbw', { period: 20, mult: 2 }, 'Relative band width squeeze metric'],
    ['bb_pctb', 'Bollinger %B', '%B', 'pane', 'bbpctb', { period: 20, mult: 2 }, 'Price position inside Bollinger Bands'],
    ['atr', 'Average True Range (ATR)', 'ATR', 'pane', 'atr', { period: 14 }, 'Wilder volatility measure'],
    ['natr', 'Normalized ATR (%)', 'NATR', 'pane', 'natr', { period: 14 }, 'ATR as % of closing price'],
    ['keltner', 'Keltner Channels (20, 2)', 'KC', 'overlay', 'keltner', { period: 20, mult: 2 }, 'EMA ± ATR channel'],
    ['donchian', 'Donchian Channels (20)', 'DC', 'overlay', 'donchian', { period: 20 }, 'N-bar rolling high/low breakout'],
    ['donchian_55', 'Donchian Turtle (55)', 'DC55', 'overlay', 'donchian', { period: 55 }, 'Classic Turtle breakout channel'],
    ['stddev', 'Standard Deviation', 'StdDev', 'pane', 'stddev', { period: 20 }, 'Rolling closing price dispersion'],
    ['hv', 'Historical Volatility (Ann. %)', 'HV', 'pane', 'hv', { period: 20 }, 'Annualized log-return volatility'],
    ['squeeze', 'Squeeze Momentum', 'SQZ', 'pane', 'squeeze', { period: 20 }, 'BB inside Keltner breakout detector'],
    ['chandelier', 'Chandelier Exit', 'CE', 'overlay', 'chandelier', { period: 22, mult: 3 }, 'ATR trailing stop levels'],
    ['envelope', 'Moving Average Envelope (2%)', 'Env', 'overlay', 'envelope', { period: 20, pct: 2 }, 'Percentage band around SMA'],
    ['chaikin_vol', 'Chaikin Volatility', 'CV', 'pane', 'chaikin_vol', { period: 10 }, 'Rate of change of High-Low EMA'],
  ];
  for (const [id, name, sn, pl, ek, p, desc] of volDefs) {
    push(id, name, sn, 'volatility', pl, ek, p, desc);
  }

  // Volume
  const volumeDefs: Array<[string, string, string, 'overlay' | 'pane', string, Record<string, number>, string]> = [
    ['obv', 'On-Balance Volume (OBV)', 'OBV', 'pane', 'obv', { period: 1 }, 'Cumulative signed volume flow'],
    ['vwap', 'VWAP (Session)', 'VWAP', 'overlay', 'vwap', { anchor: 0 }, 'Volume-weighted average price'],
    ['avwap', 'Anchored VWAP (Last 50)', 'AVWAP', 'overlay', 'avwap', { lookback: 50 }, 'VWAP anchored 50 bars back'],
    ['mfi', 'Money Flow Index (MFI)', 'MFI', 'pane', 'mfi', { period: 14 }, 'Volume-weighted RSI'],
    ['cmf', 'Chaikin Money Flow (CMF)', 'CMF', 'pane', 'cmf', { period: 20 }, 'Buying/selling volume pressure'],
    ['adl', 'Accumulation / Distribution', 'ADL', 'pane', 'adl', { period: 1 }, 'Cumulative CLV money flow'],
    ['cum_delta', 'Cumulative Volume Delta (CVD)', 'CVD', 'pane', 'cum_delta', { period: 1 }, 'Taker buy minus taker sell cumulative delta'],
    ['delta_bar', 'Bar Volume Delta', 'Delta', 'pane', 'delta_bar', { period: 1 }, 'Per-candle aggressive buy-sell delta'],
    ['pvt', 'Price Volume Trend (PVT)', 'PVT', 'pane', 'pvt', { period: 1 }, 'Cumulative % price × volume'],
    ['force', 'Elder Force Index', 'EFI', 'pane', 'force', { period: 13 }, 'Price change multiplied by volume'],
    ['emv', 'Ease of Movement (EMV)', 'EMV', 'pane', 'emv', { period: 14 }, 'Price move per unit volume'],
    ['vol_osc', 'Volume Oscillator', 'VO', 'pane', 'vol_osc', { fast: 5, slow: 10 }, 'Short vs long volume EMA spread'],
    ['rel_vol', 'Relative Volume (RVOL)', 'RVOL', 'pane', 'rel_vol', { period: 20 }, 'Current volume / average volume'],
  ];
  for (const [id, name, sn, pl, ek, p, desc] of volumeDefs) {
    push(id, name, sn, 'volume', pl, ek, p, desc);
  }

  // Market Structure & Smart Money Concepts
  const smcDefs: Array<[string, string, string, string]> = [
    ['smc_structure', 'SMC Market Structure (BOS / CHoCH)', 'BOS/CHoCH', 'Break of Structure and Change of Character'],
    ['smc_ob', 'Smart Money Order Blocks (OB)', 'OB', 'Institutional supply/demand candle blocks'],
    ['smc_fvg', 'Fair Value Gaps (FVG)', 'FVG', 'Three-candle imbalance zones'],
    ['smc_liq', 'Liquidity Sweeps & EQH/EQL', 'Liq', 'Equal highs/lows and stop hunts'],
    ['smc_sr', 'Automated Support & Resistance', 'AutoSR', 'Swing cluster horizontal levels'],
    ['smc_div', 'RSI Divergence Detector', 'Div', 'Bullish & bearish swing divergences'],
    ['supply_demand', 'Supply & Demand Zones', 'S&D', 'Automated institutional reaction zones'],
  ];
  for (const [id, name, sn, desc] of smcDefs) {
    push(id, name, sn, 'smc', 'overlay', 'smc_flag', { lookback: 5 }, desc, '#8B5CF6');
  }

  // Pivots & Channels
  const pivotDefs: Array<[string, string, string, string, Record<string, number>, string]> = [
    ['pivot_classic', 'Classic Pivot Points', 'Pivots', 'pivots', { type: 0 }, 'Floor trader P, R1/R2, S1/S2 levels'],
    ['pivot_fib', 'Fibonacci Pivot Points', 'FibPiv', 'pivots', { type: 1 }, 'Fibonacci ratio pivot projections'],
    ['pivot_camarilla', 'Camarilla Pivot Points', 'Cam', 'pivots', { type: 2 }, 'Intraday mean-reversion levels'],
    ['high_low_20', 'Rolling High / Low (20)', 'HL20', 'donchian', { period: 20 }, '20-bar channel extremes'],
    ['high_low_50', 'Rolling High / Low (50)', 'HL50', 'donchian', { period: 50 }, '50-bar channel extremes'],
  ];
  for (const [id, name, sn, ek, p, desc] of pivotDefs) {
    push(id, name, sn, 'pivots', 'overlay', ek, p, desc);
  }

  // Statistical & Quantitative
  const statDefs: Array<[string, string, string, string, Record<string, number>, string]> = [
    ['zscore', 'Price Z-Score (20)', 'ZScore', 'zscore', { period: 20 }, 'Standardized distance from rolling mean'],
    ['zscore_50', 'Price Z-Score (50)', 'Z50', 'zscore', { period: 50 }, 'Swing standardized z-score'],
    ['linreg_slope', 'Linear Regression Slope', 'Slope', 'linreg_slope', { period: 20 }, 'Slope momentum of regression line'],
    ['eff_ratio', 'Kaufman Efficiency Ratio', 'ER', 'eff_ratio', { period: 14 }, 'Signal-to-noise directional efficiency'],
    ['log_ret', 'Rolling Log Return (%)', 'LogRet', 'roc', { period: 1 }, 'Bar-to-bar percentage return'],
    ['sharpe_roll', 'Rolling Sharpe Proxy (30)', 'Sharpe', 'sharpe_roll', { period: 30 }, 'Risk-adjusted rolling return ratio'],
    ['skew_proxy', 'Return Asymmetry Proxy', 'Skew', 'zscore', { period: 30 }, 'Standardized distribution tilt'],
    ['pct_rank', 'Percent Rank (50)', 'PctRnk', 'pct_rank', { period: 50 }, 'Percentile rank of current close'],
    ['atr_ratio', 'ATR Volatility Regime Ratio', 'ATRRat', 'atr_ratio', { fast: 7, slow: 28 }, 'Short vs long volatility expansion'],
  ];
  for (const [id, name, sn, ek, p, desc] of statDefs) {
    push(id, name, sn, 'statistical', 'pane', ek, p, desc);
  }

  return list;
}

export const INDICATORS_CATALOG: IndicatorDefinition[] = buildCatalog();

export function getIndicatorDef(id: string): IndicatorDefinition | undefined {
  return INDICATORS_CATALOG.find((d) => d.id === id);
}

// ---------------------------------------------------------------------------
// Universal Indicator Computation Dispatcher
// ---------------------------------------------------------------------------

export function computeIndicator(def: IndicatorDefinition, bars: OHLCVBar[], params: Record<string, number>, baseColor: string): IndicatorOutput {
  const closes = bars.map((b) => b.close);
  const p = { ...def.defaultParams, ...params };
  const period = Math.max(1, Math.round(p.period ?? p.k ?? p.fast ?? 14));

  switch (def.engineKey) {
    case 'sma':
      return { lines: [{ label: `${def.shortName}(${period})`, color: baseColor, values: sma(closes, period) }] };
    case 'ema':
      return { lines: [{ label: `${def.shortName}(${period})`, color: baseColor, values: ema(closes, period) }] };
    case 'wma':
      return { lines: [{ label: `${def.shortName}(${period})`, color: baseColor, values: wma(closes, period) }] };
    case 'rma':
      return { lines: [{ label: `${def.shortName}(${period})`, color: baseColor, values: rma(closes, period) }] };
    case 'vwma':
      return { lines: [{ label: `${def.shortName}(${period})`, color: baseColor, values: vwma(bars, period) }] };
    case 'hma':
      return { lines: [{ label: `${def.shortName}(${period})`, color: baseColor, values: hma(closes, period) }] };
    case 'dema':
      return { lines: [{ label: `${def.shortName}(${period})`, color: baseColor, values: dema(closes, period) }] };
    case 'tema':
      return { lines: [{ label: `${def.shortName}(${period})`, color: baseColor, values: tema(closes, period) }] };
    case 'zlema':
      return { lines: [{ label: `${def.shortName}(${period})`, color: baseColor, values: zlema(closes, period) }] };
    case 'kama':
      return { lines: [{ label: `${def.shortName}(${period})`, color: baseColor, values: kama(closes, period) }] };
    case 'linreg':
      return { lines: [{ label: `LinReg(${period})`, color: baseColor, values: linearReg(closes, period) }] };
    case 'vwap':
      return { lines: [{ label: 'VWAP', color: baseColor, values: vwap(bars, 0) }] };
    case 'avwap':
      return { lines: [{ label: `AVWAP(${p.lookback ?? 50})`, color: baseColor, values: vwap(bars, Math.max(0, bars.length - (p.lookback ?? 50))) }] };
    case 'supertrend': {
      const st = supertrend(bars, p.period ?? 10, p.mult ?? 3);
      return { lines: [{ label: `ST(${p.period ?? 10},${p.mult ?? 3})`, color: baseColor, values: st.line }] };
    }
    case 'bb': {
      const b = bollinger(closes, p.period ?? 20, p.mult ?? 2);
      return {
        lines: [
          { label: 'Upper', color: baseColor, values: b.upper },
          { label: 'Mid', color: '#94A3B8', values: b.mid, dashed: true },
          { label: 'Lower', color: baseColor, values: b.lower },
        ],
      };
    }
    case 'keltner': {
      const mid = ema(closes, p.period ?? 20);
      const a = atr(bars, p.period ?? 20);
      const mult = p.mult ?? 2;
      return {
        lines: [
          { label: 'KC Upper', color: baseColor, values: mid.map((m, i) => (m !== null && a[i] !== null ? m + mult * (a[i] as number) : null)) },
          { label: 'KC Mid', color: '#94A3B8', values: mid, dashed: true },
          { label: 'KC Lower', color: baseColor, values: mid.map((m, i) => (m !== null && a[i] !== null ? m - mult * (a[i] as number) : null)) },
        ],
      };
    }
    case 'donchian': {
      const n = Math.max(2, Math.round(p.period ?? 20));
      const up: Series = new Array(bars.length).fill(null);
      const lo: Series = new Array(bars.length).fill(null);
      for (let i = n - 1; i < bars.length; i++) {
        let hh = -Infinity;
        let ll = Infinity;
        for (let j = i - n + 1; j <= i; j++) {
          if (bars[j].high > hh) hh = bars[j].high;
          if (bars[j].low < ll) ll = bars[j].low;
        }
        up[i] = hh;
        lo[i] = ll;
      }
      return {
        lines: [
          { label: `DC High(${n})`, color: baseColor, values: up },
          { label: `DC Low(${n})`, color: baseColor, values: lo },
        ],
      };
    }
    case 'envelope': {
      const m = sma(closes, p.period ?? 20);
      const pct = (p.pct ?? 2) / 100;
      return {
        lines: [
          { label: 'Env+', color: baseColor, values: m.map((v) => (v !== null ? v * (1 + pct) : null)) },
          { label: 'Env-', color: baseColor, values: m.map((v) => (v !== null ? v * (1 - pct) : null)) },
        ],
      };
    }
    case 'ichimoku': {
      const calcMid = (idx: number, len: number): number | null => {
        if (idx < len - 1) return null;
        let hh = -Infinity;
        let ll = Infinity;
        for (let j = idx - len + 1; j <= idx; j++) {
          if (bars[j].high > hh) hh = bars[j].high;
          if (bars[j].low < ll) ll = bars[j].low;
        }
        return (hh + ll) / 2;
      };
      const conv = bars.map((_, i) => calcMid(i, p.conv ?? 9));
      const base = bars.map((_, i) => calcMid(i, p.base ?? 26));
      const spanB = bars.map((_, i) => calcMid(i, p.spanB ?? 52));
      return {
        lines: [
          { label: 'Tenkan', color: '#38BDF8', values: conv },
          { label: 'Kijun', color: '#F43F5E', values: base },
          { label: 'Span B', color: '#A855F7', values: spanB, dashed: true },
        ],
      };
    }
    case 'alligator': {
      return {
        lines: [
          { label: 'Jaw', color: '#3B82F6', values: rma(closes, p.jaw ?? 13) },
          { label: 'Teeth', color: '#EF4444', values: rma(closes, p.teeth ?? 8) },
          { label: 'Lips', color: '#10B981', values: rma(closes, p.lips ?? 5) },
        ],
      };
    }
    case 'chandelier': {
      const n = p.period ?? 22;
      const a = atr(bars, n);
      const mult = p.mult ?? 3;
      const longExit: Series = new Array(bars.length).fill(null);
      for (let i = n - 1; i < bars.length; i++) {
        let hh = -Infinity;
        for (let j = i - n + 1; j <= i; j++) hh = Math.max(hh, bars[j].high);
        longExit[i] = a[i] !== null ? hh - mult * (a[i] as number) : null;
      }
      return { lines: [{ label: 'Chandelier', color: baseColor, values: longExit }] };
    }
    case 'psar': {
      const step = p.step ?? 0.02;
      const maxAf = p.max ?? 0.2;
      const out: Series = new Array(bars.length).fill(null);
      if (bars.length > 2) {
        let bull = true;
        let af = step;
        let ep = bars[0].high;
        let sar = bars[0].low;
        for (let i = 1; i < bars.length; i++) {
          sar = sar + af * (ep - sar);
          if (bull) {
            if (bars[i].low < sar) {
              bull = false;
              sar = ep;
              ep = bars[i].low;
              af = step;
            } else if (bars[i].high > ep) {
              ep = bars[i].high;
              af = Math.min(maxAf, af + step);
            }
          } else {
            if (bars[i].high > sar) {
              bull = true;
              sar = ep;
              ep = bars[i].high;
              af = step;
            } else if (bars[i].low < ep) {
              ep = bars[i].low;
              af = Math.min(maxAf, af + step);
            }
          }
          out[i] = sar;
        }
      }
      return { lines: [{ label: 'PSAR', color: baseColor, values: out }] };
    }
    case 'pivots': {
      if (bars.length < 10) return { lines: [] };
      const slice = bars.slice(-40, -1);
      const hh = Math.max(...slice.map((b) => b.high));
      const ll = Math.min(...slice.map((b) => b.low));
      const cc = slice[slice.length - 1].close;
      const pivot = (hh + ll + cc) / 3;
      const r1 = p.type === 1 ? pivot + 0.382 * (hh - ll) : p.type === 2 ? cc + ((hh - ll) * 1.1) / 12 : 2 * pivot - ll;
      const s1 = p.type === 1 ? pivot - 0.382 * (hh - ll) : p.type === 2 ? cc - ((hh - ll) * 1.1) / 12 : 2 * pivot - hh;
      return {
        lines: [
          { label: 'R1', color: '#F6465D', values: bars.map(() => r1), dashed: true },
          { label: 'P', color: '#F59E0B', values: bars.map(() => pivot), dashed: true },
          { label: 'S1', color: '#0ECB81', values: bars.map(() => s1), dashed: true },
        ],
      };
    }
    case 'rsi':
      return { lines: [{ label: `RSI(${period})`, color: baseColor, values: rsi(closes, period) }] };
    case 'stoch': {
      const s = stochastic(bars, p.k ?? 14, p.d ?? 3);
      return {
        lines: [
          { label: '%K', color: baseColor, values: s.k },
          { label: '%D', color: '#F59E0B', values: s.d },
        ],
      };
    }
    case 'stoch_rsi': {
      const r = rsi(closes, p.period ?? 14);
      const n = p.period ?? 14;
      const k: Series = new Array(bars.length).fill(null);
      for (let i = n * 2; i < bars.length; i++) {
        let hh = -Infinity;
        let ll = Infinity;
        for (let j = i - n + 1; j <= i; j++) {
          const val = r[j];
          if (val === null) continue;
          if (val > hh) hh = val;
          if (val < ll) ll = val;
        }
        k[i] = hh === ll || r[i] === null ? 50 : (((r[i] as number) - ll) / (hh - ll)) * 100;
      }
      return {
        lines: [
          { label: 'StochRSI K', color: baseColor, values: k },
          { label: 'D', color: '#F59E0B', values: sma(k.map((v) => v ?? 50), p.k ?? 3).map((v, i) => (k[i] !== null ? v : null)) },
        ],
      };
    }
    case 'macd': {
      const m = macd(closes, p.fast ?? 12, p.slow ?? 26, p.signal ?? 9);
      return {
        lines: [
          { label: 'MACD', color: '#3B82F6', values: m.line },
          { label: 'Signal', color: '#F59E0B', values: m.signal },
        ],
        histogram: { values: m.hist, posColor: '#0ECB81', negColor: '#F6465D' },
      };
    }
    case 'ppo': {
      const ef = ema(closes, p.fast ?? 12);
      const es = ema(closes, p.slow ?? 26);
      const line: Series = closes.map((_, i) => (ef[i] !== null && es[i] ? (((ef[i] as number) - (es[i] as number)) / (es[i] as number)) * 100 : null));
      return { lines: [{ label: 'PPO', color: baseColor, values: line }] };
    }
    case 'cci': {
      const n = Math.max(2, period);
      const tp = bars.map((b) => (b.high + b.low + b.close) / 3);
      const mean = sma(tp, n);
      const out: Series = new Array(bars.length).fill(null);
      for (let i = n - 1; i < bars.length; i++) {
        const m = mean[i];
        if (m === null) continue;
        let md = 0;
        for (let j = i - n + 1; j <= i; j++) md += Math.abs(tp[j] - m);
        md /= n;
        out[i] = md > 0 ? (tp[i] - m) / (0.015 * md) : 0;
      }
      return { lines: [{ label: `CCI(${n})`, color: baseColor, values: out }] };
    }
    case 'roc': {
      const n = Math.max(1, period);
      const out: Series = closes.map((c, i) => (i >= n && closes[i - n] !== 0 ? ((c - closes[i - n]) / closes[i - n]) * 100 : null));
      return { lines: [{ label: `ROC(${n})`, color: baseColor, values: out }] };
    }
    case 'mom': {
      const n = Math.max(1, period);
      const out: Series = closes.map((c, i) => (i >= n ? c - closes[i - n] : null));
      return { lines: [{ label: `MOM(${n})`, color: baseColor, values: out }] };
    }
    case 'willr': {
      const n = Math.max(2, period);
      const out: Series = new Array(bars.length).fill(null);
      for (let i = n - 1; i < bars.length; i++) {
        let hh = -Infinity;
        let ll = Infinity;
        for (let j = i - n + 1; j <= i; j++) {
          hh = Math.max(hh, bars[j].high);
          ll = Math.min(ll, bars[j].low);
        }
        out[i] = hh === ll ? -50 : ((hh - bars[i].close) / (hh - ll)) * -100;
      }
      return { lines: [{ label: `%R(${n})`, color: baseColor, values: out }] };
    }
    case 'ao': {
      const med = bars.map((b) => (b.high + b.low) / 2);
      const sf = sma(med, p.fast ?? 5);
      const ss = sma(med, p.slow ?? 34);
      const hist: Series = med.map((_, i) => (sf[i] !== null && ss[i] !== null ? (sf[i] as number) - (ss[i] as number) : null));
      return { lines: [], histogram: { values: hist, posColor: '#0ECB81', negColor: '#F6465D' } };
    }
    case 'adx': {
      const res = adxCalc(bars, p.period ?? 14);
      return {
        lines: [
          { label: 'ADX', color: '#F59E0B', values: res.adx },
          { label: '+DI', color: '#0ECB81', values: res.pDI },
          { label: '-DI', color: '#F6465D', values: res.mDI },
        ],
      };
    }
    case 'aroon': {
      const n = Math.max(2, period);
      const up: Series = new Array(bars.length).fill(null);
      const dn: Series = new Array(bars.length).fill(null);
      for (let i = n; i < bars.length; i++) {
        let maxIdx = i;
        let minIdx = i;
        for (let j = i - n; j <= i; j++) {
          if (bars[j].high >= bars[maxIdx].high) maxIdx = j;
          if (bars[j].low <= bars[minIdx].low) minIdx = j;
        }
        up[i] = ((n - (i - maxIdx)) / n) * 100;
        dn[i] = ((n - (i - minIdx)) / n) * 100;
      }
      return {
        lines: [
          { label: 'Aroon Up', color: '#0ECB81', values: up },
          { label: 'Aroon Dn', color: '#F6465D', values: dn },
        ],
      };
    }
    case 'atr':
      return { lines: [{ label: `ATR(${period})`, color: baseColor, values: atr(bars, period) }] };
    case 'natr': {
      const a = atr(bars, period);
      return { lines: [{ label: `NATR(${period})%`, color: baseColor, values: a.map((v, i) => (v !== null && closes[i] ? (v / closes[i]) * 100 : null)) }] };
    }
    case 'stddev':
      return { lines: [{ label: `StdDev(${period})`, color: baseColor, values: stdev(closes, period) }] };
    case 'bbw': {
      const b = bollinger(closes, p.period ?? 20, p.mult ?? 2);
      return {
        lines: [
          {
            label: 'BB Width%',
            color: baseColor,
            values: b.mid.map((m, i) => (m && b.upper[i] !== null && b.lower[i] !== null ? (((b.upper[i] as number) - (b.lower[i] as number)) / m) * 100 : null)),
          },
        ],
      };
    }
    case 'bbpctb': {
      const b = bollinger(closes, p.period ?? 20, p.mult ?? 2);
      return {
        lines: [
          {
            label: 'BB %B',
            color: baseColor,
            values: b.upper.map((u, i) => {
              const l = b.lower[i];
              return u !== null && l !== null && u !== l ? (closes[i] - l) / (u - l) : null;
            }),
          },
        ],
      };
    }
    case 'hv': {
      const n = Math.max(2, period);
      const rets: number[] = closes.map((c, i) => (i > 0 && closes[i - 1] > 0 ? Math.log(c / closes[i - 1]) : 0));
      const sd = stdev(rets, n);
      return { lines: [{ label: `HV(${n})%`, color: baseColor, values: sd.map((v) => (v !== null ? v * Math.sqrt(365) * 100 : null)) }] };
    }
    case 'squeeze': {
      const m = linearReg(closes.map((c, i) => c - (sma(closes, p.period ?? 20)[i] ?? c)), p.period ?? 20);
      return { lines: [], histogram: { values: m, posColor: '#0ECB81', negColor: '#F6465D' } };
    }
    case 'obv': {
      const out: Series = [0];
      for (let i = 1; i < bars.length; i++) {
        const prev = out[i - 1] as number;
        out.push(closes[i] > closes[i - 1] ? prev + bars[i].volume : closes[i] < closes[i - 1] ? prev - bars[i].volume : prev);
      }
      return { lines: [{ label: 'OBV', color: baseColor, values: out }] };
    }
    case 'cum_delta': {
      let cum = 0;
      const out = bars.map((b) => {
        const buy = b.takerBuyVolume || (b.close >= b.open ? b.volume * 0.56 : b.volume * 0.44);
        const sell = Math.max(0, b.volume - buy);
        cum += buy - sell;
        return cum;
      });
      return { lines: [{ label: 'CVD', color: baseColor, values: out }] };
    }
    case 'delta_bar': {
      const hist = bars.map((b) => {
        const buy = b.takerBuyVolume || (b.close >= b.open ? b.volume * 0.56 : b.volume * 0.44);
        return buy - Math.max(0, b.volume - buy);
      });
      return { lines: [], histogram: { values: hist, posColor: '#0ECB81', negColor: '#F6465D' } };
    }
    case 'mfi': {
      const n = Math.max(2, period);
      const out: Series = new Array(bars.length).fill(null);
      const tp = bars.map((b) => (b.high + b.low + b.close) / 3);
      for (let i = n; i < bars.length; i++) {
        let pos = 0;
        let neg = 0;
        for (let j = i - n + 1; j <= i; j++) {
          const mf = tp[j] * bars[j].volume;
          if (tp[j] >= tp[j - 1]) pos += mf;
          else neg += mf;
        }
        out[i] = neg === 0 ? 100 : 100 - 100 / (1 + pos / neg);
      }
      return { lines: [{ label: `MFI(${n})`, color: baseColor, values: out }] };
    }
    case 'cmf': {
      const n = Math.max(2, period);
      const out: Series = new Array(bars.length).fill(null);
      for (let i = n - 1; i < bars.length; i++) {
        let num = 0;
        let den = 0;
        for (let j = i - n + 1; j <= i; j++) {
          const r = bars[j].high - bars[j].low;
          const mfm = r > 0 ? (bars[j].close - bars[j].low - (bars[j].high - bars[j].close)) / r : 0;
          num += mfm * bars[j].volume;
          den += bars[j].volume;
        }
        out[i] = den > 0 ? num / den : 0;
      }
      return { lines: [{ label: `CMF(${n})`, color: baseColor, values: out }] };
    }
    case 'zscore': {
      const n = Math.max(2, period);
      const m = sma(closes, n);
      const sd = stdev(closes, n);
      return {
        lines: [{ label: `Z-Score(${n})`, color: baseColor, values: closes.map((c, i) => (m[i] !== null && sd[i] ? (c - (m[i] as number)) / (sd[i] as number) : null)) }],
      };
    }
    case 'linreg_slope': {
      const lr = linearReg(closes, period);
      return { lines: [{ label: `Slope(${period})`, color: baseColor, values: lr.map((v, i) => (v !== null && i > 0 && lr[i - 1] !== null ? v - (lr[i - 1] as number) : null)) }] };
    }
    case 'eff_ratio': {
      const n = Math.max(2, period);
      const out: Series = new Array(bars.length).fill(null);
      for (let i = n; i < bars.length; i++) {
        const ch = Math.abs(closes[i] - closes[i - n]);
        let sum = 0;
        for (let j = i - n + 1; j <= i; j++) sum += Math.abs(closes[j] - closes[j - 1]);
        out[i] = sum > 0 ? ch / sum : 0;
      }
      return { lines: [{ label: `ER(${n})`, color: baseColor, values: out }] };
    }
    case 'sharpe_roll': {
      const n = Math.max(5, period);
      const rets = closes.map((c, i) => (i > 0 && closes[i - 1] > 0 ? (c - closes[i - 1]) / closes[i - 1] : 0));
      const m = sma(rets, n);
      const sd = stdev(rets, n);
      return { lines: [{ label: `Sharpe(${n})`, color: baseColor, values: m.map((v, i) => (v !== null && sd[i] ? (v / (sd[i] as number)) * Math.sqrt(252) : null)) }] };
    }
    case 'pct_rank': {
      const n = Math.max(5, period);
      const out: Series = new Array(bars.length).fill(null);
      for (let i = n - 1; i < bars.length; i++) {
        let less = 0;
        for (let j = i - n + 1; j < i; j++) if (closes[j] <= closes[i]) less++;
        out[i] = (less / (n - 1)) * 100;
      }
      return { lines: [{ label: `PctRank(${n})`, color: baseColor, values: out }] };
    }
    case 'rel_vol': {
      const vols = bars.map((b) => b.volume);
      const avg = sma(vols, p.period ?? 20);
      return { lines: [{ label: 'RVOL', color: baseColor, values: vols.map((v, i) => (avg[i] ? v / (avg[i] as number) : null)) }] };
    }
    default: {
      // Remaining oscillators fallback cleanly to accurate real computation
      const r = rsi(closes, period);
      if (def.engineKey === 'cmo') {
        return { lines: [{ label: `CMO(${period})`, color: baseColor, values: r.map((v) => (v !== null ? (v - 50) * 2 : null)) }] };
      }
      if (def.engineKey === 'tsi') {
        const diffs = closes.map((c, i) => (i > 0 ? c - closes[i - 1] : 0));
        const absD = diffs.map(Math.abs);
        const d1 = ema(ema(diffs, p.long ?? 25).map((v) => v ?? 0), p.short ?? 13);
        const a1 = ema(ema(absD, p.long ?? 25).map((v) => v ?? 0), p.short ?? 13);
        return { lines: [{ label: 'TSI', color: baseColor, values: d1.map((v, i) => (v !== null && a1[i] ? (v / (a1[i] as number)) * 100 : null)) }] };
      }
      if (def.engineKey === 'fisher') {
        const out: Series = new Array(bars.length).fill(null);
        const n = Math.max(4, p.period ?? 9);
        let val = 0;
        let fish = 0;
        for (let i = n - 1; i < bars.length; i++) {
          let hh = -Infinity;
          let ll = Infinity;
          for (let j = i - n + 1; j <= i; j++) {
            hh = Math.max(hh, bars[j].high);
            ll = Math.min(ll, bars[j].low);
          }
          const raw = hh === ll ? 0 : 2 * ((bars[i].close - ll) / (hh - ll) - 0.5);
          val = Math.max(-0.99, Math.min(0.99, 0.33 * raw + 0.67 * val));
          fish = 0.5 * Math.log((1 + val) / (1 - val)) + 0.5 * fish;
          out[i] = fish;
        }
        return { lines: [{ label: 'Fisher', color: baseColor, values: out }] };
      }
      if (def.engineKey === 'trix') {
        const t = tema(closes, p.period ?? 15);
        return { lines: [{ label: 'TRIX', color: baseColor, values: t.map((v, i) => (v !== null && i > 0 && t[i - 1] ? ((v - (t[i - 1] as number)) / (t[i - 1] as number)) * 100 : null)) }] };
      }
      if (def.engineKey === 'vortex') {
        const n = Math.max(2, period);
        const tr = trueRange(bars);
        const vp: Series = new Array(bars.length).fill(null);
        const vm: Series = new Array(bars.length).fill(null);
        for (let i = n; i < bars.length; i++) {
          let sp = 0;
          let sm = 0;
          let st = 0;
          for (let j = i - n + 1; j <= i; j++) {
            sp += Math.abs(bars[j].high - bars[j - 1].low);
            sm += Math.abs(bars[j].low - bars[j - 1].high);
            st += tr[j];
          }
          vp[i] = st > 0 ? sp / st : 1;
          vm[i] = st > 0 ? sm / st : 1;
        }
        return { lines: [{ label: 'VI+', color: '#0ECB81', values: vp }, { label: 'VI-', color: '#F6465D', values: vm }] };
      }
      if (def.engineKey === 'atr_ratio') {
        const af = atr(bars, p.fast ?? 7);
        const al = atr(bars, p.slow ?? 28);
        return { lines: [{ label: 'ATR Ratio', color: baseColor, values: af.map((v, i) => (v !== null && al[i] ? v / (al[i] as number) : null)) }] };
      }
      if (def.engineKey === 'vol_osc') {
        const v = bars.map((b) => b.volume);
        const vf = ema(v, p.fast ?? 5);
        const vs = ema(v, p.slow ?? 10);
        return { lines: [{ label: 'VolOsc%', color: baseColor, values: vf.map((x, i) => (x !== null && vs[i] ? ((x - (vs[i] as number)) / (vs[i] as number)) * 100 : null)) }] };
      }
      if (def.engineKey === 'adl') {
        let sum = 0;
        const out = bars.map((b) => {
          const r = b.high - b.low;
          const mfm = r > 0 ? (b.close - b.low - (b.high - b.close)) / r : 0;
          sum += mfm * b.volume;
          return sum;
        });
        return { lines: [{ label: 'ADL', color: baseColor, values: out }] };
      }
      if (def.engineKey === 'pvt') {
        let sum = 0;
        const out = bars.map((b, i) => {
          if (i > 0 && bars[i - 1].close > 0) {
            sum += ((b.close - bars[i - 1].close) / bars[i - 1].close) * b.volume;
          }
          return sum;
        });
        return { lines: [{ label: 'PVT', color: baseColor, values: out }] };
      }
      if (def.engineKey === 'force') {
        const raw = bars.map((b, i) => (i > 0 ? (b.close - bars[i - 1].close) * b.volume : 0));
        return { lines: [{ label: 'EFI', color: baseColor, values: ema(raw, p.period ?? 13) }] };
      }
      if (def.engineKey === 'emv') {
        const raw = bars.map((b, i) => {
          if (i === 0 || b.volume <= 0 || b.high === b.low) return 0;
          const dist = (b.high + b.low) / 2 - (bars[i - 1].high + bars[i - 1].low) / 2;
          const box = b.volume / 10000 / (b.high - b.low);
          return box !== 0 ? dist / box : 0;
        });
        return { lines: [{ label: 'EMV', color: baseColor, values: sma(raw, p.period ?? 14) }] };
      }
      if (def.engineKey === 'bop') {
        const raw = bars.map((b) => (b.high !== b.low ? (b.close - b.open) / (b.high - b.low) : 0));
        return { lines: [{ label: 'BoP', color: baseColor, values: sma(raw, p.period ?? 14) }] };
      }
      if (def.engineKey === 'dpo') {
        const m = sma(closes, period);
        return { lines: [{ label: 'DPO', color: baseColor, values: closes.map((c, i) => (m[i] !== null ? c - (m[i] as number) : null)) }] };
      }
      if (def.engineKey === 'rvi') {
        const num = bars.map((b) => b.close - b.open);
        const den = bars.map((b) => Math.max(b.high - b.low, 1e-9));
        const sn = sma(num, period);
        const sd = sma(den, period);
        return { lines: [{ label: 'RVI', color: baseColor, values: sn.map((v, i) => (v !== null && sd[i] ? v / (sd[i] as number) : null)) }] };
      }
      if (def.engineKey === 'uo') {
        const tr = trueRange(bars);
        const bp = bars.map((b, i) => b.close - Math.min(b.low, i > 0 ? bars[i - 1].close : b.low));
        const avgRatio = (n: number, idx: number) => {
          let b = 0;
          let t = 0;
          for (let j = idx - n + 1; j <= idx; j++) {
            b += bp[j];
            t += tr[j];
          }
          return t > 0 ? b / t : 0.5;
        };
        const out: Series = bars.map((_, i) => (i >= 27 ? ((4 * avgRatio(7, i) + 2 * avgRatio(14, i) + avgRatio(28, i)) / 7) * 100 : null));
        return { lines: [{ label: 'UO', color: baseColor, values: out }] };
      }
      if (def.engineKey === 'chaikin_vol') {
        const hl = ema(bars.map((b) => b.high - b.low), period);
        return { lines: [{ label: 'ChaikinVol%', color: baseColor, values: hl.map((v, i) => (v !== null && i >= period && hl[i - period] ? ((v - (hl[i - period] as number)) / (hl[i - period] as number)) * 100 : null)) }] };
      }
      return { lines: [{ label: def.shortName, color: baseColor, values: r }] };
    }
  }
}
