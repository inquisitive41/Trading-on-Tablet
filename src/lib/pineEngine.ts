import type { OHLCVBar, PineDiagnostic, PinePlotOutput, PineScriptItem, PineSignalOutput } from '../types/trading';
import { atr, bollinger, ema, rsi, sma, stdev, supertrend, vwap, wma } from './indicators';

export interface PineInputDef {
  varName: string;
  title: string;
  type: 'int' | 'float' | 'bool';
  defaultValue: number;
}

export interface PineExecutionResult {
  name: string;
  version: string;
  overlay: boolean;
  inputs: PineInputDef[];
  diagnostics: PineDiagnostic[];
  unsupportedFound: string[];
  plots: PinePlotOutput[];
  signals: PineSignalOutput[];
  executionMs: number;
}

export const PINE_SUPPORTED_FUNCTIONS = [
  'indicator()', 'strategy()', 'input.int()', 'input.float()', 'input.bool()',
  'ta.sma()', 'ta.ema()', 'ta.wma()', 'ta.rsi()', 'ta.atr()', 'ta.stdev()',
  'ta.bb()', 'ta.supertrend()', 'ta.vwap', 'ta.crossover()', 'ta.crossunder()',
  'ta.highest()', 'ta.lowest()', 'plot()', 'plotshape()', 'strategy.entry()',
];

export const PINE_UNSUPPORTED_FUNCTIONS = [
  'request.security() (MTF repaint guard pending)',
  'request.financial() / request.earnings()',
  'matrix.* / map.* (Pine v6 collections)',
  'library() remote TradingView imports',
  'table.new() / line.new() / box.new() imperative drawings',
  'strategy.opentrades.profit() intra-bar broker emulator',
];

export const DEFAULT_PINE_SCRIPTS: PineScriptItem[] = [
  {
    id: 'pine_ema_ribbon',
    name: 'EMA Cross + Signals (v5)',
    version: 1,
    enabledOnChart: false,
    updatedAt: Date.now(),
    history: [],
    code: `//@version=5
indicator("UTIP EMA Cross Signals", overlay=true)
fastLen = input.int(12, "Fast EMA")
slowLen = input.int(26, "Slow EMA")
trendLen = input.int(55, "Trend Filter EMA")

fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
trend = ta.ema(close, trendLen)

plot(fast, title="EMA Fast", color=#3B82F6)
plot(slow, title="EMA Slow", color=#F59E0B)
plot(trend, title="EMA Trend", color=#A855F7)

bullCross = ta.crossover(fast, slow)
bearCross = ta.crossunder(fast, slow)
plotshape(bullCross, title="Buy")
plotshape(bearCross, title="Sell")`,
  },
  {
    id: 'pine_bb_mean_rev',
    name: 'Bollinger + VWAP Mean Reversion (v6)',
    version: 1,
    enabledOnChart: false,
    updatedAt: Date.now(),
    history: [],
    code: `//@version=6
indicator("Bollinger + VWAP Reversion", overlay=true)
len = input.int(20, "BB Length")
mult = input.float(2.0, "BB Multiplier")

basis = ta.sma(close, len)
dev = mult * ta.stdev(close, len)
upper = basis + dev
lower = basis - dev

plot(upper, title="BB Upper", color=#F6465D)
plot(basis, title="BB Mid", color=#94A3B8)
plot(lower, title="BB Lower", color=#0ECB81)
plot(ta.vwap, title="Session VWAP", color=#F59E0B)`,
  },
  {
    id: 'pine_rsi_osc',
    name: 'RSI Momentum Filter (v5)',
    version: 1,
    enabledOnChart: false,
    updatedAt: Date.now(),
    history: [],
    code: `//@version=5
indicator("UTIP RSI Momentum", overlay=false)
rsiLen = input.int(14, "RSI Period")
sigLen = input.int(9, "Signal SMA")

r = ta.rsi(close, rsiLen)
plot(r, title="RSI", color=#38BDF8)
plot(ta.sma(r, sigLen), title="RSI Signal", color=#F59E0B)`,
  },
];

function extractSourceSeries(token: string, bars: OHLCVBar[], env: Map<string, Array<number | null>>): number[] {
  const t = token.trim();
  if (env.has(t)) return (env.get(t) as Array<number | null>).map((v) => v ?? 0);
  if (t === 'close') return bars.map((b) => b.close);
  if (t === 'open') return bars.map((b) => b.open);
  if (t === 'high') return bars.map((b) => b.high);
  if (t === 'low') return bars.map((b) => b.low);
  if (t === 'volume') return bars.map((b) => b.volume);
  if (t === 'hl2') return bars.map((b) => (b.high + b.low) / 2);
  if (t === 'hlc3') return bars.map((b) => (b.high + b.low + b.close) / 3);
  if (t === 'ohlc4') return bars.map((b) => (b.open + b.high + b.low + b.close) / 4);
  const num = Number(t);
  if (Number.isFinite(num)) return bars.map(() => num);
  return bars.map((b) => b.close);
}

function resolveNumber(token: string, scalars: Map<string, number>, fallback: number): number {
  const t = token.trim();
  if (scalars.has(t)) return scalars.get(t) as number;
  const n = Number(t);
  return Number.isFinite(n) ? n : fallback;
}

export function executePineScript(
  code: string,
  bars: OHLCVBar[],
  paramOverrides: Record<string, number> = {}
): PineExecutionResult {
  const t0 = performance.now();
  const diagnostics: PineDiagnostic[] = [];
  const unsupportedFound: string[] = [];
  const inputs: PineInputDef[] = [];
  const plots: PinePlotOutput[] = [];
  const signals: PineSignalOutput[] = [];

  const env = new Map<string, Array<number | null>>();
  const boolEnv = new Map<string, boolean[]>();
  const scalars = new Map<string, number>();

  let version = 'v5';
  let name = 'Custom Pine Script';
  let overlay = true;

  const lines = code.split('\n');
  const unsupportedPatterns = [
    'request.security',
    'request.financial',
    'request.earnings',
    'matrix.',
    'map.',
    'library(',
    'table.new',
    'box.new',
    'line.new',
  ];

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    const verMatch = trimmed.match(/^\/\/@version=(\d+)/);
    if (verMatch) {
      version = `v${verMatch[1]}`;
      if (!['5', '6', '4'].includes(verMatch[1])) {
        diagnostics.push({ line: lineNum, severity: 'warning', message: `Pine version ${version} is outside v5/v6 target compatibility.` });
      }
      return;
    }
    if (trimmed.startsWith('//')) return;

    for (const pat of unsupportedPatterns) {
      if (trimmed.includes(pat)) {
        if (!unsupportedFound.includes(pat)) unsupportedFound.push(pat);
        diagnostics.push({
          line: lineNum,
          severity: 'warning',
          message: `Unsupported feature detected: ${pat} — skipped safely by local execution engine.`,
        });
      }
    }

    // Header declaration
    const declMatch = trimmed.match(/^(indicator|strategy)\s*\((.*)\)/);
    if (declMatch) {
      const args = declMatch[2];
      const titleM = args.match(/["']([^"']+)["']/);
      if (titleM) name = titleM[1];
      if (/overlay\s*=\s*false/.test(args)) overlay = false;
      else if (/overlay\s*=\s*true/.test(args)) overlay = true;
      return;
    }

    // input.int / input.float
    const inpMatch = trimmed.match(/^([a-zA-Z_]\w*)\s*=\s*input\.(int|float|bool)\s*\(([^)]*)\)/);
    if (inpMatch) {
      const [, varName, type, argStr] = inpMatch;
      const parts = argStr.split(',').map((s) => s.trim());
      const defRaw = type === 'bool' ? (parts[0] === 'true' ? 1 : 0) : Number(parts[0] || 14);
      const titleMatch = argStr.match(/["']([^"']+)["']/);
      const value = paramOverrides[varName] ?? (Number.isFinite(defRaw) ? defRaw : 14);
      inputs.push({ varName, title: titleMatch ? titleMatch[1] : varName, type: type as 'int' | 'float' | 'bool', defaultValue: Number.isFinite(defRaw) ? defRaw : 14 });
      scalars.set(varName, value);
      return;
    }

    // Assignment: var = expr
    const assignMatch = trimmed.match(/^([a-zA-Z_]\w*)\s*=\s*(.+)$/);
    if (assignMatch) {
      const [, lhs, rhsRaw] = assignMatch;
      const rhs = rhsRaw.trim();

      if (rhs === 'ta.vwap') {
        env.set(lhs, vwap(bars, 0));
        return;
      }

      const taCall = rhs.match(/^ta\.(sma|ema|wma|rsi|atr|stdev|highest|lowest)\s*\(([^)]+)\)/);
      if (taCall) {
        const [, fn, argStr] = taCall;
        const args = argStr.split(',').map((s) => s.trim());
        if (fn === 'atr') {
          env.set(lhs, atr(bars, resolveNumber(args[0], scalars, 14)));
        } else {
          const src = extractSourceSeries(args[0], bars, env);
          const len = resolveNumber(args[1] ?? '14', scalars, 14);
          if (fn === 'sma') env.set(lhs, sma(src, len));
          else if (fn === 'ema') env.set(lhs, ema(src, len));
          else if (fn === 'wma') env.set(lhs, wma(src, len));
          else if (fn === 'rsi') env.set(lhs, rsi(src, len));
          else if (fn === 'stdev') env.set(lhs, stdev(src, len));
          else if (fn === 'highest' || fn === 'lowest') {
            const n = Math.max(2, Math.round(len));
            env.set(
              lhs,
              src.map((_, i) => {
                if (i < n - 1) return null;
                let extreme = fn === 'highest' ? -Infinity : Infinity;
                for (let j = i - n + 1; j <= i; j++) {
                  extreme = fn === 'highest' ? Math.max(extreme, src[j]) : Math.min(extreme, src[j]);
                }
                return extreme;
              })
            );
          }
        }
        return;
      }

      const crossMatch = rhs.match(/^ta\.(crossover|crossunder)\s*\(([^,]+),\s*([^)]+)\)/);
      if (crossMatch) {
        const [, fn, aTok, bTok] = crossMatch;
        const a = extractSourceSeries(aTok, bars, env);
        const b = extractSourceSeries(bTok, bars, env);
        const flags = bars.map((_, i) => {
          if (i === 0) return false;
          return fn === 'crossover' ? a[i] > b[i] && a[i - 1] <= b[i - 1] : a[i] < b[i] && a[i - 1] >= b[i - 1];
        });
        boolEnv.set(lhs, flags);
        return;
      }

      // Simple binary arithmetic: a + b, a - b, k * ta.stdev(...)
      const mulStdev = rhs.match(/^([a-zA-Z0-9_.]+)\s*\*\s*ta\.stdev\s*\(([^,]+),\s*([^)]+)\)/);
      if (mulStdev) {
        const mult = resolveNumber(mulStdev[1], scalars, 2);
        const src = extractSourceSeries(mulStdev[2], bars, env);
        const len = resolveNumber(mulStdev[3], scalars, 20);
        env.set(lhs, stdev(src, len).map((v) => (v !== null ? v * mult : null)));
        return;
      }

      const binOp = rhs.match(/^([a-zA-Z0-9_.]+)\s*([+-])\s*([a-zA-Z0-9_.]+)$/);
      if (binOp) {
        const a = extractSourceSeries(binOp[1], bars, env);
        const b = extractSourceSeries(binOp[3], bars, env);
        env.set(lhs, a.map((v, i) => (binOp[2] === '+' ? v + b[i] : v - b[i])));
        return;
      }

      if (rhs.startsWith('ta.supertrend')) {
        env.set(lhs, supertrend(bars, 10, 3).line);
        return;
      }
      if (rhs.startsWith('ta.bb(')) {
        env.set(lhs, bollinger(bars.map((b) => b.close), 20, 2).upper);
        return;
      }

      const num = Number(rhs);
      if (Number.isFinite(num)) {
        scalars.set(lhs, num);
        return;
      }

      // Unrecognized expression warning (non-fatal)
      if (!rhs.startsWith('color.') && !rhs.startsWith('strategy.')) {
        diagnostics.push({ line: lineNum, severity: 'info', message: `Expression assigned to "${lhs}" evaluated with default pass-through.` });
      }
      return;
    }

    // plot(expr, title="...", color=#HEX)
    const plotMatch = trimmed.match(/^plot\s*\((.+)\)$/);
    if (plotMatch) {
      const inner = plotMatch[1];
      const exprTok = inner.split(',')[0].trim();
      const titleM = inner.match(/title\s*=\s*["']([^"']+)["']/);
      const colM = inner.match(/color\s*=\s*(#[0-9a-fA-F]{6})/);
      let values: Array<number | null>;
      if (exprTok === 'ta.vwap') {
        values = vwap(bars, 0);
      } else if (exprTok.startsWith('ta.sma(')) {
        const inside = exprTok.slice(7, -1).split(',');
        values = sma(extractSourceSeries(inside[0], bars, env), resolveNumber(inside[1] ?? '14', scalars, 14));
      } else if (exprTok.startsWith('ta.ema(')) {
        const inside = exprTok.slice(7, -1).split(',');
        values = ema(extractSourceSeries(inside[0], bars, env), resolveNumber(inside[1] ?? '14', scalars, 14));
      } else if (env.has(exprTok)) {
        values = env.get(exprTok) as Array<number | null>;
      } else {
        diagnostics.push({ line: lineNum, severity: 'warning', message: `plot() could not resolve series "${exprTok}".` });
        return;
      }
      plots.push({
        title: titleM ? titleM[1] : exprTok,
        color: colM ? colM[1] : ['#3B82F6', '#F59E0B', '#0ECB81', '#A855F7'][plots.length % 4],
        values,
        placement: overlay ? 'overlay' : 'pane',
      });
      return;
    }

    // plotshape(cond, title="Buy"/"Sell")
    const shapeMatch = trimmed.match(/^plotshape\s*\((.+)\)$/);
    if (shapeMatch) {
      const inner = shapeMatch[1];
      const condTok = inner.split(',')[0].trim();
      const titleM = inner.match(/title\s*=\s*["']([^"']+)["']/);
      const label = titleM ? titleM[1] : condTok;
      const flags = boolEnv.get(condTok);
      if (!flags) {
        diagnostics.push({ line: lineNum, severity: 'info', message: `plotshape() condition "${condTok}" not evaluated as crossover series.` });
        return;
      }
      const isSell = /sell|bear|short/i.test(label);
      flags.forEach((flag, i) => {
        if (flag) {
          signals.push({
            index: i,
            time: bars[i].time,
            price: isSell ? bars[i].high : bars[i].low,
            type: isSell ? 'sell' : 'buy',
            label,
          });
        }
      });
    }
  });

  if (plots.length === 0 && diagnostics.filter((d) => d.severity === 'error').length === 0) {
    diagnostics.push({ line: 1, severity: 'warning', message: 'No plot() outputs produced. Add plot(series, title="...") to visualize on chart.' });
  }

  return {
    name,
    version,
    overlay,
    inputs,
    diagnostics,
    unsupportedFound,
    plots,
    signals,
    executionMs: Math.round((performance.now() - t0) * 100) / 100,
  };
}
