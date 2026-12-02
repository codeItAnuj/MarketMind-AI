import {
  AgentArchetype,
  AgentConfig,
  AgentState,
  Company,
  OrderSide,
} from '../types/market';
import {
  calculateCorrelation,
  calculateReturnSeries,
  calculateRSI,
  calculateSimpleMovingAverage,
  calculateVolatility,
} from './metrics';
import { DeepQNetworkEngine, extractMDPState, QLearningTradingEngine } from './rlEngine';
import { SeededRNG } from './rng';

export interface AgentSeedDefinition {
  id: string;
  name: string;
  archetype: AgentArchetype;
  description: string;
  config: AgentConfig;
}

export const DEFAULT_AGENTS: AgentSeedDefinition[] = [
  {
    id: 'agent-conservative',
    name: 'Aegis Capital (Conservative)',
    archetype: 'CONSERVATIVE',
    description:
      'Preserves capital and targets low-volatility, low-beta dividend stocks with strict 30% minimum cash reserve and 15% maximum single-asset exposure.',
    config: {
      maxPositionPct: 15,
      cashReservePct: 30,
      stopLossPct: 4.0,
      takeProfitPct: 6.5,
      shortWindow: 10,
      longWindow: 25,
      volatilityThreshold: 0.017,
    },
  },
  {
    id: 'agent-aggressive',
    name: 'Vanguard Alpha (Aggressive)',
    archetype: 'AGGRESSIVE',
    description:
      'Pursues high-conviction short-term momentum breakouts in high-beta sectors with larger position limits and rapid stop-loss triggers.',
    config: {
      maxPositionPct: 35,
      cashReservePct: 8,
      stopLossPct: 3.2,
      takeProfitPct: 8.5,
      shortWindow: 4,
      longWindow: 12,
      volatilityThreshold: 0.032,
    },
  },
  {
    id: 'agent-trend',
    name: 'Meridian Momentum (Trend-Follower)',
    archetype: 'TREND_FOLLOWING',
    description:
      'Identifies multi-period SMA/EMA crossovers combined with RSI momentum confirmation, holding winners while trend structure remains intact.',
    config: {
      maxPositionPct: 24,
      cashReservePct: 15,
      stopLossPct: 4.5,
      takeProfitPct: 11.0,
      shortWindow: 6,
      longWindow: 18,
      volatilityThreshold: 0.025,
    },
  },
  {
    id: 'agent-risk',
    name: 'Parity Shield (Risk-Minimizing)',
    archetype: 'RISK_MINIMIZING',
    description:
      'Continuously evaluates cross-asset correlation, historical variance, and concentration limits, rebalancing overweight positions to minimize portfolio drawdown.',
    config: {
      maxPositionPct: 14,
      cashReservePct: 25,
      stopLossPct: 3.5,
      takeProfitPct: 5.5,
      shortWindow: 8,
      longWindow: 20,
      volatilityThreshold: 0.016,
    },
  },
  {
    id: 'agent-rl',
    name: 'AlphaQ Policy (Reinforcement Learning)',
    archetype: 'Q_LEARNING',
    description:
      'Learns an optimal Markov Decision Process (MDP) trading policy via risk-aware reward shaping, Bellman Q-table updates, and epsilon-greedy exploration.',
    config: {
      maxPositionPct: 25,
      cashReservePct: 15,
      stopLossPct: 4.0,
      takeProfitPct: 9.0,
      shortWindow: 5,
      longWindow: 15,
      volatilityThreshold: 0.028,
      learningRate: 0.15,
      discountFactor: 0.95,
      epsilon: 0.18,
      epsilonDecay: 0.995,
    },
  },
  {
    id: 'agent-dqn',
    name: 'DeepMind-Q Net (Neural DQN)',
    archetype: 'DQN',
    description:
      'Estimates action-value functions over continuous 7-D state vectors using a Feedforward Neural Network, Experience Replay buffer, and Target Network.',
    config: {
      maxPositionPct: 25,
      cashReservePct: 15,
      stopLossPct: 4.2,
      takeProfitPct: 9.5,
      shortWindow: 5,
      longWindow: 15,
      volatilityThreshold: 0.028,
      learningRate: 0.008,
      discountFactor: 0.95,
      epsilon: 0.2,
      epsilonDecay: 0.995,
    },
  },
];

export function initializeAgents(startingCapital = 100000): AgentState[] {
  const now = new Date().toISOString();
  return DEFAULT_AGENTS.map((def) => ({
    id: def.id,
    name: def.name,
    archetype: def.archetype,
    description: def.description,
    enabled: true,
    startingCapital,
    cash: startingCapital,
    holdings: {},
    totalValue: startingCapital,
    realizedPnL: 0,
    unrealizedPnL: 0,
    totalReturnPct: 0,
    dailyReturnPct: 0,
    volatility: 0,
    maxDrawdownPct: 0,
    sharpeRatio: 0,
    winRate: 0,
    winningTrades: 0,
    losingTrades: 0,
    totalTrades: 0,
    totalFeesPaid: 0,
    config: { ...def.config },
    equityHistory: [
      {
        tick: 0,
        timestamp: now,
        totalValue: startingCapital,
        cash: startingCapital,
        holdingsValue: 0,
        returnPct: 0,
        drawdownPct: 0,
      },
    ],
    recentDecisions: [],
  }));
}

export interface AgentActionProposal {
  symbol: string;
  action: OrderSide;
  quantity: number;
  limitPrice?: number;
  confidence: number;
  rationale: string;
  stateSummary?: string;
}

/**
 * Evaluates market conditions and computes an autonomous decision for the specified agent.
 * Also supports multi-agent interaction modes:
 * - INDEPENDENT: Each agent evaluates purely on its own policy.
 * - COORDINATED: Agents share aggregate risk/trend consensus to reduce whipsaw trades.
 * - COMPETITIVE: Aggressive and RL agents exploit order book imbalances and contrarian extremes.
 */
export function decideAgentAction(params: {
  agent: AgentState;
  companies: Company[];
  qEngine: QLearningTradingEngine;
  dqnEngine: DeepQNetworkEngine;
  rng: SeededRNG;
  interactionMode: 'INDEPENDENT' | 'COORDINATED' | 'COMPETITIVE';
  consensusSignal: number; // -1 to +1 market-wide agent consensus
}): AgentActionProposal {
  const { agent, companies, qEngine, dqnEngine, rng, interactionMode, consensusSignal } = params;
  const cfg = agent.config;
  const minCashToKeep = agent.totalValue * (cfg.cashReservePct / 100);
  const spendableCash = Math.max(0, agent.cash - minCashToKeep);
  const maxPositionDollars = agent.totalValue * (cfg.maxPositionPct / 100);

  switch (agent.archetype) {
    case 'CONSERVATIVE': {
      // 1. Check existing holdings for take-profit or stop-loss
      for (const symbol of Object.keys(agent.holdings)) {
        const h = agent.holdings[symbol];
        if (h.quantity <= 0) continue;
        if (h.unrealizedPnLPct <= -cfg.stopLossPct) {
          return {
            symbol,
            action: 'SELL',
            quantity: h.quantity,
            confidence: 0.91,
            rationale: `Capital preservation stop-loss triggered at ${h.unrealizedPnLPct.toFixed(2)}% (limit -${cfg.stopLossPct}%)`,
          };
        }
        if (h.unrealizedPnLPct >= cfg.takeProfitPct) {
          const trimQty = Math.max(1, Math.floor(h.quantity * 0.5));
          return {
            symbol,
            action: 'SELL',
            quantity: trimQty,
            confidence: 0.85,
            rationale: `Locking in conservative gains at +${h.unrealizedPnLPct.toFixed(2)}%`,
          };
        }
      }

      // 2. Filter low-volatility companies below volatility threshold
      const lowVolCandidates = companies
        .filter((c) => c.volatility <= cfg.volatilityThreshold)
        .sort((a, b) => a.volatility - b.volatility);

      for (const comp of lowVolCandidates) {
        const prices = comp.priceHistory.map((p) => p.close);
        const smaShort = calculateSimpleMovingAverage(prices, cfg.shortWindow);
        const smaLong = calculateSimpleMovingAverage(prices, cfg.longWindow);
        const currentPosVal = agent.holdings[comp.symbol]?.marketValue || 0;
        const roomInPos = Math.max(0, maxPositionDollars - currentPosVal);

        if (smaShort >= smaLong * 0.998 && spendableCash > comp.currentPrice * 2 && roomInPos > comp.currentPrice * 2) {
          const targetSpend = Math.min(spendableCash * 0.35, roomInPos * 0.5);
          const qty = Math.floor(targetSpend / comp.currentPrice);
          if (qty > 0) {
            return {
              symbol: comp.symbol,
              action: 'BUY',
              quantity: qty,
              confidence: 0.82,
              rationale: `Low-volatility accumulation (${(comp.volatility * 100).toFixed(1)}% vol, Beta ${comp.beta}) with ${cfg.cashReservePct}% cash reserve intact`,
            };
          }
        }
      }

      return {
        symbol: lowVolCandidates[0]?.symbol || companies[0].symbol,
        action: 'HOLD',
        quantity: 0,
        confidence: 0.78,
        rationale: 'Maintaining defensive cash reserve and diversified low-beta posture',
      };
    }

    case 'AGGRESSIVE': {
      // 1. Check rapid stop-loss or profit target on current positions
      for (const symbol of Object.keys(agent.holdings)) {
        const h = agent.holdings[symbol];
        if (h.quantity <= 0) continue;
        if (h.unrealizedPnLPct <= -cfg.stopLossPct || h.unrealizedPnLPct >= cfg.takeProfitPct) {
          return {
            symbol,
            action: 'SELL',
            quantity: h.quantity,
            confidence: 0.89,
            rationale:
              h.unrealizedPnLPct <= -cfg.stopLossPct
                ? `Tight stop-loss exit at ${h.unrealizedPnLPct.toFixed(2)}%`
                : `Aggressive profit capture at +${h.unrealizedPnLPct.toFixed(2)}%`,
          };
        }
      }

      // 2. Rank companies by short-term momentum surge
      const rankedByMomentum = [...companies]
        .map((c) => {
          const prices = c.priceHistory.map((p) => p.close);
          const prev3 = prices.length > 3 ? prices[prices.length - 4] : c.previousClose;
          const mom3Pct = prev3 > 0 ? ((c.currentPrice - prev3) / prev3) * 100 : 0;
          return { company: c, mom3Pct };
        })
        .sort((a, b) => b.mom3Pct - a.mom3Pct);

      const topMover = rankedByMomentum[0];
      if (topMover && topMover.mom3Pct > 0.25 && spendableCash > topMover.company.currentPrice) {
        const comp = topMover.company;
        const currentPosVal = agent.holdings[comp.symbol]?.marketValue || 0;
        const roomInPos = Math.max(0, maxPositionDollars - currentPosVal);
        const multiplier = interactionMode === 'COMPETITIVE' ? 0.65 : 0.5;
        const targetSpend = Math.min(spendableCash * multiplier, roomInPos);
        const qty = Math.floor(targetSpend / comp.currentPrice);
        if (qty > 0) {
          return {
            symbol: comp.symbol,
            action: 'BUY',
            quantity: qty,
            confidence: 0.87,
            rationale: `High-beta breakout surge (+${topMover.mom3Pct.toFixed(2)}% 3-bar momentum) in ${comp.sector}`,
          };
        }
      }

      // If market is dropping sharply and holding shares, cut weakest performer
      const weakest = rankedByMomentum[rankedByMomentum.length - 1];
      if (weakest && weakest.mom3Pct < -0.5) {
        const held = agent.holdings[weakest.company.symbol]?.quantity || 0;
        if (held > 0) {
          return {
            symbol: weakest.company.symbol,
            action: 'SELL',
            quantity: held,
            confidence: 0.83,
            rationale: `Cutting short-term momentum breakdown (${weakest.mom3Pct.toFixed(2)}%)`,
          };
        }
      }

      return {
        symbol: topMover?.company.symbol || companies[0].symbol,
        action: 'HOLD',
        quantity: 0,
        confidence: 0.7,
        rationale: 'Scanning order flow for high-velocity momentum breakout',
      };
    }

    case 'TREND_FOLLOWING': {
      // Evaluate SMA(short) vs SMA(long) + RSI confirmation across universe
      const candidates = [...companies].sort((a, b) => b.volume - a.volume);

      for (const comp of candidates) {
        const prices = comp.priceHistory.map((p) => p.close);
        const smaShort = calculateSimpleMovingAverage(prices, cfg.shortWindow);
        const smaLong = calculateSimpleMovingAverage(prices, cfg.longWindow);
        const rsi = calculateRSI(prices, 12);
        const heldQty = agent.holdings[comp.symbol]?.quantity || 0;

        const trendSpreadPct = smaLong > 0 ? ((smaShort - smaLong) / smaLong) * 100 : 0;

        // Trend reversal sell signal
        if (heldQty > 0 && (trendSpreadPct < -0.35 || rsi > 76)) {
          return {
            symbol: comp.symbol,
            action: 'SELL',
            quantity: heldQty,
            confidence: 0.88,
            rationale: `Trend exhaustion: SMA(${cfg.shortWindow})=${smaShort.toFixed(2)} crossed below SMA(${cfg.longWindow})=${smaLong.toFixed(2)}, RSI=${rsi.toFixed(1)}`,
          };
        }

        // Golden crossover entry signal
        const coordBoost = interactionMode === 'COORDINATED' && consensusSignal < -0.3 ? false : true;
        if (coordBoost && trendSpreadPct > 0.35 && rsi >= 48 && rsi <= 70) {
          const currentPosVal = agent.holdings[comp.symbol]?.marketValue || 0;
          const roomInPos = Math.max(0, maxPositionDollars - currentPosVal);
          const targetSpend = Math.min(spendableCash * 0.4, roomInPos * 0.6);
          const qty = Math.floor(targetSpend / comp.currentPrice);
          if (qty > 0) {
            return {
              symbol: comp.symbol,
              action: 'BUY',
              quantity: qty,
              confidence: 0.86,
              rationale: `Bullish MA crossover: SMA(${cfg.shortWindow}) +${trendSpreadPct.toFixed(2)}% above SMA(${cfg.longWindow}) with RSI=${rsi.toFixed(1)}`,
            };
          }
        }
      }

      return {
        symbol: candidates[0].symbol,
        action: 'HOLD',
        quantity: 0,
        confidence: 0.75,
        rationale: 'Waiting for confirmed multi-horizon moving average crossover',
      };
    }

    case 'RISK_MINIMIZING': {
      // 1. Check portfolio concentration constraints and rebalance overweight assets
      for (const symbol of Object.keys(agent.holdings)) {
        const h = agent.holdings[symbol];
        if (h.allocationPct > cfg.maxPositionPct) {
          const excessPct = h.allocationPct - cfg.maxPositionPct;
          const trimValue = (excessPct / 100) * agent.totalValue;
          const trimQty = Math.max(1, Math.ceil(trimValue / h.currentPrice));
          if (trimQty <= h.quantity) {
            return {
              symbol,
              action: 'SELL',
              quantity: trimQty,
              confidence: 0.92,
              rationale: `Risk parity rebalance: ${symbol} weight ${h.allocationPct.toFixed(1)}% exceeds ${cfg.maxPositionPct}% concentration limit`,
            };
          }
        }
      }

      // 2. Find asset with lowest correlation & volatility relative to existing holdings
      const heldSymbols = Object.keys(agent.holdings).filter((s) => agent.holdings[s].quantity > 0);
      const scored = companies
        .filter((c) => !heldSymbols.includes(c.symbol) || (agent.holdings[c.symbol]?.allocationPct || 0) < cfg.maxPositionPct * 0.6)
        .map((c) => {
          const cReturns = calculateReturnSeries(c.priceHistory.map((p) => p.close));
          let avgCorr = 0;
          if (heldSymbols.length > 0) {
            let corrSum = 0;
            for (const hs of heldSymbols) {
              const hComp = companies.find((x) => x.symbol === hs);
              if (hComp) {
                const hReturns = calculateReturnSeries(hComp.priceHistory.map((p) => p.close));
                corrSum += calculateCorrelation(cReturns, hReturns);
              }
            }
            avgCorr = corrSum / heldSymbols.length;
          }
          const riskScore = c.volatility * 100 + avgCorr * 1.5;
          return { company: c, avgCorr, riskScore };
        })
        .sort((a, b) => a.riskScore - b.riskScore);

      const bestDiversifier = scored[0];
      if (bestDiversifier && spendableCash > bestDiversifier.company.currentPrice * 2) {
        const comp = bestDiversifier.company;
        const currentPosVal = agent.holdings[comp.symbol]?.marketValue || 0;
        const roomInPos = Math.max(0, maxPositionDollars - currentPosVal);
        const targetSpend = Math.min(spendableCash * 0.3, roomInPos * 0.5);
        const qty = Math.floor(targetSpend / comp.currentPrice);
        if (qty > 0) {
          return {
            symbol: comp.symbol,
            action: 'BUY',
            quantity: qty,
            confidence: 0.84,
            rationale: `Minimum-variance allocation (${comp.sector}, Avg Corr ${bestDiversifier.avgCorr.toFixed(2)}, Vol ${(comp.volatility * 100).toFixed(1)}%)`,
          };
        }
      }

      return {
        symbol: bestDiversifier?.company.symbol || companies[0].symbol,
        action: 'HOLD',
        quantity: 0,
        confidence: 0.8,
        rationale: 'Portfolio variance and cross-sector correlations within target risk budget',
      };
    }

    case 'Q_LEARNING':
    case 'DQN': {
      // Pick focus company (rotate among active holdings or liquid tech/finance leaders)
      const heldList = Object.keys(agent.holdings).filter((s) => agent.holdings[s].quantity > 0);
      const targetCompany =
        heldList.length > 0 && rng.next() < 0.55
          ? companies.find((c) => c.symbol === rng.choice(heldList)) || companies[0]
          : rng.choice(companies.slice(0, 6));

      const prices = targetCompany.priceHistory.map((p) => p.close);
      const holding = agent.holdings[targetCompany.symbol];
      const sharesHeld = holding ? holding.quantity : 0;
      const avgCost = holding ? holding.averageCost : 0;

      const mdpState = extractMDPState({
        prices,
        cash: agent.cash,
        sharesHeld,
        averageCost: avgCost,
        currentPrice: targetCompany.currentPrice,
      });

      const chosenAction =
        agent.archetype === 'Q_LEARNING'
          ? qEngine.chooseAction(mdpState.stateKey, mdpState.stateLabel, true)
          : dqnEngine.chooseAction(mdpState.continuous, true);

      if (chosenAction === 'BUY') {
        const currentPosVal = holding?.marketValue || 0;
        const roomInPos = Math.max(0, maxPositionDollars - currentPosVal);
        const targetSpend = Math.min(spendableCash * 0.35, roomInPos * 0.6);
        const qty = Math.floor(targetSpend / targetCompany.currentPrice);
        if (qty > 0) {
          const qVals = qEngine.getQValues(mdpState.stateKey, mdpState.stateLabel);
          return {
            symbol: targetCompany.symbol,
            action: 'BUY',
            quantity: qty,
            confidence: 0.85,
            rationale:
              agent.archetype === 'Q_LEARNING'
                ? `MDP Policy BUY [Q(s,BUY)=${qVals.buy.toFixed(3)}, ε=${qEngine.epsilon.toFixed(2)}]`
                : `DQN Neural Policy BUY [Replay=${dqnEngine.getBufferCount()}, ε=${dqnEngine.epsilon.toFixed(2)}]`,
            stateSummary: mdpState.stateLabel,
          };
        }
      } else if (chosenAction === 'SELL' && sharesHeld > 0) {
        const sellQty = Math.max(1, Math.floor(sharesHeld * 0.6));
        const qVals = qEngine.getQValues(mdpState.stateKey, mdpState.stateLabel);
        return {
          symbol: targetCompany.symbol,
          action: 'SELL',
          quantity: sellQty,
          confidence: 0.84,
          rationale:
            agent.archetype === 'Q_LEARNING'
              ? `MDP Policy SELL [Q(s,SELL)=${qVals.sell.toFixed(3)}, ε=${qEngine.epsilon.toFixed(2)}]`
              : `DQN Neural Policy SELL [Replay=${dqnEngine.getBufferCount()}, ε=${dqnEngine.epsilon.toFixed(2)}]`,
          stateSummary: mdpState.stateLabel,
        };
      }

      return {
        symbol: targetCompany.symbol,
        action: 'HOLD',
        quantity: 0,
        confidence: 0.76,
        rationale:
          agent.archetype === 'Q_LEARNING'
            ? `MDP Policy HOLD on state [${mdpState.stateLabel}]`
            : `DQN Value Network HOLD on state [${mdpState.stateLabel}]`,
        stateSummary: mdpState.stateLabel,
      };
    }
  }
}
