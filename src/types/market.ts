export type MarketScenario = 'BULL' | 'BEAR' | 'SIDEWAYS' | 'VOLATILE';

export type Sector =
  | 'Technology'
  | 'Banking'
  | 'Healthcare'
  | 'Automobile'
  | 'Renewable Energy'
  | 'Consumer Goods'
  | 'Telecommunications';

export interface PriceBar {
  tick: number;
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Company {
  id: string;
  symbol: string;
  name: string;
  sector: Sector;
  currentPrice: number;
  previousClose: number;
  openPrice: number;
  dayHigh: number;
  dayLow: number;
  volume: number;
  volatility: number;
  marketCap: number;
  sharesOutstanding: number;
  priceHistory: PriceBar[];
  peRatio: number;
  beta: number;
}

export interface MarketNewsEvent {
  id: string;
  tick: number;
  timestamp: string;
  headline: string;
  sector?: Sector;
  symbol?: string;
  impactScore: number; // -1.0 to +1.0
  sentiment: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
}

export type OrderSide = 'BUY' | 'SELL' | 'HOLD';
export type OrderType = 'MARKET' | 'LIMIT';
export type OrderStatus = 'OPEN' | 'FILLED' | 'PARTIAL' | 'CANCELLED' | 'REJECTED';

export interface Order {
  id: string;
  simulationId: string;
  agentId: string;
  agentName: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  type: OrderType;
  quantity: number;
  filledQuantity: number;
  price: number; // Limit price or reference market price
  status: OrderStatus;
  reason: string;
  tick: number;
  timestamp: string;
}

export interface ExecutedTrade {
  id: string;
  simulationId: string;
  buyOrderId: string;
  sellOrderId: string;
  buyerAgentId: string;
  buyerAgentName: string;
  sellerAgentId: string;
  sellerAgentName: string;
  symbol: string;
  quantity: number;
  price: number;
  totalValue: number;
  fee: number;
  tick: number;
  timestamp: string;
}

export interface Holding {
  symbol: string;
  quantity: number;
  averageCost: number;
  currentPrice: number;
  marketValue: number;
  unrealizedPnL: number;
  unrealizedPnLPct: number;
  allocationPct: number;
}

export interface AgentDecisionLog {
  id: string;
  tick: number;
  timestamp: string;
  agentId: string;
  agentName: string;
  symbol: string;
  action: OrderSide;
  quantity: number;
  price: number;
  confidence: number;
  rationale: string;
  stateSummary?: string;
}

export type AgentArchetype =
  | 'CONSERVATIVE'
  | 'AGGRESSIVE'
  | 'TREND_FOLLOWING'
  | 'RISK_MINIMIZING'
  | 'Q_LEARNING'
  | 'DQN';

export interface AgentConfig {
  maxPositionPct: number;
  cashReservePct: number;
  stopLossPct: number;
  takeProfitPct: number;
  shortWindow: number;
  longWindow: number;
  volatilityThreshold: number;
  learningRate?: number;
  discountFactor?: number;
  epsilon?: number;
  epsilonDecay?: number;
}

export interface EquityPoint {
  tick: number;
  timestamp: string;
  totalValue: number;
  cash: number;
  holdingsValue: number;
  returnPct: number;
  drawdownPct: number;
}

export interface AgentState {
  id: string;
  name: string;
  archetype: AgentArchetype;
  description: string;
  enabled: boolean;
  startingCapital: number;
  cash: number;
  holdings: Record<string, Holding>;
  totalValue: number;
  realizedPnL: number;
  unrealizedPnL: number;
  totalReturnPct: number;
  dailyReturnPct: number;
  volatility: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  winRate: number;
  winningTrades: number;
  losingTrades: number;
  totalTrades: number;
  totalFeesPaid: number;
  config: AgentConfig;
  equityHistory: EquityPoint[];
  recentDecisions: AgentDecisionLog[];
}

export interface SimulationConfig {
  id: string;
  name: string;
  scenario: MarketScenario;
  seed: number;
  startingCapital: number;
  transactionFeePct: number;
  maxPriceImpactPct: number;
  circuitBreakerPct: number;
  tickIntervalMs: number;
  maxDurationTicks: number;
  interactionMode: 'INDEPENDENT' | 'COORDINATED' | 'COMPETITIVE';
}

export interface RLTrainingEpisode {
  episode: number;
  algorithm: 'Q_LEARNING' | 'DQN';
  symbol: string;
  totalReward: number;
  cumulativeReward: number;
  finalPortfolioValue: number;
  returnPct: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  epsilon: number;
  tradesCount: number;
  loss?: number;
  timestamp: string;
}

export interface RLStateFeatures {
  priceChangeBucket: number; // -2, -1, 0, 1, 2
  maSignalBucket: number;    // -1 (bear), 0 (neutral), 1 (bull)
  volatilityBucket: number;  // 0 (low), 1 (med), 2 (high)
  holdingBucket: number;     // 0 (flat), 1 (moderate), 2 (heavy)
  pnlBucket: number;         // -1 (loss), 0 (flat), 1 (gain)
}

export interface QTableEntry {
  stateKey: string;
  stateLabel: string;
  buyQ: number;
  sellQ: number;
  holdQ: number;
  visits: number;
}

export interface GeneticChromosome {
  id: string;
  shortMaPeriod: number;
  longMaPeriod: number;
  rsiPeriod: number;
  rsiBuyThreshold: number;
  rsiSellThreshold: number;
  momentumThresholdPct: number;
  stopLossPct: number;
  takeProfitPct: number;
  positionSizePct: number;
  trainFitness: number;
  validationFitness: number;
  trainReturnPct: number;
  valReturnPct: number;
  trainSharpe: number;
  valSharpe: number;
  maxDrawdownPct: number;
  tradesCount: number;
}

export interface GeneticGenerationSummary {
  generation: number;
  bestTrainFitness: number;
  avgTrainFitness: number;
  bestValidationFitness: number;
  bestChromosome: GeneticChromosome;
  population: GeneticChromosome[];
  timestamp: string;
}

export interface BacktestRequest {
  symbol: string;
  startDate: string;
  endDate: string;
  agentType: AgentArchetype | 'BUY_AND_HOLD' | 'MA_CROSSOVER' | 'GENETIC_BEST';
  startingCapital: number;
  transactionFeePct: number;
  trainSplitPct: number; // e.g. 60
  valSplitPct: number;   // e.g. 20
}

export interface BacktestStrategyResult {
  strategyName: string;
  finalValue: number;
  totalReturnPct: number;
  inSampleReturnPct: number;
  outOfSampleReturnPct: number;
  sharpeRatio: number;
  outOfSampleSharpe: number;
  maxDrawdownPct: number;
  volatility: number;
  winRate: number;
  totalTrades: number;
  totalFees: number;
  equityCurve: {
    index: number;
    date: string;
    phase: 'TRAIN' | 'VALIDATION' | 'TEST';
    price: number;
    portfolioValue: number;
    drawdownPct: number;
    action?: OrderSide;
  }[];
}

export interface BacktestComparisonResponse {
  id: string;
  symbol: string;
  companyName: string;
  startDate: string;
  endDate: string;
  totalBars: number;
  trainEndIndex: number;
  valEndIndex: number;
  startingCapital: number;
  transactionFeePct: number;
  primaryStrategy: BacktestStrategyResult;
  benchmarks: BacktestStrategyResult[];
  timestamp: string;
}

export interface PayoffCell {
  rowAction: string;
  colAction: string;
  rowPayoff: number;
  colPayoff: number;
  isPureNash: boolean;
}

export interface GameTheoryAnalysis {
  gameName: string;
  rowPlayerName: string;
  colPlayerName: string;
  rowActions: string[];
  colActions: string[];
  matrix: PayoffCell[][];
  pureNashEquilibria: { rowAction: string; colAction: string; rowPayoff: number; colPayoff: number }[];
  mixedNashEquilibrium?: {
    exists: boolean;
    rowProbabilities: number[];
    colProbabilities: number[];
    expectedRowPayoff: number;
    expectedColPayoff: number;
    verificationNote: string;
  };
  paretoOptimalCells: { rowAction: string; colAction: string }[];
  dominantStrategies: {
    rowDominant: string | null;
    colDominant: string | null;
  };
}
