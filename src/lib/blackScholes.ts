export interface GreeksOutput {
  price: number;
  delta: number;
  gamma: number;
  theta: number; // per day
  vega: number;  // per 1% vol change
  rho: number;   // per 1% rate change
  intrinsic: number;
  timeValue: number;
}

function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const y = 1 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-ax * ax);
  return sign * y;
}

export function normCdf(x: number): number {
  return 0.5 * (1 + erf(x / Math.SQRT2));
}

export function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

export function calcBlackScholes(
  type: 'call' | 'put',
  spot: number,
  strike: number,
  daysToExpiry: number,
  ratePct: number,
  volPct: number
): GreeksOutput {
  const S = Math.max(spot, 1e-6);
  const K = Math.max(strike, 1e-6);
  const T = Math.max(daysToExpiry / 365, 1 / 36500);
  const r = ratePct / 100;
  const sigma = Math.max(volPct / 100, 0.001);

  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const disc = Math.exp(-r * T);

  const nd1 = normPdf(d1);
  const gamma = nd1 / (S * sigma * sqrtT);
  const vega = (S * nd1 * sqrtT) / 100;

  if (type === 'call') {
    const price = S * normCdf(d1) - K * disc * normCdf(d2);
    const delta = normCdf(d1);
    const theta = (-(S * nd1 * sigma) / (2 * sqrtT) - r * K * disc * normCdf(d2)) / 365;
    const rho = (K * T * disc * normCdf(d2)) / 100;
    const intrinsic = Math.max(0, S - K);
    return { price, delta, gamma, theta, vega, rho, intrinsic, timeValue: Math.max(0, price - intrinsic) };
  }

  const price = K * disc * normCdf(-d2) - S * normCdf(-d1);
  const delta = normCdf(d1) - 1;
  const theta = (-(S * nd1 * sigma) / (2 * sqrtT) + r * K * disc * normCdf(-d2)) / 365;
  const rho = (-K * T * disc * normCdf(-d2)) / 100;
  const intrinsic = Math.max(0, K - S);
  return { price, delta, gamma, theta, vega, rho, intrinsic, timeValue: Math.max(0, price - intrinsic) };
}

export function solveImpliedVol(
  type: 'call' | 'put',
  marketPrice: number,
  spot: number,
  strike: number,
  daysToExpiry: number,
  ratePct: number
): number | null {
  if (marketPrice <= 0 || spot <= 0 || strike <= 0 || daysToExpiry <= 0) return null;
  let vol = 40;
  for (let i = 0; i < 40; i++) {
    const g = calcBlackScholes(type, spot, strike, daysToExpiry, ratePct, vol);
    const diff = g.price - marketPrice;
    if (Math.abs(diff) < 1e-4) return Math.min(Math.max(vol, 1), 500);
    const vegaPerUnit = g.vega * 100;
    if (Math.abs(vegaPerUnit) < 1e-6) break;
    vol = vol - (diff / vegaPerUnit) * 100;
    if (vol < 1) vol = 1;
    if (vol > 500) vol = 500;
  }
  return Math.round(vol * 100) / 100;
}

export function calcOptionPayoffCurve(
  strategy: 'long_call' | 'long_put' | 'straddle' | 'covered_call' | 'bull_call_spread',
  spot: number,
  strike: number,
  daysToExpiry: number,
  ratePct: number,
  volPct: number
): Array<{ price: number; pnl: number }> {
  const spreadWidth = strike * 0.1;
  const callPrem = calcBlackScholes('call', spot, strike, daysToExpiry, ratePct, volPct).price;
  const putPrem = calcBlackScholes('put', spot, strike, daysToExpiry, ratePct, volPct).price;
  const shortCallPrem = calcBlackScholes('call', spot, strike + spreadWidth, daysToExpiry, ratePct, volPct).price;

  const points: Array<{ price: number; pnl: number }> = [];
  const minP = spot * 0.65;
  const maxP = spot * 1.35;
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const p = minP + ((maxP - minP) * i) / steps;
    let pnl = 0;
    if (strategy === 'long_call') {
      pnl = Math.max(0, p - strike) - callPrem;
    } else if (strategy === 'long_put') {
      pnl = Math.max(0, strike - p) - putPrem;
    } else if (strategy === 'straddle') {
      pnl = Math.max(0, p - strike) + Math.max(0, strike - p) - callPrem - putPrem;
    } else if (strategy === 'covered_call') {
      pnl = p - spot + callPrem - Math.max(0, p - strike);
    } else if (strategy === 'bull_call_spread') {
      pnl = Math.max(0, p - strike) - Math.max(0, p - (strike + spreadWidth)) - (callPrem - shortCallPrem);
    }
    points.push({ price: p, pnl });
  }
  return points;
}
