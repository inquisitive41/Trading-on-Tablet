import type { BacktestConfig, BacktestResult, BacktestTrade, OHLCVBar } from '../types/trading';
import { bollinger, ema, macd, rsi, sma, stdev, supertrend } from './indicators';

export interface StrategyDefinition {
  id: string;
  nameRu: string;
  nameEn: string;
  descRu: string;
  descEn: string;
  paramALabel: string;
  paramBLabel: string;
  paramCLabel: string;
  defaultA: number;
  defaultB: number;
  defaultC: number;
}

export const BUILTIN_STRATEGIES: StrategyDefinition[] = [
  {
    id: 'ema_cross',
    nameRu: 'Пересечение EMA (Trend Follow)',
    nameEn: 'EMA Crossover (Trend Follow)',
    descRu: 'Лонг при пересечении быстрой EMA выше медленной, шорт при обратном пересечении.',
    descEn: 'Long when fast EMA crosses above slow EMA; short on inverse crossover.',
    paramALabel: 'Fast EMA',
    paramBLabel: 'Slow EMA',
    paramCLabel: 'Trend Filter',
    defaultA: 9,
    defaultB: 21,
    defaultC: 0,
  },
  {
    id: 'rsi_reversion',
    nameRu: 'RSI Возврат к среднему',
    nameEn: 'RSI Mean Reversion',
    descRu: 'Покупка при выходе из перепроданности, продажа при выходе из перекупленности.',
    descEn: 'Buy exiting oversold zone, sell exiting overbought zone.',
    paramALabel: 'RSI Period',
    paramBLabel: 'Oversold',
    paramCLabel: 'Overbought',
    defaultA: 14,
    defaultB: 30,
    defaultC: 70,
  },
  {
    id: 'bb_squeeze',
    nameRu: 'Bollinger Пробой волатильности',
    nameEn: 'Bollinger Volatility Breakout',
    descRu: 'Пробой верхней/нижней полосы Боллинджера с динамическим выходом к средней.',
    descEn: 'Breakout above/below Bollinger Bands with dynamic mid-band exit.',
    paramALabel: 'BB Length',
    paramBLabel: 'BB Mult ×10',
    paramCLabel: 'EMA Filter',
    defaultA: 20,
    defaultB: 20,
    defaultC: 50,
  },
  {
    id: 'supertrend_macd',
    nameRu: 'Supertrend + MACD Momentum',
    nameEn: 'Supertrend + MACD Momentum',
    descRu: 'Вход по направлению Supertrend с подтверждением гистограммы MACD.',
    descEn: 'Follow Supertrend direction confirmed by MACD histogram sign.',
    paramALabel: 'ST Period',
    paramBLabel: 'ST Mult ×10',
    paramCLabel: 'MACD Fast',
    defaultA: 10,
    defaultB: 30,
    defaultC: 12,
  },
  {
    id: 'zscore_mean_rev',
    nameRu: 'Статистический Z-Score возврат',
    nameEn: 'Statistical Z-Score Reversion',
    descRu: 'Вход при экстремальном отклонении цены от среднего (Z-Score) и закрытие у нуля.',
    descEn: 'Fade extreme statistical z-score deviations back toward rolling mean.',
    paramALabel: 'Lookback',
    paramBLabel: 'Entry Z ×10',
    paramCLabel: 'Exit Z ×10',
    defaultA: 24,
    defaultB: 18,
    defaultC: 2,
  },
];

export function runBacktest(bars: OHLCVBar[], config: BacktestConfig): BacktestResult {
  const trades: BacktestTrade[] = [];
  const equityCurve: Array<{ time: number; equity: number; drawdownPct: number }> = [];

  if (bars.length < 30) {
    return {
      trades: [],
      equityCurve: bars.map((b) => ({ time: b.time, equity: config.initialCapital, drawdownPct: 0 })),
      metrics: {
        netProfit: 0, netProfitPct: 0, grossProfit: 0, grossLoss: 0,
        profitFactor: 0, winRate: 0, avgWin: 0, avgLoss: 0, riskReward: 0,
        maxDrawdown: 0, maxDrawdownPct: 0, sharpeRatio: 0, sortinoRatio: 0,
        recoveryFactor: 0, expectedPayoff: 0, totalTrades: 0, avgTrade: 0,
        finalEquity: config.initialCapital,
      },
    };
  }

  const closes = bars.map((b) => b.close);
  const signals: Array<'long' | 'short' | 'flat' | null> = new Array(bars.length).fill(null);

  if (config.strategyId === 'ema_cross') {
    const fast = ema(closes, config.paramA);
    const slow = ema(closes, config.paramB);
    const filt = config.paramC > 0 ? ema(closes, config.paramC) : null;
    for (let i = 1; i < bars.length; i++) {
      if (fast[i] === null || slow[i] === null || fast[i - 1] === null || slow[i - 1] === null) continue;
      if ((fast[i] as number) > (slow[i] as number) && (fast[i - 1] as number) <= (slow[i - 1] as number)) {
        if (!filt || (filt[i] !== null && closes[i] > (filt[i] as number))) signals[i] = 'long';
      } else if ((fast[i] as number) < (slow[i] as number) && (fast[i - 1] as number) >= (slow[i - 1] as number)) {
        if (!filt || (filt[i] !== null && closes[i] < (filt[i] as number))) signals[i] = 'short';
      }
    }
  } else if (config.strategyId === 'rsi_reversion') {
    const r = rsi(closes, config.paramA);
    const os = config.paramB;
    const ob = config.paramC;
    for (let i = 1; i < bars.length; i++) {
      if (r[i] === null || r[i - 1] === null) continue;
      if ((r[i - 1] as number) < os && (r[i] as number) >= os) signals[i] = 'long';
      else if ((r[i - 1] as number) > ob && (r[i] as number) <= ob) signals[i] = 'short';
    }
  } else if (config.strategyId === 'bb_squeeze') {
    const b = bollinger(closes, config.paramA, Math.max(0.5, config.paramB / 10));
    const filt = config.paramC > 0 ? ema(closes, config.paramC) : null;
    for (let i = 1; i < bars.length; i++) {
      if (b.upper[i] === null || b.lower[i] === null || b.mid[i] === null) continue;
      if (closes[i] > (b.upper[i] as number) && (!filt || closes[i] > (filt[i] ?? 0))) signals[i] = 'long';
      else if (closes[i] < (b.lower[i] as number) && (!filt || closes[i] < (filt[i] ?? Infinity))) signals[i] = 'short';
      else if (Math.abs(closes[i] - (b.mid[i] as number)) / closes[i] < 0.002) signals[i] = 'flat';
    }
  } else if (config.strategyId === 'supertrend_macd') {
    const st = supertrend(bars, config.paramA, Math.max(1, config.paramB / 10));
    const m = macd(closes, config.paramC, config.paramC * 2, 9);
    for (let i = 1; i < bars.length; i++) {
      if (m.hist[i] === null) continue;
      if (st.dir[i] === 1 && (m.hist[i] as number) > 0) signals[i] = 'long';
      else if (st.dir[i] === -1 && (m.hist[i] as number) < 0) signals[i] = 'short';
    }
  } else {
    // zscore_mean_rev
    const m = sma(closes, config.paramA);
    const sd = stdev(closes, config.paramA);
    const entryZ = Math.max(0.5, config.paramB / 10);
    const exitZ = Math.max(0, config.paramC / 10);
    for (let i = 1; i < bars.length; i++) {
      if (m[i] === null || !sd[i]) continue;
      const z = (closes[i] - (m[i] as number)) / (sd[i] as number);
      if (z <= -entryZ) signals[i] = 'long';
      else if (z >= entryZ) signals[i] = 'short';
      else if (Math.abs(z) <= exitZ) signals[i] = 'flat';
    }
  }

  // Friction model (no look-ahead bias: execute on next bar open!)
  const frictionBps = (config.spreadBps + config.slippageBps) / 10000;
  const commRate = config.commissionPct / 100;

  let equity = config.initialCapital;
  let peakEquity = equity;
  let maxDrawdown = 0;
  let maxDrawdownPct = 0;

  let pos: {
    side: 'long' | 'short';
    entryTime: number;
    entryPrice: number;
    qty: number;
    peakPrice: number;
  } | null = null;

  const closePosition = (exitTime: number, rawExitPrice: number, reason: string) => {
    if (!pos) return;
    const fillPrice = pos.side === 'long' ? rawExitPrice * (1 - frictionBps) : rawExitPrice * (1 + frictionBps);
    const gross = pos.side === 'long' ? (fillPrice - pos.entryPrice) * pos.qty : (pos.entryPrice - fillPrice) * pos.qty;
    const fees = (pos.entryPrice * pos.qty + fillPrice * pos.qty) * commRate;
    const pnl = gross - fees;
    const notional = pos.entryPrice * pos.qty;
    const pnlPct = notional > 0 ? (pnl / notional) * 100 : 0;
    const riskUsd = config.stopLossPct > 0 ? notional * (config.stopLossPct / 100) : notional * 0.02;
    equity += pnl;

    trades.push({
      id: trades.length + 1,
      side: pos.side,
      entryTime: pos.entryTime,
      exitTime,
      entryPrice: pos.entryPrice,
      exitPrice: fillPrice,
      qty: pos.qty,
      pnl,
      pnlPct,
      reason,
      rMultiple: riskUsd > 0 ? pnl / riskUsd : 0,
    });
    pos = null;
  };

  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    const prevSig = signals[i - 1]; // STRICTLY use previous closed bar signal!

    if (pos) {
      // Check Stop Loss, Take Profit, Trailing Stop on current bar
      if (pos.side === 'long') {
        pos.peakPrice = Math.max(pos.peakPrice, b.high);
        if (config.stopLossPct > 0 && b.low <= pos.entryPrice * (1 - config.stopLossPct / 100)) {
          closePosition(b.time, pos.entryPrice * (1 - config.stopLossPct / 100), 'Stop Loss');
        } else if (config.takeProfitPct > 0 && b.high >= pos.entryPrice * (1 + config.takeProfitPct / 100)) {
          closePosition(b.time, pos.entryPrice * (1 + config.takeProfitPct / 100), 'Take Profit');
        } else if (config.trailingStopPct > 0 && b.low <= pos.peakPrice * (1 - config.trailingStopPct / 100)) {
          closePosition(b.time, pos.peakPrice * (1 - config.trailingStopPct / 100), 'Trailing Stop');
        }
      } else {
        pos.peakPrice = Math.min(pos.peakPrice, b.low);
        if (config.stopLossPct > 0 && b.high >= pos.entryPrice * (1 + config.stopLossPct / 100)) {
          closePosition(b.time, pos.entryPrice * (1 + config.stopLossPct / 100), 'Stop Loss');
        } else if (config.takeProfitPct > 0 && b.low <= pos.entryPrice * (1 - config.takeProfitPct / 100)) {
          closePosition(b.time, pos.entryPrice * (1 - config.takeProfitPct / 100), 'Take Profit');
        } else if (config.trailingStopPct > 0 && b.high >= pos.peakPrice * (1 + config.trailingStopPct / 100)) {
          closePosition(b.time, pos.peakPrice * (1 + config.trailingStopPct / 100), 'Trailing Stop');
        }
      }
    }

    if (prevSig === 'flat' && pos) {
      closePosition(b.time, b.open, 'Exit Signal');
    } else if (prevSig === 'long' && (!pos || pos.side === 'short')) {
      if (pos) closePosition(b.time, b.open, 'Reversal');
      const fill = b.open * (1 + frictionBps);
      const notional = Math.max(0, equity * (config.positionSizePct / 100));
      if (notional > 10) {
        pos = { side: 'long', entryTime: b.time, entryPrice: fill, qty: notional / fill, peakPrice: fill };
      }
    } else if (prevSig === 'short' && (!pos || pos.side === 'long')) {
      if (pos) closePosition(b.time, b.open, 'Reversal');
      const fill = b.open * (1 - frictionBps);
      const notional = Math.max(0, equity * (config.positionSizePct / 100));
      if (notional > 10) {
        pos = { side: 'short', entryTime: b.time, entryPrice: fill, qty: notional / fill, peakPrice: fill };
      }
    }

    // Mark-to-market equity
    let mtm = equity;
    if (pos) {
      mtm += pos.side === 'long' ? (b.close - pos.entryPrice) * pos.qty : (pos.entryPrice - b.close) * pos.qty;
    }
    if (mtm > peakEquity) peakEquity = mtm;
    const dd = peakEquity - mtm;
    const ddPct = peakEquity > 0 ? (dd / peakEquity) * 100 : 0;
    if (dd > maxDrawdown) maxDrawdown = dd;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;
    equityCurve.push({ time: b.time, equity: mtm, drawdownPct: ddPct });
  }

  if (pos) {
    closePosition(bars[bars.length - 1].time, bars[bars.length - 1].close, 'End of Period');
  }

  // Metrics
  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl <= 0);
  const grossProfit = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const netProfit = grossProfit - grossLoss;
  const winRate = trades.length ? (wins.length / trades.length) * 100 : 0;
  const avgWin = wins.length ? grossProfit / wins.length : 0;
  const avgLoss = losses.length ? grossLoss / losses.length : 0;

  // Sharpe & Sortino from equity curve returns
  const rets: number[] = [];
  for (let i = 1; i < equityCurve.length; i++) {
    const prev = equityCurve[i - 1].equity;
    if (prev > 0) rets.push((equityCurve[i].equity - prev) / prev);
  }
  const meanRet = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const stdRet = rets.length > 1 ? Math.sqrt(rets.reduce((a, r) => a + (r - meanRet) ** 2, 0) / rets.length) : 0;
  const negRets = rets.filter((r) => r < 0);
  const downStd = negRets.length > 1 ? Math.sqrt(negRets.reduce((a, r) => a + r * r, 0) / negRets.length) : stdRet;
  const annFactor = Math.sqrt(252);

  return {
    trades,
    equityCurve,
    metrics: {
      netProfit,
      netProfitPct: (netProfit / config.initialCapital) * 100,
      grossProfit,
      grossLoss,
      profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99 : 0,
      winRate,
      avgWin,
      avgLoss,
      riskReward: avgLoss > 0 ? avgWin / avgLoss : 0,
      maxDrawdown,
      maxDrawdownPct,
      sharpeRatio: stdRet > 0 ? (meanRet / stdRet) * annFactor : 0,
      sortinoRatio: downStd > 0 ? (meanRet / downStd) * annFactor : 0,
      recoveryFactor: maxDrawdown > 0 ? netProfit / maxDrawdown : 0,
      expectedPayoff: trades.length ? netProfit / trades.length : 0,
      totalTrades: trades.length,
      avgTrade: trades.length ? netProfit / trades.length : 0,
      finalEquity: equity,
    },
  };
}

export function runGridOptimization(bars: OHLCVBar[], base: BacktestConfig) {
  const results: Array<{ paramA: number; paramB: number; netProfitPct: number; sharpe: number; winRate: number; maxDdPct: number; trades: number }> = [];
  const aSteps = [Math.max(4, Math.round(base.paramA * 0.6)), base.paramA, Math.round(base.paramA * 1.4), Math.round(base.paramA * 1.8)];
  const bSteps = [Math.max(8, Math.round(base.paramB * 0.7)), base.paramB, Math.round(base.paramB * 1.3), Math.round(base.paramB * 1.6)];

  for (const pa of [...new Set(aSteps)]) {
    for (const pb of [...new Set(bSteps)]) {
      if (base.strategyId === 'ema_cross' && pa >= pb) continue;
      const r = runBacktest(bars, { ...base, paramA: pa, paramB: pb });
      results.push({
        paramA: pa,
        paramB: pb,
        netProfitPct: r.metrics.netProfitPct,
        sharpe: r.metrics.sharpeRatio,
        winRate: r.metrics.winRate,
        maxDdPct: r.metrics.maxDrawdownPct,
        trades: r.metrics.totalTrades,
      });
    }
  }
  return results.sort((a, b) => b.netProfitPct - a.netProfitPct);
}

export function runMonteCarlo(trades: BacktestTrade[], initialCapital: number, simulations = 150) {
  if (trades.length < 3) {
    return { paths: [] as number[][], p5: initialCapital, p50: initialCapital, p95: initialCapital, worstDrawdownPct: 0 };
  }
  const returns = trades.map((t) => t.pnl);
  const finals: number[] = [];
  const paths: number[][] = [];
  let worstDd = 0;

  for (let s = 0; s < simulations; s++) {
    // Fisher-Yates shuffle
    const shuffled = [...returns];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    let eq = initialCapital;
    let peak = eq;
    const path = [eq];
    for (const pnl of shuffled) {
      eq += pnl;
      if (eq > peak) peak = eq;
      const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0;
      if (dd > worstDd) worstDd = dd;
      path.push(eq);
    }
    finals.push(eq);
    if (s < 24) paths.push(path);
  }
  finals.sort((a, b) => a - b);
  return {
    paths,
    p5: finals[Math.floor(finals.length * 0.05)] ?? initialCapital,
    p50: finals[Math.floor(finals.length * 0.5)] ?? initialCapital,
    p95: finals[Math.floor(finals.length * 0.95)] ?? initialCapital,
    worstDrawdownPct: worstDd,
  };
}
