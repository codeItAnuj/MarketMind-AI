import {
  AgentDecisionLog,
  AgentState,
  Company,
  ExecutedTrade,
  MarketNewsEvent,
  MarketScenario,
  Order,
  OrderType,
  Sector,
  SimulationConfig,
} from '../types/market';
import { decideAgentAction, initializeAgents } from './agents';
import { updateAgentPortfolioValuation, VirtualExchange } from './exchange';
import { GeneticStrategyOptimizer } from './geneticEngine';
import { buildInitialCompanies } from './marketData';
import {
  calculateCurrentDrawdownPct,
  calculateReturnSeries,
  calculateVolatility,
  summarizeEquityMetrics,
} from './metrics';
import {
  computeRiskAwareReward,
  DeepQNetworkEngine,
  extractMDPState,
  QLearningTradingEngine,
} from './rlEngine';
import { SeededRNG } from './rng';

const NEWS_TEMPLATES: {
  headline: string;
  sector?: Sector;
  impactScore: number;
  sentiment: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
}[] = [
  {
    headline: 'Central Bank signals steady benchmark rates amid resilient productivity numbers',
    impactScore: 0.008,
    sentiment: 'POSITIVE',
  },
  {
    headline: 'Breakthrough tensor wafer yield boosts enterprise AI cluster demand',
    sector: 'Technology',
    impactScore: 0.018,
    sentiment: 'POSITIVE',
  },
  {
    headline: 'Global Tier-1 capital liquidity audit shows expanding net interest margins',
    sector: 'Banking',
    impactScore: 0.014,
    sentiment: 'POSITIVE',
  },
  {
    headline: 'FDA fast-tracks precision gene-editing clinical milestone review',
    sector: 'Healthcare',
    impactScore: 0.019,
    sentiment: 'POSITIVE',
  },
  {
    headline: 'Solid-state battery supply bottleneck triggers cautious EV delivery guidance',
    sector: 'Automobile',
    impactScore: -0.016,
    sentiment: 'NEGATIVE',
  },
  {
    headline: 'Sovereign grid modernization bill unlocks $40B in utility storage subsidies',
    sector: 'Renewable Energy',
    impactScore: 0.017,
    sentiment: 'POSITIVE',
  },
  {
    headline: 'Supply chain freight surcharges pressure retail gross margin outlook',
    sector: 'Consumer Goods',
    impactScore: -0.011,
    sentiment: 'NEGATIVE',
  },
  {
    headline: 'Next-gen Low-Earth-Orbit satellite constellation completes commercial spectrum auction',
    sector: 'Telecommunications',
    impactScore: 0.015,
    sentiment: 'POSITIVE',
  },
  {
    headline: 'Enterprise zero-day vulnerability disclosures tighten cybersecurity procurement budgets',
    sector: 'Technology',
    impactScore: -0.013,
    sentiment: 'NEGATIVE',
  },
];

export class MarketSimulationEngine {
  public config: SimulationConfig;
  public status: 'IDLE' | 'RUNNING' | 'PAUSED' | 'COMPLETED' = 'IDLE';
  public currentTick = 0;
  public companies: Company[] = [];
  public agents: Map<string, AgentState> = new Map();
  public exchange: VirtualExchange = new VirtualExchange();
  public newsFeed: MarketNewsEvent[] = [];
  public activityFeed: AgentDecisionLog[] = [];
  public marketIndexHistory: { tick: number; timestamp: string; value: number; volume: number }[] = [];
  public qEngine: QLearningTradingEngine;
  public dqnEngine: DeepQNetworkEngine;
  public geneticOptimizer: GeneticStrategyOptimizer;
  private rng: SeededRNG;

  constructor(initialConfig?: Partial<SimulationConfig>) {
    this.config = {
      id: `SIM-${Date.now()}`,
      name: 'Alpha Multi-Agent Equilibrium Run #1',
      scenario: 'BULL',
      seed: 42,
      startingCapital: 100000,
      transactionFeePct: 0.1,
      maxPriceImpactPct: 4.5,
      circuitBreakerPct: 12.0,
      tickIntervalMs: 1200,
      maxDurationTicks: 500,
      interactionMode: 'INDEPENDENT',
      ...initialConfig,
    };

    this.rng = new SeededRNG(this.config.seed);
    this.qEngine = new QLearningTradingEngine(this.config.seed + 101);
    this.dqnEngine = new DeepQNetworkEngine(this.config.seed + 202);
    this.geneticOptimizer = new GeneticStrategyOptimizer(this.config.seed + 303);

    this.initializeSimulationState();
    // Run 6 warmup ticks so charts, trades, holdings, and leaderboards are rich on initial load
    for (let i = 0; i < 6; i++) {
      this.stepTick();
    }
    this.status = 'PAUSED';
  }

  public initializeSimulationState(): void {
    this.currentTick = 0;
    this.rng = new SeededRNG(this.config.seed);
    this.companies = buildInitialCompanies(this.config.seed, 40);
    this.exchange.reset();
    this.newsFeed = [];
    this.activityFeed = [];

    const agentList = initializeAgents(this.config.startingCapital);
    this.agents.clear();
    for (const a of agentList) {
      this.agents.set(a.id, a);
    }

    const baseIndex = this.calculateMarketIndex();
    this.marketIndexHistory = [
      {
        tick: 0,
        timestamp: new Date().toISOString(),
        value: baseIndex,
        volume: this.companies.reduce((s, c) => s + c.volume, 0),
      },
    ];
  }

  public reset(newConfig?: Partial<SimulationConfig>): void {
    if (newConfig) {
      this.config = {
        ...this.config,
        ...newConfig,
        id: `SIM-${Date.now()}`,
      };
    }
    this.initializeSimulationState();
    for (let i = 0; i < 4; i++) {
      this.stepTick();
    }
    this.status = 'PAUSED';
  }

  public calculateMarketIndex(): number {
    if (this.companies.length === 0) return 1000;
    const totalCap = this.companies.reduce((acc, c) => acc + c.marketCap, 0);
    return Number((totalCap / 100).toFixed(2));
  }

  /**
   * Advances the entire virtual financial ecosystem by 1 simulation tick:
   * 1. Generates market news shock if triggered.
   * 2. Evaluates every enabled autonomous AI agent's policy.
   * 3. Submits and matches agent orders through the VirtualExchange.
   * 4. Evolves stock prices via scenario drift + stochastic diffusion + supply/demand order imbalance.
   * 5. Re-values portfolios, updates Sharpe/Drawdown/Return metrics, and performs online RL updates.
   */
  public stepTick(): {
    tick: number;
    newTrades: ExecutedTrade[];
    newDecisions: AgentDecisionLog[];
    newsEvent?: MarketNewsEvent;
  } {
    this.currentTick += 1;
    const now = new Date().toISOString();

    // 1. Optional Market News Event every ~5 ticks
    let newsEvent: MarketNewsEvent | undefined;
    if (this.currentTick % 5 === 0 || this.rng.next() < 0.18) {
      const tmpl = this.rng.choice(NEWS_TEMPLATES);
      const targetComp = tmpl.sector
        ? this.rng.choice(this.companies.filter((c) => c.sector === tmpl.sector))
        : undefined;

      newsEvent = {
        id: `NEWS-${this.currentTick}-${this.rng.nextInt(100, 999)}`,
        tick: this.currentTick,
        timestamp: now,
        headline: targetComp ? `${targetComp.symbol}: ${tmpl.headline}` : tmpl.headline,
        sector: tmpl.sector,
        symbol: targetComp?.symbol,
        impactScore: tmpl.impactScore,
        sentiment: tmpl.sentiment,
      };
      this.newsFeed.unshift(newsEvent);
      if (this.newsFeed.length > 40) this.newsFeed.pop();
    }

    // 2. Calculate prior agent consensus signal (-1 to +1) for COORDINATED / COMPETITIVE modes
    const recentActions = this.activityFeed.slice(0, 12);
    const consensusSignal =
      recentActions.length > 0
        ? recentActions.reduce(
            (sum, d) => sum + (d.action === 'BUY' ? 1 : d.action === 'SELL' ? -1 : 0),
            0
          ) / recentActions.length
        : 0;

    // Track net order imbalance per symbol for endogenous supply & demand price formation
    const netOrderImbalanceBySymbol: Map<string, number> = new Map();
    const newTrades: ExecutedTrade[] = [];
    const newDecisions: AgentDecisionLog[] = [];

    // Record pre-tick RL state for online learning updates
    const rlPreTickRecord: Map<
      string,
      {
        symbol: string;
        stateKey: string;
        stateLabel: string;
        continuous: number[];
        action: 'BUY' | 'SELL' | 'HOLD';
        prevPortfolioValue: number;
        feePaid: number;
      }
    > = new Map();

    // 3. Autonomous Agent Decision & Order Execution Loop
    for (const agent of this.agents.values()) {
      if (!agent.enabled) continue;

      const proposal = decideAgentAction({
        agent,
        companies: this.companies,
        qEngine: this.qEngine,
        dqnEngine: this.dqnEngine,
        rng: this.rng,
        interactionMode: this.config.interactionMode,
        consensusSignal,
      });

      const targetCompany = this.companies.find((c) => c.symbol === proposal.symbol);
      let feePaid = 0;

      // Capture pre-tick state if agent is Q_LEARNING or DQN
      if (targetCompany && (agent.archetype === 'Q_LEARNING' || agent.archetype === 'DQN')) {
        const prices = targetCompany.priceHistory.map((p) => p.close);
        const holding = agent.holdings[targetCompany.symbol];
        const mdp = extractMDPState({
          prices,
          cash: agent.cash,
          sharesHeld: holding?.quantity || 0,
          averageCost: holding?.averageCost || 0,
          currentPrice: targetCompany.currentPrice,
        });
        rlPreTickRecord.set(agent.id, {
          symbol: targetCompany.symbol,
          stateKey: mdp.stateKey,
          stateLabel: mdp.stateLabel,
          continuous: mdp.continuous,
          action: proposal.action,
          prevPortfolioValue: agent.totalValue,
          feePaid: 0,
        });
      }

      if (proposal.action !== 'HOLD' && proposal.quantity > 0 && targetCompany) {
        const { order, trades, netOrderImbalance } = this.exchange.submitOrder({
          simulationId: this.config.id,
          agent,
          allAgents: this.agents,
          company: targetCompany,
          side: proposal.action,
          type: proposal.limitPrice ? 'LIMIT' : 'MARKET',
          quantity: proposal.quantity,
          limitPrice: proposal.limitPrice,
          reason: proposal.rationale,
          tick: this.currentTick,
          transactionFeePct: this.config.transactionFeePct,
          circuitBreakerPct: this.config.circuitBreakerPct,
        });

        if (order.status === 'FILLED' || order.status === 'PARTIAL') {
          newTrades.push(...trades);
          feePaid = trades.reduce((s, t) => s + t.fee, 0);
          const prevImb = netOrderImbalanceBySymbol.get(targetCompany.symbol) || 0;
          netOrderImbalanceBySymbol.set(targetCompany.symbol, prevImb + netOrderImbalance);
        }
      }

      if (rlPreTickRecord.has(agent.id)) {
        rlPreTickRecord.get(agent.id)!.feePaid = feePaid;
      }

      const decisionLog: AgentDecisionLog = {
        id: `DEC-${this.currentTick}-${agent.id}`,
        tick: this.currentTick,
        timestamp: now,
        agentId: agent.id,
        agentName: agent.name,
        symbol: proposal.symbol,
        action: proposal.action,
        quantity: proposal.quantity,
        price: targetCompany?.currentPrice || 0,
        confidence: proposal.confidence,
        rationale: proposal.rationale,
        stateSummary: proposal.stateSummary,
      };

      agent.recentDecisions.unshift(decisionLog);
      if (agent.recentDecisions.length > 35) agent.recentDecisions.pop();
      newDecisions.push(decisionLog);
      this.activityFeed.unshift(decisionLog);
    }

    if (this.activityFeed.length > 80) {
      this.activityFeed = this.activityFeed.slice(0, 80);
    }

    // 4. Endogenous + Exogenous Price Formation Mechanism for each Company
    const scenarioDriftMap: Record<MarketScenario, number> = {
      BULL: 0.0018,
      BEAR: -0.0018,
      SIDEWAYS: 0.0001,
      VOLATILE: 0.0003,
    };
    const scenarioVolMultMap: Record<MarketScenario, number> = {
      BULL: 0.9,
      BEAR: 1.15,
      SIDEWAYS: 0.65,
      VOLATILE: 1.75,
    };

    const baseDrift = scenarioDriftMap[this.config.scenario];
    const volMultiplier = scenarioVolMultMap[this.config.scenario];
    const companiesBySymbol: Map<string, Company> = new Map();

    for (const company of this.companies) {
      const open = company.currentPrice;
      const effectiveVol = company.volatility * volMultiplier;

      // Exogenous stochastic diffusion
      const diffusion = this.rng.nextGaussian(baseDrift * company.beta, effectiveVol * 0.7);

      // News event impact
      let newsShock = 0;
      if (newsEvent) {
        if (newsEvent.symbol === company.symbol) {
          newsShock = newsEvent.impactScore;
        } else if (newsEvent.sector === company.sector) {
          newsShock = newsEvent.impactScore * 0.6;
        } else if (!newsEvent.sector) {
          newsShock = newsEvent.impactScore * 0.35;
        }
      }

      // Endogenous Supply & Demand impact from agent net order imbalance
      const netImbalanceShares = netOrderImbalanceBySymbol.get(company.symbol) || 0;
      const liquidityDepth = Math.max(15000, company.volume * 0.08);
      const rawOrderImpact = (netImbalanceShares / liquidityDepth) * 0.025;
      const maxImpactFrac = this.config.maxPriceImpactPct / 100;
      const supplyDemandImpact = Math.max(-maxImpactFrac, Math.min(maxImpactFrac, rawOrderImpact));

      const totalReturnFrac = diffusion + newsShock + supplyDemandImpact;
      const rawNewPrice = open * (1 + totalReturnFrac);

      // Apply circuit breaker clamp per tick
      const maxTickMove = this.config.circuitBreakerPct / 100;
      const clampedPrice = Math.max(
        2.0,
        Math.min(open * (1 + maxTickMove), Math.max(open * (1 - maxTickMove), rawNewPrice))
      );
      const close = Number(clampedPrice.toFixed(2));

      const rangeSpread = Math.abs(close - open) + open * effectiveVol * 0.45 * this.rng.next();
      const high = Number((Math.max(open, close) + rangeSpread * 0.55).toFixed(2));
      const low = Number(Math.max(1.5, Math.min(open, close) - rangeSpread * 0.55).toFixed(2));
      const tradedSharesThisTick = Math.abs(netImbalanceShares);
      const tickVolume = Math.round(
        110000 + this.rng.next() * 240000 + tradedSharesThisTick * 18
      );

      company.previousClose = open;
      company.currentPrice = close;
      company.dayHigh = Math.max(company.dayHigh, high);
      company.dayLow = Math.min(company.dayLow, low);
      company.volume = tickVolume;
      company.marketCap = Number((close * company.sharesOutstanding).toFixed(1));

      company.priceHistory.push({
        tick: this.currentTick,
        timestamp: now,
        open,
        high,
        low,
        close,
        volume: tickVolume,
      });
      if (company.priceHistory.length > 90) {
        company.priceHistory.shift();
      }

      companiesBySymbol.set(company.symbol, company);
    }

    // 5. Re-value Agent Portfolios, Compute Metrics, and Perform Online RL Policy Learning
    for (const agent of this.agents.values()) {
      updateAgentPortfolioValuation(agent, companiesBySymbol);

      const holdingsVal = Number((agent.totalValue - agent.cash).toFixed(2));
      const allValues = [...agent.equityHistory.map((e) => e.totalValue), agent.totalValue];
      const currentDd = calculateCurrentDrawdownPct(allValues);
      const totalRetPct =
        ((agent.totalValue - agent.startingCapital) / agent.startingCapital) * 100;

      agent.equityHistory.push({
        tick: this.currentTick,
        timestamp: now,
        totalValue: agent.totalValue,
        cash: agent.cash,
        holdingsValue: holdingsVal,
        returnPct: Number(totalRetPct.toFixed(2)),
        drawdownPct: Number(currentDd.toFixed(2)),
      });
      if (agent.equityHistory.length > 90) {
        agent.equityHistory.shift();
      }

      const summary = summarizeEquityMetrics(agent.equityHistory, agent.startingCapital);
      agent.totalReturnPct = summary.totalReturnPct;
      agent.dailyReturnPct = summary.dailyReturnPct;
      agent.volatility = summary.volatility;
      agent.maxDrawdownPct = summary.maxDrawdownPct;
      agent.sharpeRatio = summary.sharpeRatio;

      // Online Reinforcement Learning Bellman / DQN update from real market transition
      const preRecord = rlPreTickRecord.get(agent.id);
      if (preRecord) {
        const comp = companiesBySymbol.get(preRecord.symbol);
        if (comp) {
          const prices = comp.priceHistory.map((p) => p.close);
          const holding = agent.holdings[comp.symbol];
          const nextMdp = extractMDPState({
            prices,
            cash: agent.cash,
            sharesHeld: holding?.quantity || 0,
            averageCost: holding?.averageCost || 0,
            currentPrice: comp.currentPrice,
          });

          const stepVol = calculateVolatility(calculateReturnSeries(prices.slice(-10)), 1);
          const allocRatio =
            agent.totalValue > 0 ? (agent.totalValue - agent.cash) / agent.totalValue : 0;

          const reward = computeRiskAwareReward({
            prevPortfolioValue: preRecord.prevPortfolioValue,
            newPortfolioValue: agent.totalValue,
            transactionFeePaid: preRecord.feePaid,
            action: preRecord.action,
            allocationRatio: allocRatio,
            stepVolatilityPct: stepVol,
            currentDrawdownPct: currentDd,
          });

          if (agent.archetype === 'Q_LEARNING') {
            this.qEngine.updatePolicy(
              preRecord.stateKey,
              preRecord.stateLabel,
              preRecord.action,
              reward,
              nextMdp.stateKey,
              nextMdp.stateLabel
            );
          } else if (agent.archetype === 'DQN') {
            this.dqnEngine.remember(
              preRecord.continuous,
              preRecord.action,
              reward,
              nextMdp.continuous,
              false
            );
            this.dqnEngine.trainStep();
          }
        }
      }
    }

    const indexVal = this.calculateMarketIndex();
    const totalVol = this.companies.reduce((s, c) => s + c.volume, 0);
    this.marketIndexHistory.push({
      tick: this.currentTick,
      timestamp: now,
      value: indexVal,
      volume: totalVol,
    });
    if (this.marketIndexHistory.length > 90) {
      this.marketIndexHistory.shift();
    }

    if (this.currentTick >= this.config.maxDurationTicks) {
      this.status = 'COMPLETED';
    }

    return {
      tick: this.currentTick,
      newTrades,
      newDecisions,
      newsEvent,
    };
  }

  /**
   * Allows manual or specific agent order placement from the Virtual Exchange UI
   * with full validation and matching.
   */
  public submitManualOrder(params: {
    agentId: string;
    symbol: string;
    side: 'BUY' | 'SELL';
    type: OrderType;
    quantity: number;
    limitPrice?: number;
  }): { order: Order; trades: ExecutedTrade[] } {
    const agent = this.agents.get(params.agentId);
    if (!agent) {
      throw new Error(`Agent ${params.agentId} not found`);
    }
    const company = this.companies.find((c) => c.symbol === params.symbol);
    const { order, trades } = this.exchange.submitOrder({
      simulationId: this.config.id,
      agent,
      allAgents: this.agents,
      company,
      side: params.side,
      type: params.type,
      quantity: params.quantity,
      limitPrice: params.limitPrice,
      reason: 'Direct Exchange Terminal Execution',
      tick: this.currentTick,
      transactionFeePct: this.config.transactionFeePct,
      circuitBreakerPct: this.config.circuitBreakerPct,
    });

    const companiesBySymbol = new Map(this.companies.map((c) => [c.symbol, c]));
    updateAgentPortfolioValuation(agent, companiesBySymbol);
    return { order, trades };
  }

  public getFullStateSnapshot() {
    const sortedByChange = [...this.companies].sort((a, b) => {
      const chgA = ((a.currentPrice - a.previousClose) / a.previousClose) * 100;
      const chgB = ((b.currentPrice - b.previousClose) / b.previousClose) * 100;
      return chgB - chgA;
    });

    const bestStock = sortedByChange[0];
    const worstStock = sortedByChange[sortedByChange.length - 1];

    const advancingCount = this.companies.filter((c) => c.currentPrice >= c.previousClose).length;
    const sentimentRatio = advancingCount / Math.max(1, this.companies.length);
    const marketSentiment =
      sentimentRatio >= 0.6 ? 'BULLISH' : sentimentRatio <= 0.4 ? 'BEARISH' : 'NEUTRAL';

    return {
      config: this.config,
      status: this.status,
      currentTick: this.currentTick,
      marketIndex: this.calculateMarketIndex(),
      marketIndexHistory: this.marketIndexHistory,
      marketSentiment,
      advancingCount,
      decliningCount: this.companies.length - advancingCount,
      totalVolume: this.companies.reduce((s, c) => s + c.volume, 0),
      totalTradesCount: this.exchange.getExecutedTrades(1000).length,
      bestPerformingStock: bestStock
        ? {
            symbol: bestStock.symbol,
            name: bestStock.name,
            price: bestStock.currentPrice,
            changePct: Number(
              (((bestStock.currentPrice - bestStock.previousClose) / bestStock.previousClose) * 100).toFixed(2)
            ),
          }
        : null,
      worstPerformingStock: worstStock
        ? {
            symbol: worstStock.symbol,
            name: worstStock.name,
            price: worstStock.currentPrice,
            changePct: Number(
              (((worstStock.currentPrice - worstStock.previousClose) / worstStock.previousClose) * 100).toFixed(2)
            ),
          }
        : null,
      companies: this.companies,
      agents: Array.from(this.agents.values()),
      openOrders: this.exchange.getOpenOrders(),
      recentOrders: this.exchange.getOrderHistory(60),
      executedTrades: this.exchange.getExecutedTrades(60),
      newsFeed: this.newsFeed,
      activityFeed: this.activityFeed,
      qTableTopStates: this.qEngine.exportQTable().slice(0, 25),
      dqnReplayBufferSize: this.dqnEngine.getBufferCount(),
    };
  }
}
