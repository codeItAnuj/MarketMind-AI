import { EquityPoint } from '../types/market';

/**
 * Quantitative financial metrics module.
 * All metrics are computed directly from actual portfolio equity curves and price series.
 */

export function calculateSimpleMovingAverage(prices: number[], period: number): number {
  if (prices.length === 0) return 0;
  const slice = prices.slice(-period);
  const sum = slice.reduce((acc, val) => acc + val, 0);
  return sum / slice.length;
}

export function calculateExponentialMovingAverage(prices: number[], period: number): number {
  if (prices.length === 0) return 0;
  const k = 2 / (period + 1);
  let ema = prices[0];
  for (let i = 1; i < prices.length; i++) {
    ema = prices[i] * k + ema * (1 - k);
  }
  return ema;
}

export function calculateRSI(prices: number[], period = 14): number {
  if (prices.length <= 1) return 50;
  const lookback = Math.min(prices.length - 1, period);
  let gains = 0;
  let losses = 0;
  for (let i = prices.length - lookback; i < prices.length; i++) {
    const diff = prices[i] - prices[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  if (losses === 0) return 100;
  if (gains === 0) return 0;
  const rs = (gains / lookback) / (losses / lookback);
  return 100 - 100 / (1 + rs);
}

export function calculateReturnSeries(values: number[]): number[] {
  if (values.length < 2) return [];
  const returns: number[] = [];
  for (let i = 1; i < values.length; i++) {
    const prev = values[i - 1];
    if (prev > 0) {
      returns.push((values[i] - prev) / prev);
    } else {
      returns.push(0);
    }
  }
  return returns;
}

export function calculateVolatility(returns: number[], annualizationFactor = Math.sqrt(252)): number {
  if (returns.length < 2) return 0;
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance =
    returns.reduce((acc, r) => acc + Math.pow(r - mean, 2), 0) / (returns.length - 1);
  return Math.sqrt(variance) * annualizationFactor * 100; // as percentage
}

export function calculateSharpeRatio(
  returns: number[],
  riskFreeRateAnnual = 0.04,
  periodsPerYear = 252
): number {
  if (returns.length < 2) return 0;
  const rfPerPeriod = riskFreeRateAnnual / periodsPerYear;
  const excessReturns = returns.map((r) => r - rfPerPeriod);
  const meanExcess = excessReturns.reduce((a, b) => a + b, 0) / excessReturns.length;
  const variance =
    excessReturns.reduce((acc, r) => acc + Math.pow(r - meanExcess, 2), 0) /
    (excessReturns.length - 1);
  const stdDev = Math.sqrt(variance);
  if (stdDev < 1e-9) return 0;
  return (meanExcess / stdDev) * Math.sqrt(periodsPerYear);
}

export function calculateMaxDrawdownPct(values: number[]): number {
  if (values.length === 0) return 0;
  let peak = values[0];
  let maxDd = 0;
  for (const val of values) {
    if (val > peak) {
      peak = val;
    }
    if (peak > 0) {
      const dd = ((peak - val) / peak) * 100;
      if (dd > maxDd) {
        maxDd = dd;
      }
    }
  }
  return maxDd;
}

export function calculateCurrentDrawdownPct(values: number[]): number {
  if (values.length === 0) return 0;
  let peak = values[0];
  for (const val of values) {
    if (val > peak) peak = val;
  }
  const latest = values[values.length - 1];
  return peak > 0 ? ((peak - latest) / peak) * 100 : 0;
}

export function calculateCorrelation(seriesA: number[], seriesB: number[]): number {
  const n = Math.min(seriesA.length, seriesB.length);
  if (n < 3) return 0;
  const a = seriesA.slice(-n);
  const b = seriesB.slice(-n);
  const meanA = a.reduce((s, v) => s + v, 0) / n;
  const meanB = b.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const denom = Math.sqrt(denA * denB);
  return denom < 1e-12 ? 0 : num / denom;
}

export function summarizeEquityMetrics(equityHistory: EquityPoint[], startingCapital: number) {
  const values = equityHistory.map((e) => e.totalValue);
  if (values.length === 0) {
    return {
      totalReturnPct: 0,
      dailyReturnPct: 0,
      volatility: 0,
      maxDrawdownPct: 0,
      sharpeRatio: 0,
    };
  }
  const latest = values[values.length - 1];
  const prev = values.length > 1 ? values[values.length - 2] : startingCapital;
  const totalReturnPct = startingCapital > 0 ? ((latest - startingCapital) / startingCapital) * 100 : 0;
  const dailyReturnPct = prev > 0 ? ((latest - prev) / prev) * 100 : 0;
  const returns = calculateReturnSeries(values);
  const volatility = calculateVolatility(returns);
  const maxDrawdownPct = calculateMaxDrawdownPct(values);
  const sharpeRatio = calculateSharpeRatio(returns);

  return {
    totalReturnPct: Number(totalReturnPct.toFixed(2)),
    dailyReturnPct: Number(dailyReturnPct.toFixed(2)),
    volatility: Number(volatility.toFixed(2)),
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    sharpeRatio: Number(sharpeRatio.toFixed(2)),
  };
}
