import {
  BacktestComparisonResponse,
  BacktestRequest,
  BacktestStrategyResult,
  GeneticChromosome,
  OrderSide,
  PriceBar,
} from '../types/market';
import {
  calculateMaxDrawdownPct,
  calculateReturnSeries,
  calculateRSI,
  calculateSharpeRatio,
  calculateSimpleMovingAverage,
  calculateVolatility,
} from './metrics';
import { DeepQNetworkEngine, extractMDPState, QLearningTradingEngine } from './rlEngine';

/**
 * Chronological Historical Backtesting Engine.
 * Enforces strict Train / Validation / Out-of-Sample Test splits to eliminate look-ahead bias
 * and compares selected AI strategies against Buy-and-Hold, MA Crossover, Rule-Based, Q-Learning, and DQN.
 */
export function runHistoricalBacktest(params: {
  request: BacktestRequest;
  companyName: string;
  allBars: PriceBar[];
  qEngine: QLearningTradingEngine;
  dqnEngine: DeepQNetworkEngine;
  bestGeneticChromosome: GeneticChromosome | null;
}): BacktestComparisonResponse {
  const { request, companyName, allBars, qEngine, dqnEngine, bestGeneticChromosome } = params;

  const filteredBars = allBars.filter(
    (b) =>
      (!request.startDate || b.timestamp >= request.startDate) &&
      (!request.endDate || b.timestamp <= request.endDate)
  );
  const bars = filteredBars.length >= 30 ? filteredBars : allBars;

  const totalBars = bars.length;
  const trainEndIndex = Math.floor(totalBars * (request.trainSplitPct / 100));
  const valEndIndex = Math.floor(
    totalBars * ((request.trainSplitPct + request.valSplitPct) / 100)
  );

  // If Q-Learning or DQN is evaluated, train strictly on the in-sample TRAIN slice first (no look-ahead!)
  const trainSlice = bars.slice(0, trainEndIndex);
  const localQ = new QLearningTradingEngine(777);
  localQ.loadQTable(qEngine.exportQTable());

  // Fine-tune local Q-table on the strictly chronological training slice
  if (trainSlice.length > 20) {
    const trainPrices = trainSlice.map((b) => b.close);
    for (let ep = 0; ep < 5; ep++) {
      let c = request.startingCapital;
      let s = 0;
      let avg = 0;
      for (let i = 15; i < trainPrices.length - 1; i++) {
        const st = extractMDPState({
          prices: trainPrices.slice(0, i + 1),
          cash: c,
          sharesHeld: s,
          averageCost: avg,
          currentPrice: trainPrices[i],
        });
        const act = localQ.chooseAction(st.stateKey, st.stateLabel, true);
        const prevV = c + s * trainPrices[i];
        if (act === 'BUY' && c > trainPrices[i] * 2) {
          const q = Math.floor((c * 0.25) / trainPrices[i]);
          if (q > 0) {
            avg = (s * avg + q * trainPrices[i]) / (s + q);
            s += q;
            c -= q * trainPrices[i];
          }
        } else if (act === 'SELL' && s > 0) {
          c += s * trainPrices[i];
          s = 0;
          avg = 0;
        }
        const nextV = c + s * trainPrices[i + 1];
        const nextSt = extractMDPState({
          prices: trainPrices.slice(0, i + 2),
          cash: c,
          sharesHeld: s,
          averageCost: avg,
          currentPrice: trainPrices[i + 1],
        });
        const r = ((nextV - prevV) / prevV) * 100;
        localQ.updatePolicy(st.stateKey, st.stateLabel, act, r, nextSt.stateKey, nextSt.stateLabel);
      }
      localQ.decayEpsilon();
    }
  }

  const executeStrategyOnBars = (
    strategyId: BacktestRequest['agentType'],
    label: string
  ): BacktestStrategyResult => {
    let cash = request.startingCapital;
    let shares = 0;
    let avgCost = 0;
    let totalTrades = 0;
    let winningTrades = 0;
    let losingTrades = 0;
    let totalFees = 0;
    let peak = request.startingCapital;

    const prices = bars.map((b) => b.close);
    const equityCurve: BacktestStrategyResult['equityCurve'] = [];

    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i];
      const price = bar.close;
      const phase: 'TRAIN' | 'VALIDATION' | 'TEST' =
        i < trainEndIndex ? 'TRAIN' : i < valEndIndex ? 'VALIDATION' : 'TEST';

      let decision: OrderSide = 'HOLD';
      const windowPrices = prices.slice(0, i + 1);

      if (strategyId === 'BUY_AND_HOLD') {
        if (i === 0) decision = 'BUY';
      } else if (i >= 15) {
        const sma5 = calculateSimpleMovingAverage(windowPrices, 5);
        const sma15 = calculateSimpleMovingAverage(windowPrices, 15);
        const sma25 = calculateSimpleMovingAverage(windowPrices, 25);
        const rsi = calculateRSI(windowPrices, 14);
        const stepRet = ((price - prices[i - 1]) / prices[i - 1]) * 100;

        if (strategyId === 'MA_CROSSOVER' || strategyId === 'TREND_FOLLOWING') {
          if (sma5 > sma15 * 1.003 && rsi < 70) decision = 'BUY';
          else if (sma5 < sma15 * 0.997 || rsi > 76) decision = 'SELL';
        } else if (strategyId === 'CONSERVATIVE') {
          if (sma15 >= sma25 && rsi < 58 && shares === 0) decision = 'BUY';
          else if (shares > 0 && ((price - avgCost) / avgCost <= -0.04 || (price - avgCost) / avgCost >= 0.07)) {
            decision = 'SELL';
          }
        } else if (strategyId === 'AGGRESSIVE') {
          if (stepRet > 0.45 && rsi < 75) decision = 'BUY';
          else if (stepRet < -0.55 || (shares > 0 && (price - avgCost) / avgCost <= -0.03)) {
            decision = 'SELL';
          }
        } else if (strategyId === 'RISK_MINIMIZING') {
          const vol = calculateVolatility(calculateReturnSeries(windowPrices.slice(-12)), 1);
          const alloc = (shares * price) / Math.max(1, cash + shares * price);
          if (vol < 1.8 && sma5 > sma15 && alloc < 0.45) decision = 'BUY';
          else if (vol > 2.4 || alloc > 0.6) decision = 'SELL';
        } else if (strategyId === 'Q_LEARNING') {
          const st = extractMDPState({
            prices: windowPrices,
            cash,
            sharesHeld: shares,
            averageCost: avgCost,
            currentPrice: price,
          });
          decision = localQ.chooseAction(st.stateKey, st.stateLabel, false); // greedy evaluation
        } else if (strategyId === 'DQN') {
          const st = extractMDPState({
            prices: windowPrices,
            cash,
            sharesHeld: shares,
            averageCost: avgCost,
            currentPrice: price,
          });
          decision = dqnEngine.chooseAction(st.continuous, false);
        } else if (strategyId === 'GENETIC_BEST') {
          const chrom = bestGeneticChromosome || {
            shortMaPeriod: 5,
            longMaPeriod: 18,
            rsiPeriod: 12,
            rsiBuyThreshold: 64,
            rsiSellThreshold: 70,
            momentumThresholdPct: 0.15,
            stopLossPct: 3.5,
            takeProfitPct: 8.0,
            positionSizePct: 50,
          };
          const sMa = calculateSimpleMovingAverage(windowPrices, chrom.shortMaPeriod);
          const lMa = calculateSimpleMovingAverage(windowPrices, chrom.longMaPeriod);
          const gRsi = calculateRSI(windowPrices, chrom.rsiPeriod);
          if (sMa > lMa && gRsi <= chrom.rsiBuyThreshold && stepRet >= chrom.momentumThresholdPct) {
            decision = 'BUY';
          } else if (
            shares > 0 &&
            (sMa < lMa ||
              gRsi >= chrom.rsiSellThreshold ||
              ((price - avgCost) / avgCost) * 100 <= -chrom.stopLossPct)
          ) {
            decision = 'SELL';
          }
        }
      }

      // Execute trade
      let executedAction: OrderSide = 'HOLD';
      if (decision === 'BUY') {
        const budgetFraction =
          strategyId === 'BUY_AND_HOLD'
            ? 0.98
            : strategyId === 'CONSERVATIVE' || strategyId === 'RISK_MINIMIZING'
            ? 0.3
            : 0.45;
        const budget = cash * budgetFraction;
        const qty = Math.floor(budget / (price * (1 + request.transactionFeePct / 100)));
        if (qty > 0) {
          const cost = qty * price;
          const fee = (cost * request.transactionFeePct) / 100;
          avgCost = (shares * avgCost + cost) / (shares + qty);
          shares += qty;
          cash -= cost + fee;
          totalFees += fee;
          totalTrades += 1;
          executedAction = 'BUY';
        }
      } else if (decision === 'SELL' && shares > 0) {
        const sellQty =
          strategyId === 'RISK_MINIMIZING' ? Math.max(1, Math.floor(shares * 0.5)) : shares;
        const proceeds = sellQty * price;
        const fee = (proceeds * request.transactionFeePct) / 100;
        const netPnL = proceeds - sellQty * avgCost - fee;
        if (netPnL > 0) winningTrades += 1;
        else losingTrades += 1;
        shares -= sellQty;
        if (shares === 0) avgCost = 0;
        cash += proceeds - fee;
        totalFees += fee;
        totalTrades += 1;
        executedAction = 'SELL';
      }

      const portfolioValue = Number((cash + shares * price).toFixed(2));
      if (portfolioValue > peak) peak = portfolioValue;
      const drawdownPct = peak > 0 ? Number((((peak - portfolioValue) / peak) * 100).toFixed(2)) : 0;

      equityCurve.push({
        index: i,
        date: bar.timestamp,
        phase,
        price,
        portfolioValue,
        drawdownPct,
        action: executedAction !== 'HOLD' ? executedAction : undefined,
      });
    }

    const values = equityCurve.map((e) => e.portfolioValue);
    const finalValue = values[values.length - 1] || request.startingCapital;
    const totalReturnPct = ((finalValue - request.startingCapital) / request.startingCapital) * 100;

    // Distinct In-Sample (TRAIN) vs Out-of-Sample (VALIDATION + TEST) performance
    const trainEndVal = values[Math.max(0, trainEndIndex - 1)] || request.startingCapital;
    const inSampleReturnPct =
      ((trainEndVal - request.startingCapital) / request.startingCapital) * 100;
    const outOfSampleReturnPct =
      trainEndVal > 0 ? ((finalValue - trainEndVal) / trainEndVal) * 100 : 0;

    const allReturns = calculateReturnSeries(values);
    const oosValues = values.slice(trainEndIndex);
    const oosReturns = calculateReturnSeries(oosValues);

    const closedTrades = winningTrades + losingTrades;
    const winRate =
      closedTrades > 0
        ? (winningTrades / closedTrades) * 100
        : finalValue > request.startingCapital
        ? 100
        : 0;

    return {
      strategyName: label,
      finalValue: Number(finalValue.toFixed(2)),
      totalReturnPct: Number(totalReturnPct.toFixed(2)),
      inSampleReturnPct: Number(inSampleReturnPct.toFixed(2)),
      outOfSampleReturnPct: Number(outOfSampleReturnPct.toFixed(2)),
      sharpeRatio: Number(calculateSharpeRatio(allReturns).toFixed(2)),
      outOfSampleSharpe: Number(calculateSharpeRatio(oosReturns).toFixed(2)),
      maxDrawdownPct: Number(calculateMaxDrawdownPct(values).toFixed(2)),
      volatility: Number(calculateVolatility(allReturns).toFixed(2)),
      winRate: Number(winRate.toFixed(1)),
      totalTrades,
      totalFees: Number(totalFees.toFixed(2)),
      equityCurve,
    };
  };

  const strategyLabels: Record<BacktestRequest['agentType'], string> = {
    CONSERVATIVE: 'Conservative Capital-Preservation Agent',
    AGGRESSIVE: 'Aggressive Short-Horizon Momentum Agent',
    TREND_FOLLOWING: 'Multi-Horizon Trend-Following Agent',
    RISK_MINIMIZING: 'Minimum-Variance Risk-Parity Agent',
    Q_LEARNING: 'Tabular Q-Learning MDP Agent',
    DQN: 'Deep Q-Network (DQN) Neural Agent',
    BUY_AND_HOLD: 'Passive Buy-and-Hold Benchmark',
    MA_CROSSOVER: 'SMA(5/15) Crossover Benchmark',
    GENETIC_BEST: 'Genetic Algorithm Evolved Strategy',
  };

  const primaryStrategy = executeStrategyOnBars(
    request.agentType,
    strategyLabels[request.agentType]
  );

  const benchmarkTypes: BacktestRequest['agentType'][] = [
    'BUY_AND_HOLD',
    'MA_CROSSOVER',
    'Q_LEARNING',
    'DQN',
    'GENETIC_BEST',
  ];

  const benchmarks = benchmarkTypes
    .filter((t) => t !== request.agentType)
    .map((t) => executeStrategyOnBars(t, strategyLabels[t]));

  return {
    id: `BT-${Date.now()}`,
    symbol: request.symbol,
    companyName,
    startDate: bars[0].timestamp,
    endDate: bars[bars.length - 1].timestamp,
    totalBars,
    trainEndIndex,
    valEndIndex,
    startingCapital: request.startingCapital,
    transactionFeePct: request.transactionFeePct,
    primaryStrategy,
    benchmarks,
    timestamp: new Date().toISOString(),
  };
}
