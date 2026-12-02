import dotenv from 'dotenv';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { DatabaseManager } from './src/db/database';
import { runHistoricalBacktest } from './src/engine/backtester';
import { analyzeBimatrixGame, PRESET_MARKET_GAMES } from './src/engine/gameTheory';
import { getHistoricalMarketDataset } from './src/engine/marketData';
import { MarketSimulationEngine } from './src/engine/marketEngine';
import { DEFAULT_REWARD_PARAMS, runRLTrainingSession } from './src/engine/rlEngine';
import {
  BacktestRequest,
  GeneticGenerationSummary,
  RLTrainingEpisode,
} from './src/types/market';

dotenv.config();

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  app.use(express.json({ limit: '5mb' }));

  const db = new DatabaseManager();
  const sim = new MarketSimulationEngine();

  // Pre-seed initial RL training curves and Genetic Generations so the labs are immediately rich
  const initialHistoricalBars = getHistoricalMarketDataset('NVTX');
  let rlTrainingHistory: RLTrainingEpisode[] = runRLTrainingSession({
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
    qEngine: sim.qEngine,
    dqnEngine: sim.dqnEngine,
  });

  const initialDqnHistory = runRLTrainingSession({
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
    qEngine: sim.qEngine,
    dqnEngine: sim.dqnEngine,
  });

  rlTrainingHistory = [...rlTrainingHistory, ...initialDqnHistory];
  db.saveRLTrainingEpisodes(rlTrainingHistory);

  let geneticHistory: GeneticGenerationSummary[] = sim.geneticOptimizer.evolveStrategies({
    bars: initialHistoricalBars.slice(0, 140),
    populationSize: 16,
    generations: 12,
    mutationRate: 0.25,
    elitismCount: 2,
    startingCapital: 100000,
    transactionFeePct: 0.1,
  });
  db.saveGeneticGenerations(geneticHistory);

  const syncToDb = () => {
    const snap = sim.getFullStateSnapshot();
    db.syncSimulationState({
      config: snap.config,
      status: snap.status,
      currentTick: snap.currentTick,
      marketIndex: snap.marketIndex,
      companies: snap.companies,
      agents: snap.agents,
      newOrders: snap.recentOrders.slice(0, 15),
      newTrades: snap.executedTrades.slice(0, 15),
    });
  };
  syncToDb();

  // Broadcast live state over WebSockets
  const broadcastState = (eventType = 'STATE_UPDATE') => {
    const payload = JSON.stringify({
      type: eventType,
      data: sim.getFullStateSnapshot(),
    });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  };

  let simTimer: NodeJS.Timeout | null = null;

  const stopTimer = () => {
    if (simTimer) {
      clearInterval(simTimer);
      simTimer = null;
    }
  };

  const startTimer = () => {
    stopTimer();
    simTimer = setInterval(() => {
      if (sim.status !== 'RUNNING') {
        stopTimer();
        return;
      }
      sim.stepTick();
      if (sim.currentTick % 3 === 0) {
        syncToDb();
      }
      broadcastState('TICK_UPDATE');
    }, sim.config.tickIntervalMs);
  };

  wss.on('connection', (ws) => {
    ws.send(
      JSON.stringify({
        type: 'INITIAL_STATE',
        data: sim.getFullStateSnapshot(),
      })
    );
  });

  // ============================================================================
  // REST API ENDPOINTS
  // ============================================================================

  app.get('/api/state', (_req, res) => {
    res.json({
      ...sim.getFullStateSnapshot(),
      rlTrainingHistory,
      geneticHistory,
      dbStats: db.getDatabaseStats(),
    });
  });

  app.post('/api/simulation/control', (req, res) => {
    const { action, tickIntervalMs } = req.body;

    if (tickIntervalMs && Number(tickIntervalMs) >= 200) {
      sim.config.tickIntervalMs = Number(tickIntervalMs);
      if (sim.status === 'RUNNING') {
        startTimer();
      }
    }

    if (action === 'START' || action === 'RESUME') {
      sim.status = 'RUNNING';
      startTimer();
    } else if (action === 'PAUSE') {
      sim.status = 'PAUSED';
      stopTimer();
    } else if (action === 'STEP') {
      sim.status = 'PAUSED';
      stopTimer();
      sim.stepTick();
    } else if (action === 'RESET') {
      stopTimer();
      sim.reset(req.body.config);
    }

    syncToDb();
    broadcastState('CONTROL_UPDATE');
    res.json(sim.getFullStateSnapshot());
  });

  app.post('/api/simulation/config', (req, res) => {
    const {
      name,
      scenario,
      seed,
      startingCapital,
      transactionFeePct,
      maxPriceImpactPct,
      circuitBreakerPct,
      tickIntervalMs,
      maxDurationTicks,
      interactionMode,
      resetNow,
    } = req.body;

    const updates: Record<string, unknown> = {};
    if (name) updates.name = String(name);
    if (scenario) updates.scenario = scenario;
    if (seed !== undefined) updates.seed = Number(seed);
    if (startingCapital !== undefined) updates.startingCapital = Number(startingCapital);
    if (transactionFeePct !== undefined) updates.transactionFeePct = Number(transactionFeePct);
    if (maxPriceImpactPct !== undefined) updates.maxPriceImpactPct = Number(maxPriceImpactPct);
    if (circuitBreakerPct !== undefined) updates.circuitBreakerPct = Number(circuitBreakerPct);
    if (tickIntervalMs !== undefined) updates.tickIntervalMs = Math.max(200, Number(tickIntervalMs));
    if (maxDurationTicks !== undefined) updates.maxDurationTicks = Number(maxDurationTicks);
    if (interactionMode) updates.interactionMode = interactionMode;

    if (resetNow) {
      stopTimer();
      sim.reset(updates);
    } else {
      sim.config = { ...sim.config, ...updates };
      if (sim.status === 'RUNNING' && tickIntervalMs !== undefined) {
        startTimer();
      }
    }

    syncToDb();
    broadcastState('CONFIG_UPDATE');
    res.json(sim.getFullStateSnapshot());
  });

  app.post('/api/agents/:id/toggle', (req, res) => {
    const agent = sim.agents.get(req.params.id);
    if (!agent) {
      res.status(404).json({ error: 'Agent not found' });
      return;
    }
    if (req.body.enabled !== undefined) {
      agent.enabled = Boolean(req.body.enabled);
    } else {
      agent.enabled = !agent.enabled;
    }
    if (req.body.config) {
      agent.config = { ...agent.config, ...req.body.config };
    }
    syncToDb();
    broadcastState('AGENT_UPDATE');
    res.json({ agent, state: sim.getFullStateSnapshot() });
  });

  app.post('/api/orders', (req, res) => {
    try {
      const { agentId, symbol, side, type, quantity, limitPrice } = req.body;
      const result = sim.submitManualOrder({
        agentId,
        symbol,
        side,
        type,
        quantity: Number(quantity),
        limitPrice: limitPrice ? Number(limitPrice) : undefined,
      });
      syncToDb();
      broadcastState('ORDER_SUBMITTED');
      res.json({
        ...result,
        state: sim.getFullStateSnapshot(),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Order execution failed';
      res.status(400).json({ error: message });
    }
  });

  app.delete('/api/orders/:id', (req, res) => {
    const cancelled = sim.exchange.cancelOrder(req.params.id);
    if (!cancelled) {
      res.status(404).json({ error: 'Open order not found' });
      return;
    }
    syncToDb();
    broadcastState('ORDER_CANCELLED');
    res.json({ cancelled, state: sim.getFullStateSnapshot() });
  });

  app.post('/api/rl/train', (req, res) => {
    const {
      algorithm = 'Q_LEARNING',
      symbol = 'NVTX',
      episodes = 20,
      learningRate = algorithm === 'Q_LEARNING' ? 0.15 : 0.008,
      discountFactor = 0.95,
      initialEpsilon = 0.35,
      epsilonDecay = 0.93,
      rewardParams = DEFAULT_REWARD_PARAMS,
    } = req.body;

    const bars = getHistoricalMarketDataset(symbol);
    const newEpisodes = runRLTrainingSession({
      algorithm,
      symbol,
      bars: bars.slice(0, 150),
      episodes: Math.min(60, Math.max(2, Number(episodes))),
      startingCapital: sim.config.startingCapital,
      transactionFeePct: sim.config.transactionFeePct,
      learningRate: Number(learningRate),
      discountFactor: Number(discountFactor),
      initialEpsilon: Number(initialEpsilon),
      epsilonDecay: Number(epsilonDecay),
      rewardParams,
      qEngine: sim.qEngine,
      dqnEngine: sim.dqnEngine,
    });

    rlTrainingHistory = [
      ...rlTrainingHistory.filter((e) => e.algorithm !== algorithm),
      ...newEpisodes,
    ];
    db.saveRLTrainingEpisodes(newEpisodes);

    res.json({
      episodes: newEpisodes,
      allTrainingHistory: rlTrainingHistory,
      qTableTopStates: sim.qEngine.exportQTable().slice(0, 30),
      dqnReplayBufferSize: sim.dqnEngine.getBufferCount(),
    });
  });

  app.post('/api/genetic/evolve', (req, res) => {
    const {
      symbol = 'NVTX',
      populationSize = 18,
      generations = 15,
      mutationRate = 0.25,
      elitismCount = 2,
    } = req.body;

    const bars = getHistoricalMarketDataset(symbol);
    geneticHistory = sim.geneticOptimizer.evolveStrategies({
      bars: bars.slice(0, 180),
      populationSize: Math.min(40, Math.max(6, Number(populationSize))),
      generations: Math.min(40, Math.max(3, Number(generations))),
      mutationRate: Number(mutationRate),
      elitismCount: Math.max(1, Number(elitismCount)),
      startingCapital: sim.config.startingCapital,
      transactionFeePct: sim.config.transactionFeePct,
    });

    db.saveGeneticGenerations(geneticHistory);
    res.json({
      symbol,
      geneticHistory,
      bestChromosome: sim.geneticOptimizer.getBestChromosome(),
    });
  });

  app.get('/api/historical/:symbol', (req, res) => {
    const bars = getHistoricalMarketDataset(req.params.symbol);
    res.json({ symbol: req.params.symbol, bars });
  });

  app.post('/api/backtest', (req, res) => {
    const request: BacktestRequest = {
      symbol: req.body.symbol || 'NVTX',
      startDate: req.body.startDate || '2025-01-02',
      endDate: req.body.endDate || '2025-12-31',
      agentType: req.body.agentType || 'Q_LEARNING',
      startingCapital: Number(req.body.startingCapital || 100000),
      transactionFeePct: Number(req.body.transactionFeePct ?? 0.1),
      trainSplitPct: Number(req.body.trainSplitPct || 60),
      valSplitPct: Number(req.body.valSplitPct || 20),
    };

    const company =
      sim.companies.find((c) => c.symbol === request.symbol) || sim.companies[0];
    const allBars = getHistoricalMarketDataset(company.symbol);

    const result = runHistoricalBacktest({
      request,
      companyName: company.name,
      allBars,
      qEngine: sim.qEngine,
      dqnEngine: sim.dqnEngine,
      bestGeneticChromosome: sim.geneticOptimizer.getBestChromosome(),
    });

    db.saveBacktestResult(result);
    res.json(result);
  });

  app.get('/api/game-theory/presets', (_req, res) => {
    const analyses = PRESET_MARKET_GAMES.map((g) => ({
      id: g.id,
      analysis: analyzeBimatrixGame(g),
    }));
    res.json({ presets: analyses });
  });

  app.post('/api/game-theory/analyze', (req, res) => {
    const analysis = analyzeBimatrixGame({
      gameName: req.body.gameName || 'Custom Strategic Payoff Matrix',
      rowPlayerName: req.body.rowPlayerName || 'Agent Alpha',
      colPlayerName: req.body.colPlayerName || 'Agent Beta',
      rowActions: req.body.rowActions || ['Strategy A1', 'Strategy A2'],
      colActions: req.body.colActions || ['Strategy B1', 'Strategy B2'],
      payoffs: req.body.payoffs,
    });
    res.json(analysis);
  });

  app.get('/api/database/stats', (_req, res) => {
    res.json(db.getDatabaseStats());
  });

  // Mount Vite middleware in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MarketMind AI Quantitative Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
