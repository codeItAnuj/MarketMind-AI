import {
  Activity,
  ArrowLeftRight,
  Award,
  BarChart3,
  BrainCircuit,
  Dna,
  FastForward,
  History,
  LayoutDashboard,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Sun,
  UserCheck,
  Users,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { AgentAndPortfolioViews } from './components/AgentAndPortfolioViews';
import { BacktestView, SimulationSettingsView } from './components/BacktestAndSettingsViews';
import {
  GeneticStrategyLabView,
  ReinforcementLearningLabView,
  VirtualExchangeView,
} from './components/ExchangeAndLabsViews';
import { MarketViews } from './components/MarketViews';
import { LocalBrowserSimulationRuntime } from './engine/localClientEngine';
import {
  AgentDecisionLog,
  AgentState,
  BacktestComparisonResponse,
  BacktestRequest,
  Company,
  ExecutedTrade,
  GeneticGenerationSummary,
  MarketNewsEvent,
  Order,
  OrderType,
  QTableEntry,
  RLTrainingEpisode,
  SimulationConfig,
} from './types/market';

type NavTabId =
  | 'overview'
  | 'market'
  | 'arena'
  | 'exchange'
  | 'portfolio'
  | 'rl'
  | 'genetic'
  | 'leaderboard'
  | 'backtest'
  | 'settings';

interface FullAppState {
  config: SimulationConfig;
  status: 'IDLE' | 'RUNNING' | 'PAUSED' | 'COMPLETED';
  currentTick: number;
  marketIndex: number;
  marketIndexHistory: { tick: number; timestamp: string; value: number; volume: number }[];
  marketSentiment: string;
  advancingCount: number;
  decliningCount: number;
  totalVolume: number;
  totalTradesCount: number;
  bestPerformingStock: { symbol: string; name: string; price: number; changePct: number } | null;
  worstPerformingStock: { symbol: string; name: string; price: number; changePct: number } | null;
  companies: Company[];
  agents: AgentState[];
  openOrders: Order[];
  recentOrders: Order[];
  executedTrades: ExecutedTrade[];
  newsFeed: MarketNewsEvent[];
  activityFeed: AgentDecisionLog[];
  qTableTopStates: QTableEntry[];
  dqnReplayBufferSize: number;
}

const SIDEBAR_ITEMS: { id: NavTabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: '1. Overview', icon: LayoutDashboard },
  { id: 'market', label: '2. Live Market', icon: Activity },
  { id: 'arena', label: '3. AI Agent Arena', icon: Users },
  { id: 'exchange', label: '4. Virtual Exchange', icon: ArrowLeftRight },
  { id: 'portfolio', label: '5. Portfolio Analytics', icon: BarChart3 },
  { id: 'rl', label: '6. Reinforcement Learning Lab', icon: BrainCircuit },
  { id: 'genetic', label: '7. Genetic Strategy Lab', icon: Dna },
  { id: 'leaderboard', label: '8. Competition Leaderboard', icon: Award },
  { id: 'backtest', label: '9. Historical Backtesting', icon: History },
  { id: 'settings', label: '10. Simulation Settings', icon: Settings },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTabId>('overview');
  const [simState, setSimState] = useState<FullAppState | null>(null);
  const [rlTrainingHistory, setRlTrainingHistory] = useState<RLTrainingEpisode[]>([]);
  const [geneticHistory, setGeneticHistory] = useState<GeneticGenerationSummary[]>([]);
  const [dbStats, setDbStats] = useState<{
    tableCounts: Record<string, number>;
    recentRuns: Record<string, unknown>[];
  } | null>(null);
  const [orderTargetSymbol, setOrderTargetSymbol] = useState<string>('NVTX');
  const [showProfileModal, setShowProfileModal] = useState<boolean>(false);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      document.documentElement.classList.contains('dark') ||
      localStorage.getItem('marketmind-theme') === 'dark'
    );
  });
  const wsRef = useRef<WebSocket | null>(null);
  const localEngineRef = useRef<LocalBrowserSimulationRuntime | null>(null);
  const useLocalEngineRef = useRef<boolean>(false);

  useEffect(() => {
    const root = document.documentElement;
    if (isDarkMode) {
      root.classList.add('dark');
      localStorage.setItem('marketmind-theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('marketmind-theme', 'light');
    }
  }, [isDarkMode]);

  const activateLocalEngine = () => {
    if (!localEngineRef.current) {
      localEngineRef.current = new LocalBrowserSimulationRuntime();
    }
    useLocalEngineRef.current = true;
    const initial = localEngineRef.current.getInitialPayload();
    setSimState(initial);
    setRlTrainingHistory(initial.rlTrainingHistory);
    setGeneticHistory(initial.geneticHistory);
    setDbStats(initial.dbStats);
    return localEngineRef.current.subscribe((snap) => {
      setSimState(snap);
    });
  };

  useEffect(() => {
    let cancelled = false;
    let unsubscribeLocal: (() => void) | null = null;

    const init = async () => {
      try {
        const res = await fetch('/api/state');
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          throw new Error('Static host detected (no backend API)');
        }
        const data = await res.json();
        if (cancelled) return;
        if (!data || !data.companies) {
          throw new Error('Invalid state payload');
        }
        setSimState(data);
        if (data.rlTrainingHistory) setRlTrainingHistory(data.rlTrainingHistory);
        if (data.geneticHistory) setGeneticHistory(data.geneticHistory);
        if (data.dbStats) setDbStats(data.dbStats);

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws`;
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.data && msg.data.companies) {
              setSimState(msg.data);
            }
          } catch {
            // Ignore malformed message
          }
        };
      } catch {
        if (cancelled) return;
        unsubscribeLocal = activateLocalEngine();
      }
    };

    init();

    return () => {
      cancelled = true;
      wsRef.current?.close();
      unsubscribeLocal?.();
      localEngineRef.current?.dispose();
    };
  }, []);

  const handleSimulationControl = async (
    action: 'START' | 'PAUSE' | 'RESUME' | 'STEP' | 'RESET',
    tickIntervalMs?: number
  ) => {
    if (useLocalEngineRef.current && localEngineRef.current) {
      const updated = localEngineRef.current.controlSimulation(action, tickIntervalMs);
      setSimState(updated);
      setDbStats(localEngineRef.current.getDatabaseStats());
      return;
    }
    const res = await fetch('/api/simulation/control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, tickIntervalMs }),
    });
    const updated = await res.json();
    setSimState(updated);
    fetch('/api/database/stats')
      .then((r) => r.json())
      .then(setDbStats)
      .catch(() => {});
  };

  const handleToggleAgent = async (agentId: string, enabled: boolean) => {
    if (useLocalEngineRef.current && localEngineRef.current) {
      setSimState(localEngineRef.current.toggleAgent(agentId, enabled));
      return;
    }
    const res = await fetch(`/api/agents/${agentId}/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    const data = await res.json();
    if (data.state) setSimState(data.state);
  };

  const handleUpdateAgentConfig = async (
    agentId: string,
    configUpdates: Partial<AgentState['config']>
  ) => {
    if (useLocalEngineRef.current && localEngineRef.current) {
      setSimState(localEngineRef.current.toggleAgent(agentId, undefined, configUpdates));
      return;
    }
    const res = await fetch(`/api/agents/${agentId}/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config: configUpdates }),
    });
    const data = await res.json();
    if (data.state) setSimState(data.state);
  };

  const handleSubmitOrder = async (payload: {
    agentId: string;
    symbol: string;
    side: 'BUY' | 'SELL';
    type: OrderType;
    quantity: number;
    limitPrice?: number;
  }) => {
    if (useLocalEngineRef.current && localEngineRef.current) {
      const data = localEngineRef.current.submitOrder(payload);
      setSimState(data.state);
      setDbStats(localEngineRef.current.getDatabaseStats());
      return { order: data.order, trades: data.trades };
    }
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Order submission failed');
    }
    if (data.state) setSimState(data.state);
    return { order: data.order, trades: data.trades };
  };

  const handleCancelOrder = async (orderId: string) => {
    if (useLocalEngineRef.current && localEngineRef.current) {
      setSimState(localEngineRef.current.cancelOrder(orderId));
      return;
    }
    const res = await fetch(`/api/orders/${orderId}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (data.state) setSimState(data.state);
  };

  const handleTrainRL = async (payload: {
    algorithm: 'Q_LEARNING' | 'DQN';
    symbol: string;
    episodes: number;
    learningRate: number;
    discountFactor: number;
    initialEpsilon: number;
    epsilonDecay: number;
    rewardParams: {
      pnlWeight: number;
      transactionCostPenalty: number;
      riskPenaltyWeight: number;
      turnoverPenalty: number;
      drawdownPenaltyWeight: number;
    };
  }) => {
    if (useLocalEngineRef.current && localEngineRef.current) {
      const data = localEngineRef.current.trainRL(payload);
      setRlTrainingHistory(data.allTrainingHistory);
      if (simState) {
        setSimState({
          ...simState,
          qTableTopStates: data.qTableTopStates,
          dqnReplayBufferSize: data.dqnReplayBufferSize,
        });
      }
      setDbStats(localEngineRef.current.getDatabaseStats());
      return;
    }
    const res = await fetch('/api/rl/train', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.allTrainingHistory) {
      setRlTrainingHistory(data.allTrainingHistory);
    }
    if (simState && data.qTableTopStates) {
      setSimState({
        ...simState,
        qTableTopStates: data.qTableTopStates,
        dqnReplayBufferSize: data.dqnReplayBufferSize ?? simState.dqnReplayBufferSize,
      });
    }
  };

  const handleEvolveGenetic = async (payload: {
    symbol: string;
    populationSize: number;
    generations: number;
    mutationRate: number;
    elitismCount: number;
  }) => {
    if (useLocalEngineRef.current && localEngineRef.current) {
      const history = localEngineRef.current.evolveGenetic(payload);
      setGeneticHistory(history);
      setDbStats(localEngineRef.current.getDatabaseStats());
      return;
    }
    const res = await fetch('/api/genetic/evolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.geneticHistory) {
      setGeneticHistory(data.geneticHistory);
    }
  };

  const handleRunBacktest = async (
    req: BacktestRequest
  ): Promise<BacktestComparisonResponse> => {
    if (useLocalEngineRef.current && localEngineRef.current) {
      const out = localEngineRef.current.runBacktest(req);
      setDbStats(localEngineRef.current.getDatabaseStats());
      return out;
    }
    const res = await fetch('/api/backtest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });
    return res.json();
  };

  const handleUpdateSimConfig = async (
    updates: Partial<SimulationConfig> & { resetNow?: boolean }
  ) => {
    if (useLocalEngineRef.current && localEngineRef.current) {
      const updated = localEngineRef.current.updateConfig(updates);
      setSimState(updated);
      setDbStats(localEngineRef.current.getDatabaseStats());
      return;
    }
    const res = await fetch('/api/simulation/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    const data = await res.json();
    setSimState(data);
    fetch('/api/database/stats')
      .then((r) => r.json())
      .then(setDbStats)
      .catch(() => {});
  };

  if (!simState) {
    return (
      <div className="min-h-screen bg-[#F8F9FF] text-[#0B1C30] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="font-headline text-xl font-bold text-[#0037B0]">
            Initializing MarketMind AI Quantitative Engine...
          </div>
          <div className="text-xs text-[#5B5E6D] font-mono">
            Loading 12 Virtual Equities, 6 Autonomous AI Agents, Q-Learning Table, DQN Neural Network & SQLite Ledger
          </div>
        </div>
      </div>
    );
  }

  const isRunning = simState.status === 'RUNNING';
  const simClock = new Date(
    new Date('2026-01-02T09:30:00Z').getTime() + simState.currentTick * 60000
  )
    .toISOString()
    .replace('T', ' ')
    .slice(0, 19);

  return (
    <div className="h-screen overflow-hidden bg-[#F8F9FF] text-[#0B1C30] flex flex-col">
      {/* Top Institutional Command Header */}
      <header className="h-14 border-b border-[#C4C5D7] bg-white/95 backdrop-blur-md px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0 z-20">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => setActiveTab('overview')}
            className="font-headline text-xl font-bold tracking-tight text-[#0037B0] whitespace-nowrap shrink-0 flex items-center gap-2 hover:text-[#002884] transition-colors"
          >
            MarketMind AI
          </button>
        </div>

        {/* Zone 2: Live Simulation Telemetry (Clean Unboxed Typography) */}
        <div className="hidden lg:flex items-center gap-5 text-xs font-mono tabular-nums text-[#434655]">
          <div>
            <span className="text-[#5B5E6D]">Status:</span>{' '}
            <span
              className={`font-semibold ${
                isRunning ? 'text-[#006C4A]' : 'text-[#92400E]'
              }`}
            >
              {simState.status}
            </span>
          </div>
          <span className="text-[#C4C5D7]" aria-hidden="true">·</span>
          <div>
            <span className="text-[#5B5E6D]">Sim Time:</span>{' '}
            <span className="text-[#0B1C30] font-medium">{simClock} UTC</span>
            <span className="text-[#0037B0] font-semibold ml-1.5">
              (Tick #{simState.currentTick})
            </span>
          </div>
          <span className="text-[#C4C5D7]" aria-hidden="true">·</span>
          <div>
            <span className="text-[#5B5E6D]">Scenario:</span>{' '}
            <span className="text-[#0B1C30] font-medium">{simState.config.scenario}</span>
            <span className="text-[#5B5E6D] ml-1.5">· Seed #{simState.config.seed}</span>
          </div>
        </div>

        {/* Zone 3: Start / Pause / Step / Reset Controls & Profile */}
        <div className="flex items-center gap-2 shrink-0">
          {!isRunning ? (
            <button
              onClick={() => handleSimulationControl('START')}
              className="px-3.5 py-1.5 text-xs font-semibold bg-[#0037B0] hover:bg-[#002987] text-white rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs"
            >
              <Play className="w-3.5 h-3.5" />
              Start Simulation
            </button>
          ) : (
            <button
              onClick={() => handleSimulationControl('PAUSE')}
              className="px-3.5 py-1.5 text-xs font-semibold bg-[#92400E] hover:bg-[#78350F] text-white rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs"
            >
              <Pause className="w-3.5 h-3.5" />
              Pause Simulation
            </button>
          )}

          <button
            onClick={() => handleSimulationControl('STEP')}
            className="px-2.5 py-1.5 text-xs font-medium bg-[#EFF4FF] hover:bg-[#DCE9FF] text-[#0B1C30] border border-[#C4C5D7] rounded-lg flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
            title="Advance 1 Tick"
          >
            <FastForward className="w-3.5 h-3.5 text-[#0037B0]" />
            Step +1
          </button>

          <button
            onClick={() => handleSimulationControl('RESET')}
            className="px-2.5 py-1.5 text-xs font-medium bg-white hover:bg-[#FFDAD6]/50 text-[#0B1C30] border border-[#C4C5D7] rounded-lg flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#BF0715]" />
            Reset
          </button>

          <select
            aria-label="Simulation speed interval"
            value={simState.config.tickIntervalMs}
            onChange={(e) =>
              handleSimulationControl(
                isRunning ? 'RESUME' : 'PAUSE',
                Number(e.target.value)
              )
            }
            className="bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-2 py-1.5 text-xs font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
          >
            <option value={2000}>0.5x (2.0s)</option>
            <option value={1200}>1.0x (1.2s)</option>
            <option value={600}>2.0x (0.6s)</option>
            <option value={300}>4.0x (0.3s)</option>
          </select>

          <button
            onClick={() => setIsDarkMode((prev) => !prev)}
            aria-label={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="px-2.5 py-1.5 text-xs font-medium bg-[#EFF4FF] hover:bg-[#DCE9FF] text-[#0B1C30] border border-[#C4C5D7] rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            {isDarkMode ? (
              <>
                <Sun className="w-3.5 h-3.5 text-[#92400E]" />
                <span className="hidden sm:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-[#0037B0]" />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>

          <button
            onClick={() => setShowProfileModal((v) => !v)}
            aria-label="Researcher Profile"
            className="px-2.5 py-1.5 text-xs font-medium bg-white hover:bg-[#EFF4FF] text-[#0B1C30] border border-[#C4C5D7] rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <UserCheck className="w-3.5 h-3.5 text-[#0037B0]" />
            <span className="hidden sm:inline">Dr. A. Thorne</span>
          </button>
        </div>
      </header>

      {/* Optional Researcher Profile Drawer */}
      {showProfileModal && (
        <div className="bg-[#EFF4FF] border-b border-[#C4C5D7] px-6 py-3 flex flex-wrap items-center justify-between gap-4 text-xs shrink-0">
          <div className="space-y-0.5">
            <div className="font-semibold text-[#0B1C30]">
              Researcher Account: Dr. Aris Thorne (Lead Quantitative AI Architect) · B.Tech AI Research Lab
            </div>
            <div className="text-[#434655] font-mono">
              Virtual Currency Environment Only ($100,000 Virtual USD / Agent) · Persistent SQLite WAL Database · Python PyTorch DQN Contract Active
            </div>
          </div>
          <button
            onClick={() => setShowProfileModal(false)}
            className="px-3 py-1 bg-white hover:bg-[#DCE9FF] text-[#0B1C30] border border-[#C4C5D7] rounded-lg font-medium transition-colors"
          >
            Close Profile
          </button>
        </div>
      )}

      {/* Main Workspace Container: Persistent Porcelain Left Sidebar + Viewport */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        <aside className="w-full md:w-64 bg-[#EFF4FF] border-b md:border-b-0 md:border-r border-[#C4C5D7] flex flex-col justify-between shrink-0 md:overflow-y-auto">
          <nav
            aria-label="Main Terminal Navigation"
            className="p-2 md:p-3 flex md:flex-col gap-1 overflow-x-auto md:overflow-x-visible"
          >
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-auto md:w-full flex items-center gap-2.5 px-3 py-2 md:py-2.5 text-xs font-medium rounded-lg transition-colors text-left whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#DCE1FF] text-[#001551] font-semibold border border-[#0037B0]/30'
                      : 'text-[#434655] hover:text-[#0B1C30] hover:bg-[#E5EEFF] border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#0037B0]' : 'text-[#5B5E6D]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Compact Agent Equity Summary in Sidebar Footer */}
          <div className="hidden md:block p-3.5 border-t border-[#C4C5D7] bg-[#E5EEFF]/60 space-y-2 text-xs">
            <div className="text-[11px] font-semibold text-[#434655]">
              Live Agent Standings
            </div>
            <div className="space-y-1.5 font-mono tabular-nums text-[11px]">
              {[...simState.agents]
                .sort((a, b) => b.totalReturnPct - a.totalReturnPct)
                .map((a) => (
                  <div key={a.id} className="flex items-center justify-between">
                    <span className="font-sans font-medium text-[#0B1C30] truncate max-w-[125px]">
                      {a.name.split(' (')[0]}
                    </span>
                    <span
                      className={`font-semibold ${
                        a.totalReturnPct >= 0 ? 'text-[#006C4A]' : 'text-[#BF0715]'
                      }`}
                    >
                      {a.totalReturnPct >= 0 ? '+' : ''}
                      {a.totalReturnPct.toFixed(2)}%
                    </span>
                  </div>
                ))}
            </div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-5 bg-[#F8F9FF]">
          {activeTab === 'overview' && (
            <MarketViews
              mode="OVERVIEW"
              config={simState.config}
              status={simState.status}
              currentTick={simState.currentTick}
              marketIndex={simState.marketIndex}
              marketIndexHistory={simState.marketIndexHistory}
              marketSentiment={simState.marketSentiment}
              advancingCount={simState.advancingCount}
              decliningCount={simState.decliningCount}
              totalVolume={simState.totalVolume}
              totalTradesCount={simState.totalTradesCount}
              bestPerformingStock={simState.bestPerformingStock}
              worstPerformingStock={simState.worstPerformingStock}
              companies={simState.companies}
              agents={simState.agents}
              newsFeed={simState.newsFeed}
              activityFeed={simState.activityFeed}
              onSelectSymbolForOrder={(sym) => {
                setOrderTargetSymbol(sym);
                setActiveTab('exchange');
              }}
              onNavigateTab={(tab) => setActiveTab(tab as NavTabId)}
            />
          )}

          {activeTab === 'market' && (
            <MarketViews
              mode="LIVE_MARKET"
              config={simState.config}
              status={simState.status}
              currentTick={simState.currentTick}
              marketIndex={simState.marketIndex}
              marketIndexHistory={simState.marketIndexHistory}
              marketSentiment={simState.marketSentiment}
              advancingCount={simState.advancingCount}
              decliningCount={simState.decliningCount}
              totalVolume={simState.totalVolume}
              totalTradesCount={simState.totalTradesCount}
              bestPerformingStock={simState.bestPerformingStock}
              worstPerformingStock={simState.worstPerformingStock}
              companies={simState.companies}
              agents={simState.agents}
              newsFeed={simState.newsFeed}
              activityFeed={simState.activityFeed}
              onSelectSymbolForOrder={(sym) => {
                setOrderTargetSymbol(sym);
                setActiveTab('exchange');
              }}
            />
          )}

          {activeTab === 'arena' && (
            <AgentAndPortfolioViews
              mode="ARENA"
              agents={simState.agents}
              companies={simState.companies}
              onToggleAgent={handleToggleAgent}
              onUpdateAgentConfig={handleUpdateAgentConfig}
            />
          )}

          {activeTab === 'exchange' && (
            <VirtualExchangeView
              companies={simState.companies}
              agents={simState.agents}
              openOrders={simState.openOrders}
              recentOrders={simState.recentOrders}
              executedTrades={simState.executedTrades}
              config={simState.config}
              initialSymbol={orderTargetSymbol}
              onSubmitOrder={handleSubmitOrder}
              onCancelOrder={handleCancelOrder}
            />
          )}

          {activeTab === 'portfolio' && (
            <AgentAndPortfolioViews
              mode="PORTFOLIO"
              agents={simState.agents}
              companies={simState.companies}
              onToggleAgent={handleToggleAgent}
              onUpdateAgentConfig={handleUpdateAgentConfig}
            />
          )}

          {activeTab === 'rl' && (
            <ReinforcementLearningLabView
              companies={simState.companies}
              trainingHistory={rlTrainingHistory}
              qTableTopStates={simState.qTableTopStates}
              dqnReplayBufferSize={simState.dqnReplayBufferSize}
              onTrainRL={handleTrainRL}
            />
          )}

          {activeTab === 'genetic' && (
            <GeneticStrategyLabView
              companies={simState.companies}
              geneticHistory={geneticHistory}
              onEvolveGenetic={handleEvolveGenetic}
            />
          )}

          {activeTab === 'leaderboard' && (
            <AgentAndPortfolioViews
              mode="LEADERBOARD"
              agents={simState.agents}
              companies={simState.companies}
              onToggleAgent={handleToggleAgent}
              onUpdateAgentConfig={handleUpdateAgentConfig}
            />
          )}

          {activeTab === 'backtest' && (
            <BacktestView
              companies={simState.companies}
              onRunBacktest={handleRunBacktest}
            />
          )}

          {activeTab === 'settings' && (
            <SimulationSettingsView
              config={simState.config}
              agents={simState.agents}
              dbStats={dbStats}
              onUpdateConfig={handleUpdateSimConfig}
              onToggleAgent={handleToggleAgent}
            />
          )}
        </main>
      </div>
    </div>
  );
}
