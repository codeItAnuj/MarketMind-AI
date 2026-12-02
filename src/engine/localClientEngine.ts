import { runHistoricalBacktest } from './backtester';
import { analyzeBimatrixGame, PRESET_MARKET_GAMES } from './gameTheory';
import { getHistoricalMarketDataset } from './marketData';
import { MarketSimulationEngine } from './marketEngine';
import { DEFAULT_REWARD_PARAMS, runRLTrainingSession } from './rlEngine';
import {
  AgentState,
  BacktestComparisonResponse,
  BacktestRequest,
  GameTheoryAnalysis,
  GeneticGenerationSummary,
  OrderType,
  RLTrainingEpisode,
  SimulationConfig,
} from '../types/market';

export type LocalStateListener = (snapshot: ReturnType<MarketSimulationEngine['getFullStateSnapshot']>) => void;

export class LocalBrowserSimulationRuntime {
  public sim: MarketSimulationEngine;
  public rlTrainingHistory: RLTrainingEpisode[] = [];
  public geneticHistory: GeneticGenerationSummary[] = [];
  private timer: number | null = null;
  private listeners = new Set<LocalStateListener>();
  private backtestCount = 0;

  constructor() {
    this.sim = new MarketSimulationEngine();
    const initialHistoricalBars = getHistoricalMarketDataset('NVTX');

    const initialQ = runRLTrainingSession({
      algorithm: 'Q_LEARNING',
      symbol: 'NVTX',
      bars: initialHistoricalBars.slice(0, 120),
      episodes: 18,
      startingCapital: 100000,
      transactionFeePct: 0.1,
      learningRate: 0.15,
      discountFactor: 0.95,
      initialEpsilon: 0.45,
      epsilonDecay: 0.92,
      qEngine: this.sim.qEngine,
      dqnEngine: this.sim.dqnEngine,
    });

    const initialDqn = runRLTrainingSession({
      algorithm: 'DQN',
      symbol: 'NVTX',
      bars: initialHistoricalBars.slice(0, 100),
      episodes: 15,
      startingCapital: 100000,
      transactionFeePct: 0.1,
      learningRate: 0.008,
      discountFactor: 0.95,
      initialEpsilon: 0.4,
      epsilonDecay: 0.91,
      qEngine: this.sim.qEngine,
      dqnEngine: this.sim.dqnEngine,
    });

    this.rlTrainingHistory = [...initialQ, ...initialDqn];
    this.geneticHistory = this.sim.geneticOptimizer.evolveStrategies({
      bars: initialHistoricalBars.slice(0, 140),
      populationSize: 16,
      generations: 12,
      mutationRate: 0.25,
      elitismCount: 2,
      startingCapital: 100000,
      transactionFeePct: 0.1,
    });
  }

  public subscribe(listener: LocalStateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    const snap = this.sim.getFullStateSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private stopTimer() {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private startTimer() {
    this.stopTimer();
    this.timer = window.setInterval(() => {
      if (this.sim.status !== 'RUNNING') {
        this.stopTimer();
        return;
      }
      this.sim.stepTick();
      this.emit();
    }, this.sim.config.tickIntervalMs);
  }

  public dispose() {
    this.stopTimer();
    this.listeners.clear();
  }

  public getInitialPayload() {
    return {
      ...this.sim.getFullStateSnapshot(),
      rlTrainingHistory: this.rlTrainingHistory,
      geneticHistory: this.geneticHistory,
      dbStats: this.getDatabaseStats(),
    };
  }

  public getDatabaseStats() {
    const snap = this.sim.getFullStateSnapshot();
    const totalHoldings = snap.agents.reduce(
      (acc, a) => acc + Object.keys(a.holdings).length,
      0
    );
    return {
      tableCounts: {
        Users: 1,
        Companies: snap.companies.length,
        MarketSnapshots: snap.marketIndexHistory.length,
        Agents: snap.agents.length,
        AgentConfigurations: snap.agents.length,
        Portfolios: snap.agents.length,
        Holdings: totalHoldings,
        Orders: snap.recentOrders.length,
        ExecutedTrades: snap.executedTrades.length,
        SimulationRuns: 1,
        TrainingEpisodes: this.rlTrainingHistory.length,
        AgentRewards: this.rlTrainingHistory.length,
        GeneticGenerations: this.geneticHistory.length,
        BacktestResults: this.backtestCount,
      },
      recentRuns: [
        {
          id: 'browser-runtime',
          name: `${snap.config.name} (In-Browser Engine)`,
          scenario: snap.config.scenario,
          seed: snap.config.seed,
          current_tick: snap.currentTick,
          status: snap.status,
        },
      ],
    };
  }

  public controlSimulation(
    action: 'START' | 'PAUSE' | 'RESUME' | 'STEP' | 'RESET',
    tickIntervalMs?: number
  ) {
    if (tickIntervalMs && Number(tickIntervalMs) >= 200) {
      this.sim.config.tickIntervalMs = Number(tickIntervalMs);
      if (this.sim.status === 'RUNNING') {
        this.startTimer();
      }
    }

    if (action === 'START' || action === 'RESUME') {
      this.sim.status = 'RUNNING';
      this.startTimer();
    } else if (action === 'PAUSE') {
      this.sim.status = 'PAUSED';
      this.stopTimer();
    } else if (action === 'STEP') {
      this.sim.status = 'PAUSED';
      this.stopTimer();
      this.sim.stepTick();
    } else if (action === 'RESET') {
      this.stopTimer();
      this.sim.reset();
    }

    const snap = this.sim.getFullStateSnapshot();
    this.emit();
    return snap;
  }

  public updateConfig(updates: Partial<SimulationConfig> & { resetNow?: boolean }) {
    const { resetNow, ...rest } = updates;
    if (resetNow) {
      this.stopTimer();
      this.sim.reset(rest);
    } else {
      this.sim.config = { ...this.sim.config, ...rest };
      if (this.sim.status === 'RUNNING' && rest.tickIntervalMs !== undefined) {
        this.startTimer();
      }
    }
    const snap = this.sim.getFullStateSnapshot();
    this.emit();
    return snap;
  }

  public toggleAgent(agentId: string, enabled?: boolean, configUpdates?: Partial<AgentState['config']>) {
    const agent = this.sim.agents.get(agentId);
    if (!agent) return this.sim.getFullStateSnapshot();
    if (enabled !== undefined) {
      agent.enabled = Boolean(enabled);
    }
    if (configUpdates) {
      agent.config = { ...agent.config, ...configUpdates };
    }
    const snap = this.sim.getFullStateSnapshot();
    this.emit();
    return snap;
  }

  public submitOrder(payload: {
    agentId: string;
    symbol: string;
    side: 'BUY' | 'SELL';
    type: OrderType;
    quantity: number;
    limitPrice?: number;
  }) {
    const result = this.sim.submitManualOrder(payload);
    const snap = this.sim.getFullStateSnapshot();
    this.emit();
    return { ...result, state: snap };
  }

  public cancelOrder(orderId: string) {
    this.sim.exchange.cancelOrder(orderId);
    const snap = this.sim.getFullStateSnapshot();
    this.emit();
    return snap;
  }

  public trainRL(payload: {
    algorithm: 'Q_LEARNING' | 'DQN';
    symbol: string;
    episodes: number;
    learningRate: number;
    discountFactor: number;
    initialEpsilon: number;
    epsilonDecay: number;
    rewardParams?: typeof DEFAULT_REWARD_PARAMS;
  }) {
    const bars = getHistoricalMarketDataset(payload.symbol);
    const newEpisodes = runRLTrainingSession({
      algorithm: payload.algorithm,
      symbol: payload.symbol,
      bars: bars.slice(0, 150),
      episodes: Math.min(60, Math.max(2, Number(payload.episodes))),
      startingCapital: this.sim.config.startingCapital,
      transactionFeePct: this.sim.config.transactionFeePct,
      learningRate: Number(payload.learningRate),
      discountFactor: Number(payload.discountFactor),
      initialEpsilon: Number(payload.initialEpsilon),
      epsilonDecay: Number(payload.epsilonDecay),
      rewardParams: payload.rewardParams || DEFAULT_REWARD_PARAMS,
      qEngine: this.sim.qEngine,
      dqnEngine: this.sim.dqnEngine,
    });

    this.rlTrainingHistory = [
      ...this.rlTrainingHistory.filter((e) => e.algorithm !== payload.algorithm),
      ...newEpisodes,
    ];

    return {
      allTrainingHistory: this.rlTrainingHistory,
      qTableTopStates: this.sim.qEngine.exportQTable().slice(0, 30),
      dqnReplayBufferSize: this.sim.dqnEngine.getBufferCount(),
    };
  }

  public evolveGenetic(payload: {
    symbol: string;
    populationSize: number;
    generations: number;
    mutationRate: number;
    elitismCount: number;
  }) {
    const bars = getHistoricalMarketDataset(payload.symbol);
    this.geneticHistory = this.sim.geneticOptimizer.evolveStrategies({
      bars: bars.slice(0, 180),
      populationSize: Math.min(40, Math.max(6, Number(payload.populationSize))),
      generations: Math.min(40, Math.max(3, Number(payload.generations))),
      mutationRate: Number(payload.mutationRate),
      elitismCount: Math.max(1, Number(payload.elitismCount)),
      startingCapital: this.sim.config.startingCapital,
      transactionFeePct: this.sim.config.transactionFeePct,
    });
    return this.geneticHistory;
  }

  public runBacktest(req: BacktestRequest): BacktestComparisonResponse {
    const company =
      this.sim.companies.find((c) => c.symbol === req.symbol) || this.sim.companies[0];
    const allBars = getHistoricalMarketDataset(company.symbol);
    this.backtestCount += 1;
    return runHistoricalBacktest({
      request: req,
      companyName: company.name,
      allBars,
      qEngine: this.sim.qEngine,
      dqnEngine: this.sim.dqnEngine,
      bestGeneticChromosome: this.sim.geneticOptimizer.getBestChromosome(),
    });
  }
}

export function getLocalGameTheoryPresets(): { id: string; analysis: GameTheoryAnalysis }[] {
  return PRESET_MARKET_GAMES.map((g) => ({
    id: g.id,
    analysis: analyzeBimatrixGame(g),
  }));
}

export function analyzeLocalGameTheoryMatrix(input: {
  gameName: string;
  rowPlayerName: string;
  colPlayerName: string;
  rowActions: string[];
  colActions: string[];
  payoffs: { row: number; col: number }[][];
}): GameTheoryAnalysis {
  return analyzeBimatrixGame(input);
}
