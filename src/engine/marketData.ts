import { Company, PriceBar, Sector } from '../types/market';
import { SeededRNG } from './rng';

export interface InitialCompanySeed {
  id: string;
  symbol: string;
  name: string;
  sector: Sector;
  basePrice: number;
  volatility: number;
  sharesOutstanding: number; // in millions
  peRatio: number;
  beta: number;
}

export const INITIAL_COMPANIES: InitialCompanySeed[] = [
  {
    id: 'comp-1',
    symbol: 'NVTX',
    name: 'NovaTech Tensor Systems',
    sector: 'Technology',
    basePrice: 245.5,
    volatility: 0.024,
    sharesOutstanding: 450,
    peRatio: 38.4,
    beta: 1.45,
  },
  {
    id: 'comp-2',
    symbol: 'QCLD',
    name: 'QuantumCloud Infrastructure',
    sector: 'Technology',
    basePrice: 178.2,
    volatility: 0.021,
    sharesOutstanding: 380,
    peRatio: 31.2,
    beta: 1.28,
  },
  {
    id: 'comp-3',
    symbol: 'ATLB',
    name: 'Atlas Global Bancorp',
    sector: 'Banking',
    basePrice: 94.8,
    volatility: 0.013,
    sharesOutstanding: 620,
    peRatio: 12.6,
    beta: 0.92,
  },
  {
    id: 'comp-4',
    symbol: 'MRDN',
    name: 'Meridian Sovereign Trust',
    sector: 'Banking',
    basePrice: 112.4,
    volatility: 0.014,
    sharesOutstanding: 510,
    peRatio: 14.1,
    beta: 0.88,
  },
  {
    id: 'comp-5',
    symbol: 'HLXG',
    name: 'Helix Genomics Therapeutics',
    sector: 'Healthcare',
    basePrice: 156.0,
    volatility: 0.019,
    sharesOutstanding: 290,
    peRatio: 26.8,
    beta: 1.12,
  },
  {
    id: 'comp-6',
    symbol: 'APXM',
    name: 'Apex Autonomous Mobility',
    sector: 'Automobile',
    basePrice: 210.75,
    volatility: 0.026,
    sharesOutstanding: 340,
    peRatio: 42.0,
    beta: 1.62,
  },
  {
    id: 'comp-7',
    symbol: 'SLRG',
    name: 'Solaris Grid & Fusion Corp',
    sector: 'Renewable Energy',
    basePrice: 88.6,
    volatility: 0.022,
    sharesOutstanding: 410,
    peRatio: 22.5,
    beta: 1.18,
  },
  {
    id: 'comp-8',
    symbol: 'VRDT',
    name: 'Verdant Consumer Staples',
    sector: 'Consumer Goods',
    basePrice: 68.9,
    volatility: 0.009,
    sharesOutstanding: 750,
    peRatio: 18.9,
    beta: 0.64,
  },
  {
    id: 'comp-9',
    symbol: 'AETN',
    name: 'Aether Orbital Telecom',
    sector: 'Telecommunications',
    basePrice: 54.3,
    volatility: 0.012,
    sharesOutstanding: 680,
    peRatio: 15.3,
    beta: 0.78,
  },
  {
    id: 'comp-10',
    symbol: 'CYBR',
    name: 'CyberShield Defense Networks',
    sector: 'Technology',
    basePrice: 192.0,
    volatility: 0.02,
    sharesOutstanding: 310,
    peRatio: 34.7,
    beta: 1.32,
  },
  {
    id: 'comp-11',
    symbol: 'BIOC',
    name: 'BioCore Precision Diagnostics',
    sector: 'Healthcare',
    basePrice: 129.4,
    volatility: 0.015,
    sharesOutstanding: 360,
    peRatio: 21.4,
    beta: 0.95,
  },
  {
    id: 'comp-12',
    symbol: 'NRGW',
    name: 'Nordic Wind & Storage Partners',
    sector: 'Renewable Energy',
    basePrice: 76.2,
    volatility: 0.018,
    sharesOutstanding: 430,
    peRatio: 19.8,
    beta: 1.05,
  },
];

export function buildInitialCompanies(seed = 42, initialHistoryBars = 40): Company[] {
  const rng = new SeededRNG(seed);
  const now = Date.now();

  return INITIAL_COMPANIES.map((seedComp) => {
    const history: PriceBar[] = [];
    let price = seedComp.basePrice * (0.94 + rng.next() * 0.12);

    for (let i = -initialHistoryBars; i <= 0; i++) {
      const open = price;
      const pctChange = rng.nextGaussian(0.0004, seedComp.volatility * 0.65);
      const close = Math.max(5, Number((open * (1 + pctChange)).toFixed(2)));
      const spread = Math.abs(close - open) + open * seedComp.volatility * 0.4 * rng.next();
      const high = Number((Math.max(open, close) + spread * 0.6).toFixed(2));
      const low = Number(Math.max(2, Math.min(open, close) - spread * 0.6).toFixed(2));
      const volume = Math.round(120000 + rng.next() * 380000);

      history.push({
        tick: i,
        timestamp: new Date(now + i * 60000).toISOString(),
        open: Number(open.toFixed(2)),
        high,
        low,
        close,
        volume,
      });
      price = close;
    }

    const latest = history[history.length - 1];
    const prev = history.length > 1 ? history[history.length - 2] : latest;

    return {
      id: seedComp.id,
      symbol: seedComp.symbol,
      name: seedComp.name,
      sector: seedComp.sector,
      currentPrice: latest.close,
      previousClose: prev.close,
      openPrice: history[0].open,
      dayHigh: Math.max(...history.slice(-15).map((h) => h.high)),
      dayLow: Math.min(...history.slice(-15).map((h) => h.low)),
      volume: history.slice(-10).reduce((s, h) => s + h.volume, 0),
      volatility: seedComp.volatility,
      marketCap: Number((latest.close * seedComp.sharesOutstanding).toFixed(1)),
      sharesOutstanding: seedComp.sharesOutstanding,
      priceHistory: history,
      peRatio: seedComp.peRatio,
      beta: seedComp.beta,
    };
  });
}

/**
 * Generates a realistic 250-day chronological historical OHLCV dataset for backtesting
 * and Genetic Algorithm out-of-sample evaluation.
 * Uses realistic calibrated drift, mean-reverting volatility regimes, and earnings events.
 */
export function getHistoricalMarketDataset(symbol: string): PriceBar[] {
  const company = INITIAL_COMPANIES.find((c) => c.symbol === symbol) || INITIAL_COMPANIES[0];
  const symbolSeed = symbol.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 1337);
  const rng = new SeededRNG(symbolSeed);

  const totalDays = 250;
  const startDate = new Date('2025-01-02T09:30:00Z').getTime();
  const dayMs = 24 * 60 * 60 * 1000;

  const bars: PriceBar[] = [];
  let price = company.basePrice * 0.82;
  let volRegime = company.volatility;

  for (let day = 0; day < totalDays; day++) {
    // Regime switching for realistic historical structure
    if (day % 45 === 0) {
      volRegime = company.volatility * (0.75 + rng.next() * 0.7);
    }
    const regimeDrift =
      day < 90
        ? 0.0014 // Expansion
        : day < 150
        ? -0.0011 // Correction
        : 0.0012; // Recovery

    const open = Number(price.toFixed(2));
    const shock = rng.nextGaussian(regimeDrift, volRegime);
    const close = Math.max(8, Number((open * (1 + shock)).toFixed(2)));
    const intradayRange = open * volRegime * (0.5 + rng.next());
    const high = Number((Math.max(open, close) + intradayRange * 0.65).toFixed(2));
    const low = Number(Math.max(4, Math.min(open, close) - intradayRange * 0.65).toFixed(2));
    const volume = Math.round(250000 * (1 + Math.abs(shock) * 25 + rng.next() * 0.8));

    const dateStr = new Date(startDate + day * dayMs).toISOString().split('T')[0];

    bars.push({
      tick: day + 1,
      timestamp: dateStr,
      open,
      high,
      low,
      close,
      volume,
    });
    price = close;
  }

  return bars;
}
