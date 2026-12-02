# MarketMind AI — UI/UX Design System & Modern Redesign Specification (`DESIGN.md`)

**Product:** MarketMind AI — Autonomous Multi-Agent Financial Market Simulation & Strategy Evolution Platform  
**Design Paradigm:** Atmospheric Minimalism & High-Craft Quantitative Dark UI (inspired by Linear, Raycast, TradingView Pro, and Bloomberg Launchpad)  
**Target Aesthetic:** Whisper-quiet luxury, razor-sharp tabular data density, zero-latency visual hierarchy, and scannable algorithmic transparency.

---

## 1. Visual Direction & Design Philosophy

1. **Intentional Dark Mode ("Carbon & Obsidian Slate"):**
   - Avoid flat `#000000` backgrounds or harsh `#FFFFFF` borders. Use layered carbon-navy surfaces with `1px solid` hairline borders (`rgba(148, 163, 184, 0.12)`) that define spatial regions without visual clutter.
2. **Semantic Financial Color Discipline:**
   - Every color in the interface carries strict quantitative meaning:
     - **Emerald (`#10B981`)**: Positive return, bullish momentum, buy execution, profitable PnL, Pareto-optimal equilibrium.
     - **Rose (`#F43F5E`)**: Negative return, bearish drawdown, sell execution, stop-loss trigger, order rejection.
     - **Cyan (`#06B6D4`)**: AI policy intelligence, active MDP state, reinforcement learning telemetry, primary interactive focus.
     - **Amber (`#F59E0B`)**: Paused state, exploration epsilon ($\epsilon$), volatility warning, out-of-sample validation split.
     - **Violet (`#8B5CF6`)**: Deep Q-Network neural architecture, genetic chromosome mutation, mixed-strategy Nash equilibrium.
3. **Tabular Numeric Precision:**
   - Every price, percentage, tick counter, Q-value, Sharpe ratio, and order book level **must** enforce `font-variant-numeric: tabular-nums` (`tabular-nums` in Tailwind) so live WebSocket ticks never cause horizontal layout jitter.
4. **Card & Panel Density Rules:**
   - Maximum **3–4 data points per KPI card** (Metric Label, Primary Tabular Value, Delta/Context Sub-label).
   - Maximum **4 cards in a single row** (or an 8-card 2×4 / 4×2 executive strip on ultra-wide viewports) with `12px–16px` (`gap-3` or `gap-4`) grid spacing.
   - Required minimum padding between cards: `12px` (`gap-3`), with `16px–20px` (`p-4` or `p-5`) internal card padding.

---

## 2. Color Tokens & Surface Palette

Copy and paste these CSS custom properties into `src/index.css` when restyling:

```css
:root {
  /* Core Canvas & Elevation Surfaces */
  --bg-canvas: #060A12;              /* Deepest app background */
  --bg-surface-1: #0B1120;           /* Primary panel / card surface */
  --bg-surface-2: #111827;           /* Elevated sub-panel / table header / input well */
  --bg-surface-3: #1E293B;           /* Hover row / active control surface */
  --bg-glass: rgba(15, 23, 42, 0.78);/* Sticky top header & modal backdrop with backdrop-blur-md */

  /* Typography Hierarchy */
  --text-primary: #F8FAFC;           /* High-contrast headlines & primary numbers */
  --text-secondary: #94A3B8;         /* Section descriptions & table labels */
  --text-muted: #64748B;             /* Axis ticks, timestamps, inactive metadata */

  /* Semantic Quantitative Accents */
  --accent-primary: #06B6D4;         /* Cyan 500 — AI & Interactive Primary */
  --accent-primary-glow: rgba(6, 182, 212, 0.15);
  --signal-bull: #10B981;            /* Emerald 500 — Buy / Positive Return */
  --signal-bull-subtle: rgba(16, 185, 129, 0.12);
  --signal-bear: #F43F5E;            /* Rose 500 — Sell / Negative Return / Drawdown */
  --signal-bear-subtle: rgba(244, 63, 94, 0.12);
  --signal-warn: #F59E0B;            /* Amber 500 — Paused / Validation / Volatility */
  --signal-neural: #8B5CF6;          /* Violet 500 — DQN / Genetic Evolution */

  /* Agent Identity Palette (Consistent Across All Charts & Badges) */
  --agent-conservative: #38BDF8;     /* Aegis Capital — Sky Blue */
  --agent-aggressive: #F43F5E;       /* Vanguard Alpha — Electric Rose */
  --agent-trend: #10B981;            /* Meridian Momentum — Emerald */
  --agent-risk-min: #A855F7;         /* Parity Shield — Purple */
  --agent-q-learning: #F59E0B;       /* AlphaQ Policy — Amber Gold */
  --agent-dqn: #06B6D4;              /* DeepMind-Q Net — Cyan */

  /* Borders & Hairlines */
  --border-subtle: rgba(148, 163, 184, 0.12);
  --border-active: rgba(6, 182, 212, 0.45);
}
```

---

## 3. Typography & Scannable Hierarchy

| Role | Font Family | CSS / Tailwind Classes | Usage |
| :--- | :--- | :--- | :--- |
| **UI & Controls (`--font-sans`)** | `'Inter'`, system-ui, sans-serif | `font-sans tracking-tight` | Navigation, card titles, agent reasoning, buttons, form labels |
| **Quantitative Data (`--font-mono`)** | `'JetBrains Mono'`, monospace | `font-mono tabular-nums` | Stock prices, PnL, Q-table cells, order book levels, Sharpe/drawdown metrics |

### Typographic Scale
- **Module Title (H1/H2):** `text-base` (`16px`) or `text-lg` (`18px`), `font-semibold text-slate-100 tracking-tight`
- **Card Header (H3):** `text-xs` (`12px`) or `text-sm` (`14px`), `font-semibold text-slate-200`
- **Primary KPI Metric:** `text-xl` (`20px`) to `text-2xl` (`24px`), `font-bold font-mono tabular-nums text-slate-100`
- **Table Cell / Ticker Price:** `text-xs` (`12px`), `font-mono tabular-nums`
- **Micro-Metadata / Axis Labels:** `text-[11px]`, `text-slate-400 font-mono`

---

## 4. Spatial Architecture & Shell Blueprint

MarketMind AI uses a **Fixed Full-Viewport Workspace Shell (`h-screen overflow-hidden flex flex-col`)** so the user never loses sight of live simulation controls while scrolling deep analytical views.

```text
+-----------------------------------------------------------------------------------+
| TOP COMMAND HEADER (h-14, sticky, border-b border-slate-800)                      |
| [Logo: MarketMind AI]  |  Status: RUNNING · Sim Time · Tick # · Scenario · Seed   |
|                        |  [Start/Pause] [Step +1] [Reset] [Speed 1.0x] [Profile]  |
+------------------------+----------------------------------------------------------+
| LEFT SIDEBAR           | MAIN MODULE VIEWPORT                                     |
| (w-64 on desktop,      | (flex-1 overflow-y-auto p-4 lg:p-5 space-y-4)            |
|  horizontal pill bar   |                                                          |
|  on mobile <768px)     |  +----------------------------------------------------+  |
|                        |  | Top KPI Strip / Context Controls                   |  |
|  1. Overview           |  +----------------------------------------------------+  |
|  2. Live Market        |  | Primary Interactive Canvas (12-Column CSS Grid)    |  |
|  3. AI Agent Arena     |  |  - Left 8 Cols: Primary Chart / Visual Matrix      |  |
|  4. Virtual Exchange   |  |  - Right 4 Cols: Action Feed / Parameter Controls  |  |
|  5. Portfolio Analytics|  +----------------------------------------------------+  |
|  6. RL Lab             |  | Secondary Data Table / Depth Book / Tear-Sheet     |  |
|  7. Genetic Lab        |  +----------------------------------------------------+  |
|  8. Leaderboard        |                                                          |
|  9. Backtesting        |                                                          |
| 10. Sim Settings       |                                                          |
|------------------------|                                                          |
| Live Agent Standings   |                                                          |
| Mini Equity Ticker     |                                                          |
+------------------------+----------------------------------------------------------+
```

---

## 5. Module-by-Module UI Redesign Specifications

### Module 1: Overview (Executive Command Center)
- **Top KPI Strip:** 8 compact metric cards (`grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3`) showing:
  1. Market Composite Index & % Change
  2. Listed Companies (`12`) & Advancing/Declining ratio
  3. Total Trading Volume & Current Tick
  4. Active AI Agents (`6 / 6`) & Interaction Mode
  5. Executed Simulated Trades & Fee Tier
  6. Best Performing Ticker & Return
  7. Worst Performing Ticker & Return
  8. Market Sentiment Badge (`BULLISH` / `BEARISH` / `NEUTRAL`)
- **Primary Split Canvas (`grid-cols-1 lg:grid-cols-12 gap-4`):**
  - **Left 8 Columns:** Stacked **Multi-Agent Equity Curve Competition Chart** (6 color-coded agent lines starting at `$100,000`) and **MarketMind Composite Index Chart**.
  - **Right 4 Columns:** Real-time **Live Autonomous Agent Decisions Feed** (scrollable card stream with `BUY`/`SELL`/`HOLD` badge, agent name, confidence %, and natural-language reasoning) + **Simulated Market News & Macro Shocks** feed.
- **Bottom Section:** Interactive Candlestick preview + 12-company live quote table with quick `Trade` action buttons.

### Module 2: Live Market (Equities & Candlestick Terminal)
- **Left 8 Columns:** High-contrast SVG **Candlestick & Volume Chart** with header ticker selector, OHLCV summary strip, volatility/beta badges, and toggleable `Candlestick` vs. `Price Curve` modes.
- **Right 4 Columns:** **Order Book Supply/Demand Imbalance Bars** for all 12 stocks (visualizing live buy pressure vs. sell pressure in real time) + Sector Performance breakdown.

### Module 3: AI Agent Arena & Game Theory Verifier
- **Top Section:** 6 **Autonomous Agent Control Cards** (`grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4`). Each card includes:
  - Agent Name, Archetype Badge, Color Dot, and `Enabled / Disabled` toggle button.
  - 4 core metrics: Total Equity (`$`), Return (`%`), Cash Balance (`$`), and Sharpe Ratio.
  - Interactive parameter sliders (`Risk Tolerance`, `Max Position Size %`, `Exploration ε`) that update the live engine immediately.
  - Latest decision callout box with reasoning text.
- **Bottom Section (Game Theory & Bimatrix Nash Equilibrium Verifier):**
  - Interaction Mode Selector (`INDEPENDENT`, `COORDINATED`, `COMPETITIVE`) + Row Agent vs. Column Agent selectors + Game Type (`2x2 Liquidity Game` vs. `3x3 Action Game`).
  - Visual **Bimatrix Payoff Table** where cells verified as a **Pure-Strategy Nash Equilibrium** receive an Emerald border glow (`border-emerald-500/60 bg-emerald-950/30`) and `★ NASH EQ` badge, and **Pareto Optimal** cells receive a Cyan badge.
  - Mathematical verification summary card displaying pure equilibria, dominant strategies, and interior **Mixed-Strategy Nash Equilibrium** probabilities $(p^*, q^*)$.

### Module 4: Virtual Exchange (Order Ticket, Order Book & Trade Tape)
- **3-Column Trading Desk Layout (`grid-cols-1 lg:grid-cols-12 gap-4`):**
  - **Left 4 Columns (Order Entry Ticket):** Select Acting Portfolio (any of the 6 AI agents), Stock Symbol, Side (`BUY` emerald toggle / `SELL` rose toggle), Order Type (`MARKET` / `LIMIT`), Share Quantity, and Limit Price. Displays live pre-trade cost estimate, transaction fee, and instant validation feedback banner (e.g., rejecting insufficient cash, insufficient shares, or circuit-breaker violations).
  - **Center 4 Columns (Level-2 Order Book Depth):** Split `BUY BIDS` (emerald horizontal depth bars) and `SELL ASKS` (rose horizontal depth bars) for the selected ticker, plus open limit orders with one-click `Cancel`.
  - **Right 4 Columns (Executed Trade Tape & Validation Audit Log):** Chronological stream of matched fills showing execution price, shares, buyer/seller agent IDs, and fee.

### Module 5: Portfolio Analytics (Quantitative Tear-Sheet)
- **Agent Selector Bar:** Pill tabs for all 6 agents showing live return %.
- **KPI Summary Row:** Total Portfolio Equity, Cash Reserve & Ratio, Unrealized + Realized PnL, Annualized Sharpe Ratio, Maximum Drawdown, and Win Rate.
- **Visual Analytics Grid:**
  - Portfolio Equity Trajectory vs. Starting Capital.
  - Sector Allocation Horizontal Progress Bars.
  - Active Holdings Table (Symbol, Shares, Avg Cost, Current Price, Market Value, Unrealized PnL %, Weight %).
  - **Cross-Asset Return Correlation Matrix** (color-coded heatmap table from `-1.00` inverse correlation in cyan to `+1.00` high correlation in rose).

### Module 6: Reinforcement Learning Lab (Q-Learning & Deep Q-Network Studio)
- **Left 4 Columns (Hyperparameter & Reward Shaping Control Deck):**
  - Algorithm Switcher: `Tabular Q-Learning` vs. `Deep Q-Network (DQN)`.
  - Target Asset selector & Training Episodes slider (`5–50`).
  - Hyperparameter sliders: Learning Rate ($\alpha$), Discount Factor ($\gamma$), Initial Exploration ($\epsilon$), and $\epsilon$-Decay Rate.
  - **Risk-Aware Reward Shaping Box:** Sliders for Volatility Risk Penalty and Drawdown Penalty with live mathematical formula display:
    `R = 100·ΔV - 1.5·Fee - w_risk·(Alloc·σ) - 0.08·Turnover - w_dd·Drawdown`
  - Primary CTA button: `Train Q-Learning / DQN (N Episodes)` + telemetry box showing Visited MDP States, Replay Buffer size (`1500` transitions), and Neural Architecture (`7-D Input → 16 LeakyReLU → 3 Q(s,a)`).
- **Right 8 Columns (2×2 Learning Diagnostic Grid):**
  1. **Episode Reward & Cumulative Learning Curve**
  2. **Terminal Portfolio Value Over Training ($)**
  3. **Epsilon-Greedy Exploration Decay & Trade Frequency Curve** (or **DQN Experience Replay MSE Loss Curve**)
  4. **Learned Bellman Q-Table Policy Matrix:** Scannable tabular matrix of top visited MDP states (`BullMA | ΔP(2) | LowVol | LightPos | InProfit`) with `Q(BUY)`, `Q(SELL)`, `Q(HOLD)`, and greedy `Policy` badge.

### Module 7: Genetic Strategy Lab (Evolutionary Optimizer)
- **Left 4 Columns (Evolutionary Controls & Best Chromosome Card):**
  - Target Historical Dataset selector, Population Size slider (`8–30`), Generations slider (`5–25`), Mutation Rate slider (`5%–50%`), and Elite Survivors slider (`1–5`).
  - **Best Evolved Strategy Chromosome Card** highlighting optimal genes (`Short/Long MA`, `RSI Period`, `RSI Buy/Sell Thresholds`, `Stop-Loss / Take-Profit %`, `Position Size %`).
- **Right 8 Columns:**
  - **Fitness Evolution Curve Across Generations** plotting Best Train Fitness (Emerald), Population Average Fitness (Cyan), and Out-of-Sample Validation Fitness (Amber).
  - **Generation Population Chromosome Table** comparing every evolved individual's genes, Train Return, Out-of-Sample Validation Return, and Sharpe Ratio.

### Module 8: Competition Leaderboard
- **5 Ranking Category Tabs:**
  1. `1. Highest Total Return`
  2. `2. Highest Sharpe Ratio`
  3. `3. Lowest Max Drawdown`
  4. `4. Best Risk-Adjusted`
  5. `5. Most Consistent`
- **Full-Width Leaderboard Table** with rank badges (`#1`, `#2`, `#3`), agent identity, portfolio value, total return, Sharpe ratio, max drawdown, annualized volatility, win rate, and trade count.
- **Cumulative Return Trajectory Comparison Chart** overlaying all 6 agents' percentage return curves.

### Module 9: Historical Backtesting (Chronological Train / Validation / Test Engine)
- **Left 4 Columns (Backtest Configuration & Split Visualizer):**
  - Historical Asset Dataset (`250 Trading Days`), AI Strategy under test (`Tabular Q-Learning`, `Deep Q-Network`, `Genetic Evolved Best`, `Trend-Following`, `Aggressive`, `Conservative`, `Risk-Minimizing`), Initial Capital, and Chronological Split (`60% Train / 20% Val / 20% Test` or `70% / 15% / 15%`).
  - Visual **3-Color Split Bar** (Cyan = Train, Amber = Validation, Emerald = Out-of-Sample Test) with explicit anti-look-ahead bias guarantee.
- **Right 8 Columns:**
  - **Multi-Benchmark Equity Curve Chart** with vertical dashed boundary lines separating the **TRAIN**, **VALIDATION**, and **OUT-OF-SAMPLE TEST** phases.
  - **6-Strategy Benchmark Comparison Cards** (Selected Strategy, Buy & Hold, MA Crossover, Q-Learning, DQN, Genetic Best) showing full-period return, out-of-sample test return, Sharpe ratio, and max drawdown.

### Module 10: Simulation Settings & Persistent Database Inspector
- **Left 7 Columns:** Form controls for Simulation Run Label, Market Regime Scenario (`BULL`, `BEAR`, `SIDEWAYS`, `VOLATILE`), Reproducible Mulberry32 PRNG Seed, Starting Capital, Transaction Fee %, Circuit Breaker Limit %, Tick Speed Interval, and Multi-Agent Interaction Mode, with `Apply Live Parameters` and `Reset & Launch New Simulation Run` actions.
- **Right 5 Columns:**
  - **Active Autonomous Agent Roster** with quick Enable/Disable toggles.
  - **Persistent Relational Database Schema Grid (14 SQLite Tables)** showing live row counts across `Users`, `Companies`, `SimulationRuns`, `MarketSnapshots`, `Agents`, `AgentConfigurations`, `Portfolios`, `Holdings`, `Orders`, `ExecutedTrades`, `TrainingEpisodes`, `AgentRewards`, `GeneticGenerations`, and `BacktestResults`.

---

## 6. Component Styling Recipes (Tailwind CSS v4)

### 6.1 Quantitative Panel Card
```tsx
<section className="bg-slate-900/75 border border-slate-800/90 rounded-lg p-4 shadow-sm backdrop-blur-sm">
  <div className="flex items-center justify-between gap-2 mb-3">
    <div>
      <h3 className="text-sm font-semibold text-slate-100 tracking-tight">Panel Title</h3>
      <p className="text-xs text-slate-400">Concise quantitative subtitle</p>
    </div>
  </div>
  {/* Panel Content */}
</section>
```

### 6.2 Semantic Signal Pill / Action Badge
```tsx
{/* BUY / Bullish */}
<span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
  BUY
</span>

{/* SELL / Bearish */}
<span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">
  SELL
</span>

{/* HOLD / Neutral */}
<span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded bg-slate-800 text-slate-300 border border-slate-700">
  HOLD
</span>
```

### 6.3 High-Density Financial Data Table
```tsx
<div className="overflow-x-auto">
  <table className="w-full text-left border-collapse text-xs">
    <thead>
      <tr className="border-b border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        <th className="py-2 px-2.5">Symbol</th>
        <th className="py-2 px-2.5 text-right">Price</th>
        <th className="py-2 px-2.5 text-right">Δ%</th>
      </tr>
    </thead>
    <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
      <tr className="hover:bg-slate-800/40 transition-colors">
        <td className="py-2 px-2.5 font-semibold text-slate-100">NVTX</td>
        <td className="py-2 px-2.5 text-right text-slate-200">$244.19</td>
        <td className="py-2 px-2.5 text-right text-emerald-400">+2.03%</td>
      </tr>
    </tbody>
  </table>
</div>
```

---

## 7. Redesign Checklist & Anti-Slop Guardrails

- [ ] **No Neon Cyberpunk Overkill:** Keep backgrounds deep carbon-navy (`#060A12` / `#0B1120`) and limit glowing accents to active selection states, equilibrium highlights, and chart series.
- [ ] **Zero Unaligned Numbers:** Right-align all numerical columns (`text-right font-mono tabular-nums`) and left-align text/symbol columns.
- [ ] **No Truncated Labels:** Ensure sidebar width (`md:w-64`) and button containers (`whitespace-nowrap shrink-0`) fit full module titles (`6. Reinforcement Learning Lab`) without ellipsis clipping.
- [ ] **Responsive Breakpoints:** Collapse the left sidebar into a horizontal scrollable navigation bar on screens `< 768px` (`flex-col md:flex-row`) so mobile and tablet viewports receive 100% horizontal width for charts and tables.
