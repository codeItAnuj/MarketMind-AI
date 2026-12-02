import {
  GeneticChromosome,
  GeneticGenerationSummary,
  PriceBar,
} from '../types/market';
import {
  calculateMaxDrawdownPct,
  calculateReturnSeries,
  calculateRSI,
  calculateSharpeRatio,
  calculateSimpleMovingAverage,
} from './metrics';
import { SeededRNG } from './rng';

/**
 * Evaluates a candidate trading strategy chromosome over a chronological slice of price bars.
 * Fitness function uses risk-adjusted performance (Sharpe Ratio + Return - Drawdown Penalty),
 * strictly separating chronological Training and Validation sets to prevent data leakage.
 */
export function evaluateChromosomeOnSlice(
  chromosome: Omit<
    GeneticChromosome,
    | 'trainFitness'
    | 'validationFitness'
    | 'trainReturnPct'
    | 'valReturnPct'
    | 'trainSharpe'
    | 'valSharpe'
    | 'maxDrawdownPct'
    | 'tradesCount'
  >,
  bars: PriceBar[],
  startingCapital = 100000,
  transactionFeePct = 0.1
): {
  fitness: number;
  returnPct: number;
  sharpe: number;
  maxDrawdownPct: number;
  tradesCount: number;
} {
  if (bars.length < chromosome.longMaPeriod + 3) {
    return { fitness: -10, returnPct: 0, sharpe: 0, maxDrawdownPct: 0, tradesCount: 0 };
  }

  let cash = startingCapital;
  let shares = 0;
  let entryPrice = 0;
  let tradesCount = 0;
  const equityCurve: number[] = [];
  const prices = bars.map((b) => b.close);

  for (let i = chromosome.longMaPeriod; i < prices.length; i++) {
    const windowPrices = prices.slice(0, i + 1);
    const price = prices[i];
    const prevPrice = prices[i - 1];

    const shortMa = calculateSimpleMovingAverage(windowPrices, chromosome.shortMaPeriod);
    const longMa = calculateSimpleMovingAverage(windowPrices, chromosome.longMaPeriod);
    const rsi = calculateRSI(windowPrices, chromosome.rsiPeriod);
    const momentumPct = prevPrice > 0 ? ((price - prevPrice) / prevPrice) * 100 : 0;

    // Check stop-loss or take-profit if holding shares
    if (shares > 0 && entryPrice > 0) {
      const unrealizedPct = ((price - entryPrice) / entryPrice) * 100;
      const stopTriggered = unrealizedPct <= -chromosome.stopLossPct;
      const takeProfitTriggered = unrealizedPct >= chromosome.takeProfitPct;
      const technicalSell = shortMa < longMa && rsi >= chromosome.rsiSellThreshold;

      if (stopTriggered || takeProfitTriggered || technicalSell) {
        const proceeds = shares * price;
        const fee = (proceeds * transactionFeePct) / 100;
        cash += proceeds - fee;
        shares = 0;
        entryPrice = 0;
        tradesCount += 1;
      }
    } else if (shares === 0) {
      // Entry signal: Short MA > Long MA, RSI not overbought, positive momentum threshold
      const technicalBuy =
        shortMa > longMa &&
        rsi <= chromosome.rsiBuyThreshold &&
        momentumPct >= chromosome.momentumThresholdPct;

      if (technicalBuy) {
        const budget = cash * (chromosome.positionSizePct / 100);
        const qty = Math.floor(budget / (price * (1 + transactionFeePct / 100)));
        if (qty > 0) {
          const cost = qty * price;
          const fee = (cost * transactionFeePct) / 100;
          cash -= cost + fee;
          shares = qty;
          entryPrice = price;
          tradesCount += 1;
        }
      }
    }

    equityCurve.push(cash + shares * price);
  }

  const finalVal = equityCurve.length > 0 ? equityCurve[equityCurve.length - 1] : startingCapital;
  const returnPct = ((finalVal - startingCapital) / startingCapital) * 100;
  const returns = calculateReturnSeries(equityCurve);
  const sharpe = calculateSharpeRatio(returns);
  const maxDrawdownPct = calculateMaxDrawdownPct(equityCurve);

  // Risk-adjusted fitness: rewards Sharpe & positive return, penalizes heavy drawdown and 0-trade inactivity
  const inactivityPenalty = tradesCount === 0 ? 1.5 : 0;
  const fitness =
    sharpe * 1.6 + returnPct * 0.25 - maxDrawdownPct * 0.35 - inactivityPenalty;

  return {
    fitness: Number(fitness.toFixed(3)),
    returnPct: Number(returnPct.toFixed(2)),
    sharpe: Number(sharpe.toFixed(2)),
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    tradesCount,
  };
}

export class GeneticStrategyOptimizer {
  private rng: SeededRNG;
  private bestOverallChromosome: GeneticChromosome | null = null;

  constructor(seed = 303) {
    this.rng = new SeededRNG(seed);
  }

  public getBestChromosome(): GeneticChromosome | null {
    return this.bestOverallChromosome;
  }

  public createRandomChromosome(id: string): GeneticChromosome {
    const shortMaPeriod = this.rng.nextInt(3, 12);
    const longMaPeriod = this.rng.nextInt(shortMaPeriod + 4, 35);
    return {
      id,
      shortMaPeriod,
      longMaPeriod,
      rsiPeriod: this.rng.nextInt(7, 18),
      rsiBuyThreshold: this.rng.nextInt(48, 72),
      rsiSellThreshold: this.rng.nextInt(55, 80),
      momentumThresholdPct: Number((this.rng.next() * 0.8 - 0.1).toFixed(2)),
      stopLossPct: Number((1.5 + this.rng.next() * 6.5).toFixed(2)),
      takeProfitPct: Number((3.0 + this.rng.next() * 12.0).toFixed(2)),
      positionSizePct: this.rng.nextInt(20, 85),
      trainFitness: 0,
      validationFitness: 0,
      trainReturnPct: 0,
      valReturnPct: 0,
      trainSharpe: 0,
      valSharpe: 0,
      maxDrawdownPct: 0,
      tradesCount: 0,
    };
  }

  /**
   * Uniform crossover between two parent chromosomes, enforcing shortMaPeriod < longMaPeriod.
   */
  public crossover(
    parentA: GeneticChromosome,
    parentB: GeneticChromosome,
    childId: string
  ): GeneticChromosome {
    const pick = <T>(a: T, b: T): T => (this.rng.next() < 0.5 ? a : b);
    const shortMaPeriod = pick(parentA.shortMaPeriod, parentB.shortMaPeriod);
    const rawLong = pick(parentA.longMaPeriod, parentB.longMaPeriod);
    const longMaPeriod = Math.max(shortMaPeriod + 3, rawLong);

    return {
      id: childId,
      shortMaPeriod,
      longMaPeriod,
      rsiPeriod: pick(parentA.rsiPeriod, parentB.rsiPeriod),
      rsiBuyThreshold: pick(parentA.rsiBuyThreshold, parentB.rsiBuyThreshold),
      rsiSellThreshold: pick(parentA.rsiSellThreshold, parentB.rsiSellThreshold),
      momentumThresholdPct: pick(parentA.momentumThresholdPct, parentB.momentumThresholdPct),
      stopLossPct: pick(parentA.stopLossPct, parentB.stopLossPct),
      takeProfitPct: pick(parentA.takeProfitPct, parentB.takeProfitPct),
      positionSizePct: pick(parentA.positionSizePct, parentB.positionSizePct),
      trainFitness: 0,
      validationFitness: 0,
      trainReturnPct: 0,
      valReturnPct: 0,
      trainSharpe: 0,
      valSharpe: 0,
      maxDrawdownPct: 0,
      tradesCount: 0,
    };
  }

  /**
   * Gaussian & discrete parameter mutation operator.
   */
  public mutate(chrom: GeneticChromosome, mutationRate = 0.25): GeneticChromosome {
    const copy = { ...chrom };
    if (this.rng.next() < mutationRate) {
      copy.shortMaPeriod = Math.max(2, Math.min(15, copy.shortMaPeriod + this.rng.nextInt(-2, 2)));
    }
    if (this.rng.next() < mutationRate || copy.longMaPeriod <= copy.shortMaPeriod + 2) {
      copy.longMaPeriod = Math.max(
        copy.shortMaPeriod + 3,
        Math.min(45, copy.longMaPeriod + this.rng.nextInt(-4, 4))
      );
    }
    if (this.rng.next() < mutationRate) {
      copy.rsiBuyThreshold = Math.max(40, Math.min(78, copy.rsiBuyThreshold + this.rng.nextInt(-5, 5)));
    }
    if (this.rng.next() < mutationRate) {
      copy.rsiSellThreshold = Math.max(50, Math.min(85, copy.rsiSellThreshold + this.rng.nextInt(-5, 5)));
    }
    if (this.rng.next() < mutationRate) {
      copy.stopLossPct = Number(
        Math.max(1.0, Math.min(10.0, copy.stopLossPct + this.rng.nextGaussian(0, 0.8))).toFixed(2)
      );
    }
    if (this.rng.next() < mutationRate) {
      copy.positionSizePct = Math.max(15, Math.min(90, copy.positionSizePct + this.rng.nextInt(-10, 10)));
    }
    return copy;
  }

  /**
   * Runs multi-generation evolution with Tournament Selection, Crossover, Mutation, and Elitism.
   * Uses strict chronological split: first 65% of bars for training fitness selection,
   * remaining 35% of bars for out-of-sample validation fitness tracking.
   */
  public evolveStrategies(params: {
    bars: PriceBar[];
    populationSize: number;
    generations: number;
    mutationRate: number;
    elitismCount: number;
    startingCapital?: number;
    transactionFeePct?: number;
  }): GeneticGenerationSummary[] {
    const {
      bars,
      populationSize,
      generations,
      mutationRate,
      elitismCount,
      startingCapital = 100000,
      transactionFeePct = 0.1,
    } = params;

    const splitIndex = Math.floor(bars.length * 0.65);
    const trainBars = bars.slice(0, splitIndex);
    const valBars = bars.slice(splitIndex);

    let population: GeneticChromosome[] = Array.from({ length: populationSize }, (_, idx) =>
      this.createRandomChromosome(`G1-C${idx + 1}`)
    );

    const history: GeneticGenerationSummary[] = [];

    for (let gen = 1; gen <= generations; gen++) {
      // Evaluate population on chronological Train and Validation periods
      for (const chrom of population) {
        const trainEval = evaluateChromosomeOnSlice(chrom, trainBars, startingCapital, transactionFeePct);
        const valEval = evaluateChromosomeOnSlice(chrom, valBars, startingCapital, transactionFeePct);

        chrom.trainFitness = trainEval.fitness;
        chrom.validationFitness = valEval.fitness;
        chrom.trainReturnPct = trainEval.returnPct;
        chrom.valReturnPct = valEval.returnPct;
        chrom.trainSharpe = trainEval.sharpe;
        chrom.valSharpe = valEval.sharpe;
        chrom.maxDrawdownPct = trainEval.maxDrawdownPct;
        chrom.tradesCount = trainEval.tradesCount + valEval.tradesCount;
      }

      // Sort strictly by Training Fitness to prevent validation data leakage during selection
      population.sort((a, b) => b.trainFitness - a.trainFitness);

      const bestChrom = { ...population[0] };
      if (
        !this.bestOverallChromosome ||
        bestChrom.validationFitness > this.bestOverallChromosome.validationFitness
      ) {
        this.bestOverallChromosome = bestChrom;
      }

      const avgTrainFitness = Number(
        (population.reduce((sum, c) => sum + c.trainFitness, 0) / population.length).toFixed(3)
      );

      history.push({
        generation: gen,
        bestTrainFitness: bestChrom.trainFitness,
        avgTrainFitness,
        bestValidationFitness: bestChrom.validationFitness,
        bestChromosome: bestChrom,
        population: population.map((c) => ({ ...c })),
        timestamp: new Date().toISOString(),
      });

      if (gen === generations) break;

      // Next generation creation with Elitism
      const nextPop: GeneticChromosome[] = [];
      const clampedElitism = Math.min(elitismCount, populationSize - 1);
      for (let e = 0; e < clampedElitism; e++) {
        nextPop.push({ ...population[e], id: `G${gen + 1}-ELITE${e + 1}` });
      }

      // Tournament selection + Crossover + Mutation
      while (nextPop.length < populationSize) {
        const parentA = this.tournamentSelect(population, 3);
        const parentB = this.tournamentSelect(population, 3);
        let child = this.crossover(
          parentA,
          parentB,
          `G${gen + 1}-C${nextPop.length + 1}`
        );
        child = this.mutate(child, mutationRate);
        nextPop.push(child);
      }

      population = nextPop;
    }

    return history;
  }

  private tournamentSelect(population: GeneticChromosome[], k = 3): GeneticChromosome {
    let best = this.rng.choice(population);
    for (let i = 1; i < k; i++) {
      const challenger = this.rng.choice(population);
      if (challenger.trainFitness > best.trainFitness) {
        best = challenger;
      }
    }
    return best;
  }
}
