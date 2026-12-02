import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import {
  AgentState,
  BacktestComparisonResponse,
  Company,
  ExecutedTrade,
  GeneticGenerationSummary,
  Order,
  RLTrainingEpisode,
  SimulationConfig,
} from '../types/market';

/**
 * Relational Database Persistence Manager (SQLite via better-sqlite3).
 * Implements all 14 required relational tables with primary keys, foreign keys,
 * indexes, and timestamps:
 * 1. Users
 * 2. Companies
 * 3. MarketSnapshots
 * 4. Agents
 * 5. AgentConfigurations
 * 6. Portfolios
 * 7. Holdings
 * 8. Orders
 * 9. ExecutedTrades
 * 10. SimulationRuns
 * 11. TrainingEpisodes
 * 12. AgentRewards
 * 13. GeneticGenerations
 * 14. BacktestResults
 */
export class DatabaseManager {
  private db: Database.Database;

  constructor(dbPath?: string) {
    const resolvedPath = dbPath || process.env.DATABASE_URL || path.resolve(process.cwd(), 'marketmind.db');
    this.db = this.openWithRecovery(resolvedPath);
    this.initializeSchema();
    this.seedDefaultUser();
  }

  private openWithRecovery(resolvedPath: string): Database.Database {
    const tryOpen = () => {
      const conn = new Database(resolvedPath);
      conn.pragma('journal_mode = DELETE');
      conn.pragma('foreign_keys = ON');
      conn.pragma('quick_check');
      return conn;
    };

    try {
      return tryOpen();
    } catch {
      for (const suffix of ['', '-wal', '-shm', '-journal']) {
        const target = `${resolvedPath}${suffix}`;
        if (fs.existsSync(target)) {
          try {
            fs.unlinkSync(target);
          } catch {
            // ignore unlink errors
          }
        }
      }
      return tryOpen();
    }
  }

  private initializeSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS Users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        role TEXT NOT NULL,
        institution TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS Companies (
        id TEXT PRIMARY KEY,
        symbol TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        sector TEXT NOT NULL,
        current_price REAL NOT NULL,
        previous_close REAL NOT NULL,
        volume INTEGER NOT NULL,
        volatility REAL NOT NULL,
        market_cap REAL NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS SimulationRuns (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        scenario TEXT NOT NULL,
        seed INTEGER NOT NULL,
        starting_capital REAL NOT NULL,
        transaction_fee_pct REAL NOT NULL,
        interaction_mode TEXT NOT NULL,
        current_tick INTEGER NOT NULL,
        status TEXT NOT NULL,
        market_index REAL NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS MarketSnapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        simulation_id TEXT NOT NULL,
        tick INTEGER NOT NULL,
        symbol TEXT NOT NULL,
        price REAL NOT NULL,
        volume INTEGER NOT NULL,
        market_index REAL NOT NULL,
        timestamp TEXT NOT NULL,
        FOREIGN KEY (simulation_id) REFERENCES SimulationRuns(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_snapshots_sim_tick ON MarketSnapshots(simulation_id, tick);

      CREATE TABLE IF NOT EXISTS Agents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        archetype TEXT NOT NULL,
        description TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS AgentConfigurations (
        agent_id TEXT PRIMARY KEY,
        max_position_pct REAL NOT NULL,
        cash_reserve_pct REAL NOT NULL,
        stop_loss_pct REAL NOT NULL,
        take_profit_pct REAL NOT NULL,
        short_window INTEGER NOT NULL,
        long_window INTEGER NOT NULL,
        volatility_threshold REAL NOT NULL,
        learning_rate REAL,
        discount_factor REAL,
        epsilon REAL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (agent_id) REFERENCES Agents(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS Portfolios (
        id TEXT PRIMARY KEY,
        simulation_id TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        starting_capital REAL NOT NULL,
        cash REAL NOT NULL,
        total_value REAL NOT NULL,
        realized_pnl REAL NOT NULL,
        unrealized_pnl REAL NOT NULL,
        total_return_pct REAL NOT NULL,
        sharpe_ratio REAL NOT NULL,
        max_drawdown_pct REAL NOT NULL,
        win_rate REAL NOT NULL,
        total_trades INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (simulation_id) REFERENCES SimulationRuns(id) ON DELETE CASCADE,
        FOREIGN KEY (agent_id) REFERENCES Agents(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS Holdings (
        id TEXT PRIMARY KEY,
        portfolio_id TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        average_cost REAL NOT NULL,
        current_price REAL NOT NULL,
        market_value REAL NOT NULL,
        unrealized_pnl REAL NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (portfolio_id) REFERENCES Portfolios(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS Orders (
        id TEXT PRIMARY KEY,
        simulation_id TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        agent_name TEXT NOT NULL,
        symbol TEXT NOT NULL,
        side TEXT NOT NULL,
        type TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        filled_quantity INTEGER NOT NULL,
        price REAL NOT NULL,
        status TEXT NOT NULL,
        reason TEXT NOT NULL,
        tick INTEGER NOT NULL,
        timestamp TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_orders_sim ON Orders(simulation_id, tick);

      CREATE TABLE IF NOT EXISTS ExecutedTrades (
        id TEXT PRIMARY KEY,
        simulation_id TEXT NOT NULL,
        buy_order_id TEXT NOT NULL,
        sell_order_id TEXT NOT NULL,
        buyer_agent_id TEXT NOT NULL,
        seller_agent_id TEXT NOT NULL,
        symbol TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        price REAL NOT NULL,
        total_value REAL NOT NULL,
        fee REAL NOT NULL,
        tick INTEGER NOT NULL,
        timestamp TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_trades_sim ON ExecutedTrades(simulation_id, tick);

      CREATE TABLE IF NOT EXISTS TrainingEpisodes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        algorithm TEXT NOT NULL,
        symbol TEXT NOT NULL,
        episode INTEGER NOT NULL,
        total_reward REAL NOT NULL,
        cumulative_reward REAL NOT NULL,
        final_portfolio_value REAL NOT NULL,
        return_pct REAL NOT NULL,
        max_drawdown_pct REAL NOT NULL,
        sharpe_ratio REAL NOT NULL,
        epsilon REAL NOT NULL,
        trades_count INTEGER NOT NULL,
        loss REAL,
        timestamp TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS AgentRewards (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        agent_id TEXT NOT NULL,
        algorithm TEXT NOT NULL,
        episode INTEGER NOT NULL,
        reward REAL NOT NULL,
        portfolio_value REAL NOT NULL,
        epsilon REAL NOT NULL,
        timestamp TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS GeneticGenerations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        generation INTEGER NOT NULL,
        best_train_fitness REAL NOT NULL,
        avg_train_fitness REAL NOT NULL,
        best_validation_fitness REAL NOT NULL,
        best_chromosome_json TEXT NOT NULL,
        timestamp TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS BacktestResults (
        id TEXT PRIMARY KEY,
        symbol TEXT NOT NULL,
        strategy_name TEXT NOT NULL,
        starting_capital REAL NOT NULL,
        final_value REAL NOT NULL,
        total_return_pct REAL NOT NULL,
        in_sample_return_pct REAL NOT NULL,
        out_of_sample_return_pct REAL NOT NULL,
        sharpe_ratio REAL NOT NULL,
        max_drawdown_pct REAL NOT NULL,
        total_trades INTEGER NOT NULL,
        summary_json TEXT NOT NULL,
        timestamp TEXT NOT NULL
      );
    `);
  }

  private seedDefaultUser(): void {
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO Users (id, name, email, role, institution, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      'usr-quant-lead',
      'Dr. Aris Thorne (Lead Quant Researcher)',
      'researcher@marketmind.ai',
      'AI Systems Architect',
      'B.Tech Artificial Intelligence Research Lab',
      new Date().toISOString()
    );
  }

  public syncSimulationState(params: {
    config: SimulationConfig;
    status: string;
    currentTick: number;
    marketIndex: number;
    companies: Company[];
    agents: AgentState[];
    newOrders?: Order[];
    newTrades?: ExecutedTrade[];
  }): void {
    const { config, status, currentTick, marketIndex, companies, agents, newOrders = [], newTrades = [] } = params;
    const now = new Date().toISOString();

    const tx = this.db.transaction(() => {
      // 1. Upsert SimulationRuns
      this.db
        .prepare(
          `
        INSERT INTO SimulationRuns (
          id, name, scenario, seed, starting_capital, transaction_fee_pct,
          interaction_mode, current_tick, status, market_index, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          scenario = excluded.scenario,
          current_tick = excluded.current_tick,
          status = excluded.status,
          market_index = excluded.market_index,
          interaction_mode = excluded.interaction_mode,
          updated_at = excluded.updated_at
      `
        )
        .run(
          config.id,
          config.name,
          config.scenario,
          config.seed,
          config.startingCapital,
          config.transactionFeePct,
          config.interactionMode,
          currentTick,
          status,
          marketIndex,
          now,
          now
        );

      // 2. Upsert Companies & periodic MarketSnapshots
      const upsertComp = this.db.prepare(`
        INSERT INTO Companies (id, symbol, name, sector, current_price, previous_close, volume, volatility, market_cap, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          current_price = excluded.current_price,
          previous_close = excluded.previous_close,
          volume = excluded.volume,
          market_cap = excluded.market_cap,
          updated_at = excluded.updated_at
      `);

      const insertSnap = this.db.prepare(`
        INSERT INTO MarketSnapshots (simulation_id, tick, symbol, price, volume, market_index, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      for (const c of companies) {
        upsertComp.run(
          c.id,
          c.symbol,
          c.name,
          c.sector,
          c.currentPrice,
          c.previousClose,
          c.volume,
          c.volatility,
          c.marketCap,
          now
        );
        if (currentTick % 5 === 0) {
          insertSnap.run(config.id, currentTick, c.symbol, c.currentPrice, c.volume, marketIndex, now);
        }
      }

      // 3. Upsert Agents, AgentConfigurations, Portfolios, and Holdings
      const upsertAgent = this.db.prepare(`
        INSERT INTO Agents (id, name, archetype, description, enabled, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          enabled = excluded.enabled
      `);

      const upsertCfg = this.db.prepare(`
        INSERT INTO AgentConfigurations (
          agent_id, max_position_pct, cash_reserve_pct, stop_loss_pct, take_profit_pct,
          short_window, long_window, volatility_threshold, learning_rate, discount_factor, epsilon, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(agent_id) DO UPDATE SET
          max_position_pct = excluded.max_position_pct,
          cash_reserve_pct = excluded.cash_reserve_pct,
          stop_loss_pct = excluded.stop_loss_pct,
          take_profit_pct = excluded.take_profit_pct,
          epsilon = excluded.epsilon,
          updated_at = excluded.updated_at
      `);

      const upsertPortfolio = this.db.prepare(`
        INSERT INTO Portfolios (
          id, simulation_id, agent_id, starting_capital, cash, total_value,
          realized_pnl, unrealized_pnl, total_return_pct, sharpe_ratio, max_drawdown_pct, win_rate, total_trades, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          cash = excluded.cash,
          total_value = excluded.total_value,
          realized_pnl = excluded.realized_pnl,
          unrealized_pnl = excluded.unrealized_pnl,
          total_return_pct = excluded.total_return_pct,
          sharpe_ratio = excluded.sharpe_ratio,
          max_drawdown_pct = excluded.max_drawdown_pct,
          win_rate = excluded.win_rate,
          total_trades = excluded.total_trades,
          updated_at = excluded.updated_at
      `);

      const deleteHoldings = this.db.prepare(`DELETE FROM Holdings WHERE portfolio_id = ?`);
      const insertHolding = this.db.prepare(`
        INSERT INTO Holdings (id, portfolio_id, agent_id, symbol, quantity, average_cost, current_price, market_value, unrealized_pnl, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const a of agents) {
        upsertAgent.run(a.id, a.name, a.archetype, a.description, a.enabled ? 1 : 0, now);
        upsertCfg.run(
          a.id,
          a.config.maxPositionPct,
          a.config.cashReservePct,
          a.config.stopLossPct,
          a.config.takeProfitPct,
          a.config.shortWindow,
          a.config.longWindow,
          a.config.volatilityThreshold,
          a.config.learningRate ?? null,
          a.config.discountFactor ?? null,
          a.config.epsilon ?? null,
          now
        );

        const portfolioId = `${config.id}-${a.id}`;
        upsertPortfolio.run(
          portfolioId,
          config.id,
          a.id,
          a.startingCapital,
          a.cash,
          a.totalValue,
          a.realizedPnL,
          a.unrealizedPnL,
          a.totalReturnPct,
          a.sharpeRatio,
          a.maxDrawdownPct,
          a.winRate,
          a.totalTrades,
          now
        );

        deleteHoldings.run(portfolioId);
        for (const h of Object.values(a.holdings)) {
          if (h.quantity > 0) {
            insertHolding.run(
              `${portfolioId}-${h.symbol}`,
              portfolioId,
              a.id,
              h.symbol,
              h.quantity,
              h.averageCost,
              h.currentPrice,
              h.marketValue,
              h.unrealizedPnL,
              now
            );
          }
        }
      }

      // 4. Persist Orders & ExecutedTrades
      const insertOrder = this.db.prepare(`
        INSERT OR REPLACE INTO Orders (
          id, simulation_id, agent_id, agent_name, symbol, side, type, quantity, filled_quantity, price, status, reason, tick, timestamp
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const o of newOrders) {
        insertOrder.run(
          o.id,
          o.simulationId,
          o.agentId,
          o.agentName,
          o.symbol,
          o.side,
          o.type,
          o.quantity,
          o.filledQuantity,
          o.price,
          o.status,
          o.reason,
          o.tick,
          o.timestamp
        );
      }

      const insertTrade = this.db.prepare(`
        INSERT OR IGNORE INTO ExecutedTrades (
          id, simulation_id, buy_order_id, sell_order_id, buyer_agent_id, seller_agent_id, symbol, quantity, price, total_value, fee, tick, timestamp
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const t of newTrades) {
        insertTrade.run(
          t.id,
          t.simulationId,
          t.buyOrderId,
          t.sellOrderId,
          t.buyerAgentId,
          t.sellerAgentId,
          t.symbol,
          t.quantity,
          t.price,
          t.totalValue,
          t.fee,
          t.tick,
          t.timestamp
        );
      }
    });

    tx();
  }

  public saveRLTrainingEpisodes(episodes: RLTrainingEpisode[]): void {
    const insertEp = this.db.prepare(`
      INSERT INTO TrainingEpisodes (
        algorithm, symbol, episode, total_reward, cumulative_reward,
        final_portfolio_value, return_pct, max_drawdown_pct, sharpe_ratio, epsilon, trades_count, loss, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertReward = this.db.prepare(`
      INSERT INTO AgentRewards (agent_id, algorithm, episode, reward, portfolio_value, epsilon, timestamp)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const tx = this.db.transaction(() => {
      for (const ep of episodes) {
        insertEp.run(
          ep.algorithm,
          ep.symbol,
          ep.episode,
          ep.totalReward,
          ep.cumulativeReward,
          ep.finalPortfolioValue,
          ep.returnPct,
          ep.maxDrawdownPct,
          ep.sharpeRatio,
          ep.epsilon,
          ep.tradesCount,
          ep.loss ?? null,
          ep.timestamp
        );
        insertReward.run(
          ep.algorithm === 'Q_LEARNING' ? 'agent-rl' : 'agent-dqn',
          ep.algorithm,
          ep.episode,
          ep.totalReward,
          ep.finalPortfolioValue,
          ep.epsilon,
          ep.timestamp
        );
      }
    });
    tx();
  }

  public saveGeneticGenerations(generations: GeneticGenerationSummary[]): void {
    const insertGen = this.db.prepare(`
      INSERT INTO GeneticGenerations (
        generation, best_train_fitness, avg_train_fitness, best_validation_fitness, best_chromosome_json, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?)
    `);
    const tx = this.db.transaction(() => {
      for (const g of generations) {
        insertGen.run(
          g.generation,
          g.bestTrainFitness,
          g.avgTrainFitness,
          g.bestValidationFitness,
          JSON.stringify(g.bestChromosome),
          g.timestamp
        );
      }
    });
    tx();
  }

  public saveBacktestResult(res: BacktestComparisonResponse): void {
    this.db
      .prepare(
        `
      INSERT OR REPLACE INTO BacktestResults (
        id, symbol, strategy_name, starting_capital, final_value,
        total_return_pct, in_sample_return_pct, out_of_sample_return_pct,
        sharpe_ratio, max_drawdown_pct, total_trades, summary_json, timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
      )
      .run(
        res.id,
        res.symbol,
        res.primaryStrategy.strategyName,
        res.startingCapital,
        res.primaryStrategy.finalValue,
        res.primaryStrategy.totalReturnPct,
        res.primaryStrategy.inSampleReturnPct,
        res.primaryStrategy.outOfSampleReturnPct,
        res.primaryStrategy.sharpeRatio,
        res.primaryStrategy.maxDrawdownPct,
        res.primaryStrategy.totalTrades,
        JSON.stringify({
          symbol: res.symbol,
          startDate: res.startDate,
          endDate: res.endDate,
          primaryStrategy: {
            ...res.primaryStrategy,
            equityCurve: res.primaryStrategy.equityCurve.slice(-30),
          },
        }),
        res.timestamp
      );
  }

  public getDatabaseStats() {
    const tables = [
      'Users',
      'Companies',
      'SimulationRuns',
      'MarketSnapshots',
      'Agents',
      'AgentConfigurations',
      'Portfolios',
      'Holdings',
      'Orders',
      'ExecutedTrades',
      'TrainingEpisodes',
      'AgentRewards',
      'GeneticGenerations',
      'BacktestResults',
    ];
    const counts: Record<string, number> = {};
    for (const t of tables) {
      const row = this.db.prepare(`SELECT COUNT(*) as count FROM ${t}`).get() as { count: number };
      counts[t] = row.count;
    }
    const recentRuns = this.db
      .prepare(`SELECT * FROM SimulationRuns ORDER BY updated_at DESC LIMIT 10`)
      .all();
    const recentTraining = this.db
      .prepare(`SELECT * FROM TrainingEpisodes ORDER BY id DESC LIMIT 30`)
      .all();

    return { tableCounts: counts, recentRuns, recentTraining };
  }
}
