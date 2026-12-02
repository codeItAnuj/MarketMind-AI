import assert from 'node:assert/strict';
import test from 'node:test';
import { decideAgentAction, initializeAgents } from './agents';
import { updateAgentPortfolioValuation, VirtualExchange } from './exchange';
import { analyzeBimatrixGame, PRESET_MARKET_GAMES } from './gameTheory';
import { GeneticStrategyOptimizer } from './geneticEngine';
import { buildInitialCompanies, getHistoricalMarketDataset } from './marketData';
import { MarketSimulationEngine } from './marketEngine';
import {
  calculateMaxDrawdownPct,
  calculateReturnSeries,
  calculateSharpeRatio,
  calculateSimpleMovingAverage,
} from './metrics';
import {
  computeRiskAwareReward,
  DeepQNetworkEngine,
  extractMDPState,
  QLearningTradingEngine,
} from './rlEngine';
import { SeededRNG } from './rng';

test('Reproducible SeededRNG and Synthetic Market Generation', () => {
  const rng1 = new SeededRNG(42);
  const rng2 = new SeededRNG(42);
  assert.equal(rng1.next(), rng2.next());
  assert.equal(rng1.nextGaussian(), rng2.nextGaussian());

  const compsA = buildInitialCompanies(12345, 20);
  const compsB = buildInitialCompanies(12345, 20);
  assert.equal(compsA.length, 12);
  assert.equal(compsA[0].currentPrice, compsB[0].currentPrice);
  assert.equal(compsA[5].priceHistory.length, compsB[5].priceHistory.length);
});

test('Order Validation: Rejects insufficient cash, insufficient shares, invalid symbol, and invalid quantity', () => {
  const exchange = new VirtualExchange();
  const companies = buildInitialCompanies(42, 15);
  const agents = initializeAgents(10000);
  const agent = agents[0];
  const nvtx = companies.find((c) => c.symbol === 'NVTX')!;

  // 1. Reject spending more cash than available
  const overBuy = exchange.validateOrder(agent, nvtx, 'BUY', 'MARKET', 500, nvtx.currentPrice, 0.1, 15);
  assert.equal(overBuy.valid, false);
  assert.match(overBuy.reason, /Insufficient cash/);

  // 2. Reject selling shares not owned
  const nakedSell = exchange.validateOrder(agent, nvtx, 'SELL', 'MARKET', 10, nvtx.currentPrice, 0.1, 15);
  assert.equal(nakedSell.valid, false);
  assert.match(nakedSell.reason, /Insufficient share quantity/);

  // 3. Reject invalid symbol
  const badSym = exchange.validateOrder(agent, undefined, 'BUY', 'MARKET', 5, 100, 0.1, 15);
  assert.equal(badSym.valid, false);
  assert.match(badSym.reason, /Invalid stock symbol/);

  // 4. Reject non-positive or fractional quantity
  const badQty = exchange.validateOrder(agent, nvtx, 'BUY', 'MARKET', -5, nvtx.currentPrice, 0.1, 15);
  assert.equal(badQty.valid, false);
  assert.match(badQty.reason, /Invalid order quantity/);
});

test('Order Matching, Trade Execution, Cash Balance, Share Balance, and Portfolio Valuation', () => {
  const exchange = new VirtualExchange();
  const companies = buildInitialCompanies(42, 15);
  const nvtx = companies.find((c) => c.symbol === 'NVTX')!;
  const agentsList = initializeAgents(100000);
  const buyer = agentsList[0];
  const seller = agentsList[1];
  const allAgents = new Map(agentsList.map((a) => [a.id, a]));
  const companiesBySymbol = new Map(companies.map((c) => [c.symbol, c]));

  // First let seller acquire 20 shares from DMM liquidity book
  const initBuy = exchange.submitOrder({
    simulationId: 'SIM-TEST',
    agent: seller,
    allAgents,
    company: nvtx,
    side: 'BUY',
    type: 'MARKET',
    quantity: 20,
    reason: 'Initial acquisition',
    tick: 1,
    transactionFeePct: 0.1,
    circuitBreakerPct: 12,
  });
  assert.equal(initBuy.order.status, 'FILLED');
  assert.equal(seller.holdings['NVTX'].quantity, 20);
  assert.ok(seller.cash < 100000);

  // Seller posts resting LIMIT SELL order for 10 shares at currentPrice
  const limitPrice = nvtx.currentPrice;
  const restingSell = exchange.submitOrder({
    simulationId: 'SIM-TEST',
    agent: seller,
    allAgents,
    company: nvtx,
    side: 'SELL',
    type: 'LIMIT',
    quantity: 10,
    limitPrice,
    reason: 'Resting limit ask',
    tick: 2,
    transactionFeePct: 0.1,
    circuitBreakerPct: 12,
  });

  // Buyer posts matching LIMIT BUY order for 10 shares at limitPrice
  const incomingBuy = exchange.submitOrder({
    simulationId: 'SIM-TEST',
    agent: buyer,
    allAgents,
    company: nvtx,
    side: 'BUY',
    type: 'LIMIT',
    quantity: 10,
    limitPrice,
    reason: 'Crossing limit bid',
    tick: 2,
    transactionFeePct: 0.1,
    circuitBreakerPct: 12,
  });

  assert.equal(incomingBuy.order.status, 'FILLED');
  assert.equal(buyer.holdings['NVTX'].quantity, 10);
  assert.equal(restingSell.order.filledQuantity, 10);
  assert.equal(Number(seller.holdings['NVTX'].quantity), 10);

  // Update price and check portfolio valuation
  nvtx.currentPrice = Number((nvtx.currentPrice * 1.1).toFixed(2));
  updateAgentPortfolioValuation(buyer, companiesBySymbol);
  assert.ok(buyer.unrealizedPnL > 0);
  assert.equal(
    buyer.totalValue,
    Number((buyer.cash + buyer.holdings['NVTX'].marketValue).toFixed(2))
  );
});

test('Q-Learning Bellman Update & Deep Q-Network Replay Training', () => {
  const qEngine = new QLearningTradingEngine(101);
  const stateA = '1:1:0:1:1';
  const stateB = '2:1:0:1:1';

  const beforeQ = qEngine.getQValues(stateA).buy;
  assert.equal(beforeQ, 0);

  const reward = computeRiskAwareReward({
    prevPortfolioValue: 100000,
    newPortfolioValue: 101200,
    transactionFeePaid: 10,
    action: 'BUY',
    allocationRatio: 0.3,
    stepVolatilityPct: 1.2,
    currentDrawdownPct: 0.5,
  });
  assert.ok(reward > 0);

  const tdErr = qEngine.updatePolicy(stateA, 'BullMA', 'BUY', reward, stateB, 'BullMA+');
  assert.ok(tdErr > 0);
  const afterQ = qEngine.getQValues(stateA).buy;
  assert.ok(afterQ > beforeQ);

  // Test DQN neural forward pass and replay training step
  const dqn = new DeepQNetworkEngine(202);
  const mdp = extractMDPState({
    prices: [100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115],
    cash: 80000,
    sharesHeld: 100,
    averageCost: 105,
    currentPrice: 115,
  });
  assert.equal(mdp.continuous.length, 7);
  for (let i = 0; i < 20; i++) {
    dqn.remember(mdp.continuous, 'BUY', 1.2, mdp.continuous, false);
  }
  const loss = dqn.trainStep();
  assert.ok(Number.isFinite(loss) && loss >= 0);
});

test('Genetic Algorithm Operators: Crossover, Mutation, and Chronological Evolution', () => {
  const ga = new GeneticStrategyOptimizer(303);
  const p1 = ga.createRandomChromosome('P1');
  const p2 = ga.createRandomChromosome('P2');
  const child = ga.crossover(p1, p2, 'C1');
  assert.ok(child.shortMaPeriod < child.longMaPeriod);

  const mutated = ga.mutate(child, 1.0);
  assert.ok(mutated.shortMaPeriod < mutated.longMaPeriod);

  const bars = getHistoricalMarketDataset('NVTX').slice(0, 80);
  const generations = ga.evolveStrategies({
    bars,
    populationSize: 8,
    generations: 4,
    mutationRate: 0.25,
    elitismCount: 2,
  });
  assert.equal(generations.length, 4);
  assert.ok(Number.isFinite(generations[3].bestTrainFitness));
});

test('Financial Performance Metrics & Agent Decision Logic & Game Theory Verification', () => {
  const series = [100000, 102000, 101000, 104000, 103000, 106000];
  const returns = calculateReturnSeries(series);
  assert.equal(returns.length, 5);

  const sharpe = calculateSharpeRatio(returns);
  assert.ok(sharpe > 0);

  const maxDd = calculateMaxDrawdownPct([100, 110, 99, 105, 112]);
  assert.equal(Number(maxDd.toFixed(2)), 10.0);

  const sma = calculateSimpleMovingAverage([10, 20, 30, 40, 50], 3);
  assert.equal(sma, 40);

  // Verify Game Theory Pure Nash Equilibrium detection on Prisoner's Dilemma
  const pd = analyzeBimatrixGame(PRESET_MARKET_GAMES[0]);
  assert.equal(pd.pureNashEquilibria.length, 1);
  assert.equal(pd.pureNashEquilibria[0].rowPayoff, 3);
  assert.equal(pd.pureNashEquilibria[0].colPayoff, 3);

  // Verify MarketSimulationEngine full tick & reset preservation
  const sim = new MarketSimulationEngine({ seed: 99, startingCapital: 100000 });
  const tickBefore = sim.currentTick;
  sim.stepTick();
  assert.equal(sim.currentTick, tickBefore + 1);

  for (const agent of sim.agents.values()) {
    assert.ok(agent.cash >= 0, `Agent ${agent.name} cash must never be negative`);
    const proposal = decideAgentAction({
      agent,
      companies: sim.companies,
      qEngine: sim.qEngine,
      dqnEngine: sim.dqnEngine,
      rng: new SeededRNG(42),
      interactionMode: 'INDEPENDENT',
      consensusSignal: 0,
    });
    assert.ok(['BUY', 'SELL', 'HOLD'].includes(proposal.action));
  }
});
