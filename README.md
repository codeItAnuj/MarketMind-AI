# MarketMind AI — Autonomous Multi-Agent Financial Market Simulation & Strategy Evolution Platform

MarketMind AI is a full-stack quantitative finance simulation, autonomous multi-agent ecosystem, Reinforcement Learning (Q-Learning & Deep Q-Networks), Genetic Algorithm strategy optimization, and Game Theory research platform built for an advanced B.Tech Artificial Intelligence project.

> **Educational & Research Notice**: All market data, agent portfolios, and order executions operate strictly with virtual capital (`$100,000` default virtual USD per agent). No real financial transactions are executed.

---

## 1. Architecture & Project Structure

```text
/
├── server.ts                                 # Express + WebSocket (/ws) + REST API server
├── python_service/
│   └── marketmind_ai_service.py              # Standalone PyTorch DQN & Gymnasium AI microservice contract
├── src/
│   ├── types/
│   │   └── market.ts                         # Domain interfaces for Market, Orders, Agents, RL, GA, Game Theory
│   ├── db/
│   │   └── database.ts                       # Relational SQLite (better-sqlite3) database with 14 tables
│   ├── engine/
│   │   ├── rng.ts                            # Deterministic Mulberry32 PRNG + Box-Muller Gaussian generator
│   │   ├── metrics.ts                        # SMA, EMA, RSI, Sharpe Ratio, Max Drawdown, Volatility, Correlation
│   │   ├── marketData.ts                     # 12 listed companies across 7 sectors + 250-day historical datasets
│   │   ├── exchange.ts                       # Order validation, price-time matching, DMM liquidity & settlement
│   │   ├── agents.ts                         # 6 autonomous AI investor policies (Conservative, Aggressive, Trend, Risk, Q-Learning, DQN)
│   │   ├── rlEngine.ts                       # Tabular Q-Learning + Neural Deep Q-Network (Experience Replay + Target Net)
│   │   ├── geneticEngine.ts                  # Tournament selection, uniform crossover, Gaussian mutation, elitism
│   │   ├── gameTheory.ts                     # Bimatrix Pure & Mixed-Strategy Nash Equilibrium mathematical verifier
│   │   ├── backtester.ts                     # Chronological Train/Val/Test split backtester (zero look-ahead bias)
│   │   ├── marketEngine.ts                   # Multi-agent tick orchestrator & supply/demand price formation
│   │   └── simulation.test.ts                # Automated unit tests via node:test
│   ├── components/
│   │   ├── Charts.tsx                        # Interactive SVG Candlestick, Volume, Equity & Drawdown charts
│   │   ├── MarketViews.tsx                   # 1. Overview & 2. Live Market Dashboard
│   │   ├── AgentAndPortfolioViews.tsx        # 3. AI Agent Arena, 5. Portfolio Analytics & 8. Competition Leaderboard
│   │   ├── ExchangeAndLabsViews.tsx          # 4. Virtual Exchange, 6. RL Lab & 7. Genetic Strategy Lab
│   │   └── BacktestAndSettingsViews.tsx      # 9. Historical Backtesting + Game Theory & 10. Simulation Settings
│   ├── App.tsx                               # Terminal navigation shell + WebSocket live synchronization
│   ├── main.tsx                              # React entry point
│   └── index.css                             # Tailwind CSS v4 + IBM Plex Mono tabular numerals
```

---

## 2. Relational Database Schema (14 Tables)

Persisted automatically in `marketmind.db` via `better-sqlite3` with WAL mode and foreign key constraints:
1. `Users`
2. `Companies`
3. `MarketSnapshots`
4. `Agents`
5. `AgentConfigurations`
6. `Portfolios`
7. `Holdings`
8. `Orders`
9. `ExecutedTrades`
10. `SimulationRuns`
11. `TrainingEpisodes`
12. `AgentRewards`
13. `GeneticGenerations`
14. `BacktestResults`

---

## 3. Environment Variables

Defined in `.env.example`:
- `DATABASE_URL`: Path to SQLite database file (defaults to `./marketmind.db`).
- `PYTHON_AI_SERVICE_URL`: Optional URL for the standalone Python PyTorch microservice (`http://localhost:8000`).
- `GEMINI_API_KEY`: Injected at runtime if AI commentary extensions are used.

---

## 4. Running & Testing the Application

```bash
# Install dependencies
npm install

# Run automated unit tests (Order validation, Matching, Valuation, Q-Learning, DQN, GA, Metrics)
npx --yes tsx --test src/engine/simulation.test.ts

# Start the full-stack server (Express API + WebSockets + Vite Frontend on port 3000)
npm run dev

# Type-check & build production bundle
npm run lint
npm run build
```
