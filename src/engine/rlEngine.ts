import { OrderSide, PriceBar, QTableEntry, RLStateFeatures, RLTrainingEpisode } from '../types/market';
import {
  calculateMaxDrawdownPct,
  calculateReturnSeries,
  calculateSharpeRatio,
  calculateSimpleMovingAverage,
  calculateVolatility,
} from './metrics';
import { SeededRNG } from './rng';

export interface RewardHyperparameters {
  pnlWeight: number;
  transactionCostPenalty: number;
  riskPenaltyWeight: number;
  turnoverPenalty: number;
  drawdownPenaltyWeight: number;
}

export const DEFAULT_REWARD_PARAMS: RewardHyperparameters = {
  pnlWeight: 100.0,
  transactionCostPenalty: 1.5,
  riskPenaltyWeight: 0.4,
  turnoverPenalty: 0.08,
  drawdownPenaltyWeight: 0.6,
};

/**
 * Extracts discrete & continuous MDP state representation from market bars and portfolio state.
 * State includes:
 * 1. Recent price movement
 * 2. Moving-average signals (short vs long)
 * 3. Market volatility
 * 4. Available cash & current holdings allocation
 * 5. Current unrealized profit/loss
 */
export function extractMDPState(params: {
  prices: number[];
  cash: number;
  sharesHeld: number;
  averageCost: number;
  currentPrice: number;
}): { discrete: RLStateFeatures; continuous: number[]; stateKey: string; stateLabel: string } {
  const { prices, cash, sharesHeld, averageCost, currentPrice } = params;
  const n = prices.length;
  const prevPrice = n > 1 ? prices[n - 2] : currentPrice;
  const recentReturnPct = prevPrice > 0 ? ((currentPrice - prevPrice) / prevPrice) * 100 : 0;

  const smaShort = calculateSimpleMovingAverage(prices, 5);
  const smaLong = calculateSimpleMovingAverage(prices, 15);
  const maDiffPct = smaLong > 0 ? ((smaShort - smaLong) / smaLong) * 100 : 0;

  const recentReturns = calculateReturnSeries(prices.slice(-15));
  const vol = calculateVolatility(recentReturns, 1); // un-annualized step vol %

  const holdingsValue = sharesHeld * currentPrice;
  const totalValue = Math.max(1, cash + holdingsValue);
  const allocationPct = (holdingsValue / totalValue) * 100;
  const unrealizedPnLPct =
    sharesHeld > 0 && averageCost > 0
      ? ((currentPrice - averageCost) / averageCost) * 100
      : 0;

  // Discretization buckets
  const priceChangeBucket =
    recentReturnPct < -1.2
      ? -2
      : recentReturnPct < -0.25
      ? -1
      : recentReturnPct > 1.2
      ? 2
      : recentReturnPct > 0.25
      ? 1
      : 0;

  const maSignalBucket = maDiffPct > 0.4 ? 1 : maDiffPct < -0.4 ? -1 : 0;
  const volatilityBucket = vol > 2.2 ? 2 : vol > 1.1 ? 1 : 0;
  const holdingBucket = allocationPct > 55 ? 2 : allocationPct > 10 ? 1 : 0;
  const pnlBucket = unrealizedPnLPct > 1.5 ? 1 : unrealizedPnLPct < -1.5 ? -1 : 0;

  const discrete: RLStateFeatures = {
    priceChangeBucket,
    maSignalBucket,
    volatilityBucket,
    holdingBucket,
    pnlBucket,
  };

  const stateKey = `${priceChangeBucket}:${maSignalBucket}:${volatilityBucket}:${holdingBucket}:${pnlBucket}`;

  const trendStr = maSignalBucket === 1 ? 'BullMA' : maSignalBucket === -1 ? 'BearMA' : 'FlatMA';
  const volStr = volatilityBucket === 2 ? 'HighVol' : volatilityBucket === 1 ? 'MedVol' : 'LowVol';
  const posStr = holdingBucket === 2 ? 'HeavyPos' : holdingBucket === 1 ? 'LightPos' : 'NoPos';
  const pnlStr = pnlBucket === 1 ? 'InProfit' : pnlBucket === -1 ? 'InLoss' : 'Even';
  const stateLabel = `${trendStr} | ΔP(${priceChangeBucket}) | ${volStr} | ${posStr} | ${pnlStr}`;

  // Normalized 7-dimensional continuous vector for DQN neural network input
  const continuous = [
    Math.tanh(recentReturnPct / 2),
    Math.tanh(maDiffPct / 2),
    Math.min(1, vol / 4),
    cash / totalValue,
    holdingsValue / totalValue,
    Math.tanh(unrealizedPnLPct / 5),
    priceChangeBucket / 2,
  ];

  return { discrete, continuous, stateKey, stateLabel };
}

/**
 * Risk-aware shaped reward function:
 * Considers portfolio value delta, transaction costs, volatility risk exposure,
 * excessive turnover penalty, and portfolio drawdown penalty.
 */
export function computeRiskAwareReward(params: {
  prevPortfolioValue: number;
  newPortfolioValue: number;
  transactionFeePaid: number;
  action: OrderSide;
  allocationRatio: number;
  stepVolatilityPct: number;
  currentDrawdownPct: number;
  hyperparams?: RewardHyperparameters;
}): number {
  const {
    prevPortfolioValue,
    newPortfolioValue,
    transactionFeePaid,
    action,
    allocationRatio,
    stepVolatilityPct,
    currentDrawdownPct,
    hyperparams = DEFAULT_REWARD_PARAMS,
  } = params;

  const stepReturn =
    prevPortfolioValue > 0 ? (newPortfolioValue - prevPortfolioValue) / prevPortfolioValue : 0;
  const feeRatio = prevPortfolioValue > 0 ? transactionFeePaid / prevPortfolioValue : 0;

  const pnlTerm = stepReturn * hyperparams.pnlWeight;
  const costPenalty = feeRatio * hyperparams.pnlWeight * hyperparams.transactionCostPenalty;
  const riskPenalty =
    allocationRatio * (stepVolatilityPct / 100) * hyperparams.riskPenaltyWeight;
  const turnoverCost = action !== 'HOLD' ? hyperparams.turnoverPenalty : 0;
  const drawdownPenalty =
    currentDrawdownPct > 3.0
      ? ((currentDrawdownPct - 3.0) / 100) * hyperparams.drawdownPenaltyWeight
      : 0;

  return Number((pnlTerm - costPenalty - riskPenalty - turnoverCost - drawdownPenalty).toFixed(4));
}

const ACTIONS: OrderSide[] = ['BUY', 'SELL', 'HOLD'];

/**
 * Tabular Q-Learning Agent with Bellman policy updates, epsilon-greedy exploration,
 * and serializable Q-table persistence.
 */
export class QLearningTradingEngine {
  private qTable: Map<string, { buy: number; sell: number; hold: number; visits: number; label: string }> =
    new Map();
  public learningRate = 0.15;
  public discountFactor = 0.95;
  public epsilon = 0.25;
  public epsilonDecay = 0.96;
  public minEpsilon = 0.03;
  private rng: SeededRNG;

  constructor(seed = 101) {
    this.rng = new SeededRNG(seed);
  }

  public getQValues(stateKey: string, stateLabel = stateKey) {
    let entry = this.qTable.get(stateKey);
    if (!entry) {
      entry = { buy: 0, sell: 0, hold: 0.01, visits: 0, label: stateLabel };
      this.qTable.set(stateKey, entry);
    }
    return entry;
  }

  public chooseAction(stateKey: string, stateLabel = stateKey, explore = true): OrderSide {
    const entry = this.getQValues(stateKey, stateLabel);
    if (explore && this.rng.next() < this.epsilon) {
      return this.rng.choice(ACTIONS);
    }
    if (entry.buy >= entry.sell && entry.buy >= entry.hold) return 'BUY';
    if (entry.sell >= entry.buy && entry.sell >= entry.hold) return 'SELL';
    return 'HOLD';
  }

  /**
   * Standard Bellman Q-learning update:
   * Q(s, a) <- Q(s, a) + alpha * [r + gamma * max_a' Q(s', a') - Q(s, a)]
   */
  public updatePolicy(
    stateKey: string,
    stateLabel: string,
    action: OrderSide,
    reward: number,
    nextStateKey: string,
    nextStateLabel = nextStateKey
  ): number {
    const current = this.getQValues(stateKey, stateLabel);
    const next = this.getQValues(nextStateKey, nextStateLabel);
    const maxNextQ = Math.max(next.buy, next.sell, next.hold);

    const key = action === 'BUY' ? 'buy' : action === 'SELL' ? 'sell' : 'hold';
    const oldQ = current[key];
    const tdTarget = reward + this.discountFactor * maxNextQ;
    const tdError = tdTarget - oldQ;
    const newQ = Number((oldQ + this.learningRate * tdError).toFixed(5));

    current[key] = newQ;
    current.visits += 1;
    return Math.abs(tdError);
  }

  public decayEpsilon(): void {
    this.epsilon = Math.max(this.minEpsilon, Number((this.epsilon * this.epsilonDecay).toFixed(4)));
  }

  public exportQTable(): QTableEntry[] {
    const list: QTableEntry[] = [];
    for (const [stateKey, val] of this.qTable.entries()) {
      list.push({
        stateKey,
        stateLabel: val.label,
        buyQ: Number(val.buy.toFixed(4)),
        sellQ: Number(val.sell.toFixed(4)),
        holdQ: Number(val.hold.toFixed(4)),
        visits: val.visits,
      });
    }
    return list.sort((a, b) => b.visits - a.visits);
  }

  public loadQTable(entries: QTableEntry[]): void {
    this.qTable.clear();
    for (const e of entries) {
      this.qTable.set(e.stateKey, {
        buy: e.buyQ,
        sell: e.sellQ,
        hold: e.holdQ,
        visits: e.visits,
        label: e.stateLabel,
      });
    }
  }
}

/**
 * Genuine Feedforward Neural Network + Experience Replay + Target Network
 * for Deep Q-Network (DQN) Reinforcement Learning.
 * Architecture: 7 inputs -> 16 hidden (ReLU) -> 3 Q-value outputs (BUY, SELL, HOLD).
 */
interface NetworkWeights {
  w1: number[][]; // 16 x 7
  b1: number[];   // 16
  w2: number[][]; // 3 x 16
  b2: number[];   // 3
}

interface ReplayTransition {
  state: number[];
  actionIdx: number;
  reward: number;
  nextState: number[];
  done: boolean;
}

export class DeepQNetworkEngine {
  private onlineNet: NetworkWeights;
  private targetNet: NetworkWeights;
  private replayBuffer: ReplayTransition[] = [];
  private maxBufferSize = 1500;
  private batchSize = 16;
  public learningRate = 0.008;
  public discountFactor = 0.95;
  public epsilon = 0.3;
  public epsilonDecay = 0.94;
  public minEpsilon = 0.04;
  private stepCount = 0;
  private targetSyncInterval = 25;
  private rng: SeededRNG;

  constructor(seed = 202) {
    this.rng = new SeededRNG(seed);
    this.onlineNet = this.initWeights();
    this.targetNet = this.cloneWeights(this.onlineNet);
  }

  private initWeights(): NetworkWeights {
    const inDim = 7;
    const hidDim = 16;
    const outDim = 3;
    const scale1 = Math.sqrt(2 / inDim);
    const scale2 = Math.sqrt(2 / hidDim);

    const w1 = Array.from({ length: hidDim }, () =>
      Array.from({ length: inDim }, () => this.rng.nextGaussian(0, scale1))
    );
    const b1 = new Array(hidDim).fill(0.01);
    const w2 = Array.from({ length: outDim }, () =>
      Array.from({ length: hidDim }, () => this.rng.nextGaussian(0, scale2))
    );
    const b2 = new Array(outDim).fill(0);
    return { w1, b1, w2, b2 };
  }

  private cloneWeights(net: NetworkWeights): NetworkWeights {
    return {
      w1: net.w1.map((row) => [...row]),
      b1: [...net.b1],
      w2: net.w2.map((row) => [...row]),
      b2: [...net.b2],
    };
  }

  public forward(net: NetworkWeights, input: number[]): { hidden: number[]; qValues: number[] } {
    const hidden = net.w1.map((row, i) => {
      let sum = net.b1[i];
      for (let j = 0; j < input.length; j++) {
        sum += row[j] * input[j];
      }
      return sum > 0 ? sum : 0.01 * sum; // Leaky ReLU
    });

    const qValues = net.w2.map((row, i) => {
      let sum = net.b2[i];
      for (let j = 0; j < hidden.length; j++) {
        sum += row[j] * hidden[j];
      }
      return sum;
    });

    return { hidden, qValues };
  }

  public chooseAction(stateVec: number[], explore = true): OrderSide {
    if (explore && this.rng.next() < this.epsilon) {
      return this.rng.choice(ACTIONS);
    }
    const { qValues } = this.forward(this.onlineNet, stateVec);
    let bestIdx = 0;
    for (let i = 1; i < qValues.length; i++) {
      if (qValues[i] > qValues[bestIdx]) bestIdx = i;
    }
    return ACTIONS[bestIdx];
  }

  public remember(
    state: number[],
    action: OrderSide,
    reward: number,
    nextState: number[],
    done: boolean
  ): void {
    const actionIdx = ACTIONS.indexOf(action);
    if (this.replayBuffer.length >= this.maxBufferSize) {
      this.replayBuffer.shift();
    }
    this.replayBuffer.push({ state, actionIdx, reward, nextState, done });
  }

  /**
   * Samples a mini-batch from Experience Replay and performs backpropagation
   * against TD targets computed from the frozen Target Network.
   */
  public trainStep(): number {
    if (this.replayBuffer.length < this.batchSize) return 0;

    let totalLoss = 0;
    for (let b = 0; b < this.batchSize; b++) {
      const sample = this.rng.choice(this.replayBuffer);
      const { hidden, qValues } = this.forward(this.onlineNet, sample.state);
      const { qValues: nextTargetQ } = this.forward(this.targetNet, sample.nextState);
      const maxNextQ = Math.max(...nextTargetQ);

      const target = sample.done
        ? sample.reward
        : sample.reward + this.discountFactor * maxNextQ;

      const predicted = qValues[sample.actionIdx];
      // Clip TD error for gradient stability
      const rawError = predicted - target;
      const error = Math.max(-2, Math.min(2, rawError));
      totalLoss += 0.5 * error * error;

      // Backprop output layer (w2, b2) for taken actionIdx
      const outRow = this.onlineNet.w2[sample.actionIdx];
      const dHidden = new Array(hidden.length).fill(0);

      for (let j = 0; j < hidden.length; j++) {
        dHidden[j] = error * outRow[j] * (hidden[j] > 0 ? 1 : 0.01);
        outRow[j] -= this.learningRate * error * hidden[j];
      }
      this.onlineNet.b2[sample.actionIdx] -= this.learningRate * error;

      // Backprop hidden layer (w1, b1)
      for (let i = 0; i < hidden.length; i++) {
        const gradH = dHidden[i];
        for (let k = 0; k < sample.state.length; k++) {
          this.onlineNet.w1[i][k] -= this.learningRate * gradH * sample.state[k];
        }
        this.onlineNet.b1[i] -= this.learningRate * gradH;
      }
    }

    this.stepCount += 1;
    if (this.stepCount % this.targetSyncInterval === 0) {
      this.targetNet = this.cloneWeights(this.onlineNet);
    }

    return Number((totalLoss / this.batchSize).toFixed(5));
  }

  public decayEpsilon(): void {
    this.epsilon = Math.max(this.minEpsilon, Number((this.epsilon * this.epsilonDecay).toFixed(4)));
  }

  public getBufferCount(): number {
    return this.replayBuffer.length;
  }

  public serializeWeights(): string {
    return JSON.stringify(this.onlineNet);
  }
}

/**
 * Executes a full multi-episode Reinforcement Learning training session
 * on a series of price bars and returns episode-by-episode metrics.
 */
export function runRLTrainingSession(params: {
  algorithm: 'Q_LEARNING' | 'DQN';
  symbol: string;
  bars: PriceBar[];
  episodes: number;
  startingCapital: number;
  transactionFeePct: number;
  learningRate: number;
  discountFactor: number;
  initialEpsilon: number;
  epsilonDecay: number;
  rewardParams?: RewardHyperparameters;
  qEngine: QLearningTradingEngine;
  dqnEngine: DeepQNetworkEngine;
}): RLTrainingEpisode[] {
  const {
    algorithm,
    symbol,
    bars,
    episodes,
    startingCapital,
    transactionFeePct,
    learningRate,
    discountFactor,
    initialEpsilon,
    epsilonDecay,
    rewardParams = DEFAULT_REWARD_PARAMS,
    qEngine,
    dqnEngine,
  } = params;

  if (algorithm === 'Q_LEARNING') {
    qEngine.learningRate = learningRate;
    qEngine.discountFactor = discountFactor;
    qEngine.epsilon = initialEpsilon;
    qEngine.epsilonDecay = epsilonDecay;
  } else {
    dqnEngine.learningRate = learningRate;
    dqnEngine.discountFactor = discountFactor;
    dqnEngine.epsilon = initialEpsilon;
    dqnEngine.epsilonDecay = epsilonDecay;
  }

  const results: RLTrainingEpisode[] = [];
  let cumulativeReward = 0;
  const prices = bars.map((b) => b.close);

  for (let ep = 1; ep <= episodes; ep++) {
    let cash = startingCapital;
    let shares = 0;
    let avgCost = 0;
    let episodeReward = 0;
    let tradesCount = 0;
    let totalLoss = 0;
    let lossSteps = 0;
    const equitySeries: number[] = [startingCapital];

    const startIdx = 16;
    for (let t = startIdx; t < prices.length - 1; t++) {
      const windowPrices = prices.slice(0, t + 1);
      const currentPrice = prices[t];
      const nextPrice = prices[t + 1];

      const stateInfo = extractMDPState({
        prices: windowPrices,
        cash,
        sharesHeld: shares,
        averageCost: avgCost,
        currentPrice,
      });

      const action =
        algorithm === 'Q_LEARNING'
          ? qEngine.chooseAction(stateInfo.stateKey, stateInfo.stateLabel, true)
          : dqnEngine.chooseAction(stateInfo.continuous, true);

      const prevPortfolioValue = cash + shares * currentPrice;
      let feePaid = 0;

      // Execute chosen action with 25% of available cash or 50% of held shares
      if (action === 'BUY') {
        const spendBudget = cash * 0.25;
        const qty = Math.floor(spendBudget / (currentPrice * (1 + transactionFeePct / 100)));
        if (qty > 0) {
          const cost = qty * currentPrice;
          feePaid = (cost * transactionFeePct) / 100;
          const totalCostBasis = shares * avgCost + cost;
          shares += qty;
          avgCost = totalCostBasis / shares;
          cash -= cost + feePaid;
          tradesCount += 1;
        }
      } else if (action === 'SELL' && shares > 0) {
        const sellQty = Math.max(1, Math.floor(shares * 0.5));
        const proceeds = sellQty * currentPrice;
        feePaid = (proceeds * transactionFeePct) / 100;
        shares -= sellQty;
        if (shares === 0) avgCost = 0;
        cash += proceeds - feePaid;
        tradesCount += 1;
      }

      const newPortfolioValue = cash + shares * nextPrice;
      equitySeries.push(newPortfolioValue);

      const nextWindowPrices = prices.slice(0, t + 2);
      const nextStateInfo = extractMDPState({
        prices: nextWindowPrices,
        cash,
        sharesHeld: shares,
        averageCost: avgCost,
        currentPrice: nextPrice,
      });

      const allocationRatio = newPortfolioValue > 0 ? (shares * nextPrice) / newPortfolioValue : 0;
      const stepVol = calculateVolatility(calculateReturnSeries(windowPrices.slice(-10)), 1);
      const currentDd = calculateMaxDrawdownPct(equitySeries);

      const reward = computeRiskAwareReward({
        prevPortfolioValue,
        newPortfolioValue,
        transactionFeePaid: feePaid,
        action,
        allocationRatio,
        stepVolatilityPct: stepVol,
        currentDrawdownPct: currentDd,
        hyperparams: rewardParams,
      });

      episodeReward += reward;

      if (algorithm === 'Q_LEARNING') {
        qEngine.updatePolicy(
          stateInfo.stateKey,
          stateInfo.stateLabel,
          action,
          reward,
          nextStateInfo.stateKey,
          nextStateInfo.stateLabel
        );
      } else {
        const done = t === prices.length - 2;
        dqnEngine.remember(
          stateInfo.continuous,
          action,
          reward,
          nextStateInfo.continuous,
          done
        );
        const stepLoss = dqnEngine.trainStep();
        if (stepLoss > 0) {
          totalLoss += stepLoss;
          lossSteps += 1;
        }
      }
    }

    if (algorithm === 'Q_LEARNING') {
      qEngine.decayEpsilon();
    } else {
      dqnEngine.decayEpsilon();
    }

    const finalValue = equitySeries[equitySeries.length - 1];
    const returnPct = ((finalValue - startingCapital) / startingCapital) * 100;
    const maxDrawdownPct = calculateMaxDrawdownPct(equitySeries);
    const sharpeRatio = calculateSharpeRatio(calculateReturnSeries(equitySeries));
    cumulativeReward += episodeReward;

    results.push({
      episode: ep,
      algorithm,
      symbol,
      totalReward: Number(episodeReward.toFixed(2)),
      cumulativeReward: Number(cumulativeReward.toFixed(2)),
      finalPortfolioValue: Number(finalValue.toFixed(2)),
      returnPct: Number(returnPct.toFixed(2)),
      maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
      sharpeRatio: Number(sharpeRatio.toFixed(2)),
      epsilon: algorithm === 'Q_LEARNING' ? qEngine.epsilon : dqnEngine.epsilon,
      tradesCount,
      loss: lossSteps > 0 ? Number((totalLoss / lossSteps).toFixed(5)) : undefined,
      timestamp: new Date().toISOString(),
    });
  }

  return results;
}
