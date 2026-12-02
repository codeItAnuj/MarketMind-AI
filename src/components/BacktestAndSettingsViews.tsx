import { Database } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  analyzeLocalGameTheoryMatrix,
  getLocalGameTheoryPresets,
} from '../engine/localClientEngine';
import {
  AgentState,
  BacktestComparisonResponse,
  BacktestRequest,
  Company,
  GameTheoryAnalysis,
  MarketScenario,
  SimulationConfig,
} from '../types/market';
import { MultiLineChart } from './Charts';

// ============================================================================
// 9. HISTORICAL BACKTESTING & GAME THEORY RESEARCH VIEW
// ============================================================================
export const BacktestView: React.FC<{
  companies: Company[];
  onRunBacktest: (req: BacktestRequest) => Promise<BacktestComparisonResponse>;
}> = ({ companies, onRunBacktest }) => {
  const [symbol, setSymbol] = useState<string>(companies[0]?.symbol || 'NVTX');
  const [startDate, setStartDate] = useState<string>('2025-01-02');
  const [endDate, setEndDate] = useState<string>('2025-09-08');
  const [agentType, setAgentType] = useState<BacktestRequest['agentType']>('Q_LEARNING');
  const [startingCapital, setStartingCapital] = useState<number>(100000);
  const [transactionFeePct, setTransactionFeePct] = useState<number>(0.1);
  const [trainSplitPct, setTrainSplitPct] = useState<number>(60);
  const [valSplitPct] = useState<number>(20);
  const [result, setResult] = useState<BacktestComparisonResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const [gamePresets, setGamePresets] = useState<{ id: string; analysis: GameTheoryAnalysis }[]>([]);
  const [selectedGameIdx, setSelectedGameIdx] = useState<number>(0);
  const [customPayoffs, setCustomPayoffs] = useState<
    { row: number; col: number }[][]
  >([
    [
      { row: 6, col: 6 },
      { row: 1, col: 9 },
    ],
    [
      { row: 9, col: 1 },
      { row: 3, col: 3 },
    ],
  ]);
  const [customAnalysis, setCustomAnalysis] = useState<GameTheoryAnalysis | null>(null);

  useEffect(() => {
    onRunBacktest({
      symbol: 'NVTX',
      startDate: '2025-01-02',
      endDate: '2025-09-08',
      agentType: 'Q_LEARNING',
      startingCapital: 100000,
      transactionFeePct: 0.1,
      trainSplitPct: 60,
      valSplitPct: 20,
    }).then(setResult);

    fetch('/api/game-theory/presets')
      .then((r) => {
        const ct = r.headers.get('content-type') || '';
        if (!r.ok || !ct.includes('application/json')) {
          throw new Error('Static host');
        }
        return r.json();
      })
      .then((data) => {
        if (data.presets) {
          setGamePresets(data.presets);
          setCustomAnalysis(data.presets[0]?.analysis || null);
        }
      })
      .catch(() => {
        const localPresets = getLocalGameTheoryPresets();
        setGamePresets(localPresets);
        setCustomAnalysis(localPresets[0]?.analysis || null);
      });
  }, []);

  const handleBacktestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const res = await onRunBacktest({
        symbol,
        startDate,
        endDate,
        agentType,
        startingCapital,
        transactionFeePct,
        trainSplitPct,
        valSplitPct,
      });
      setResult(res);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAnalyzeCustomMatrix = async () => {
    const activePreset = gamePresets[selectedGameIdx]?.analysis;
    const payload = {
      gameName: activePreset?.gameName || 'Custom Multi-Agent Strategic Interaction',
      rowPlayerName: activePreset?.rowPlayerName || 'Agent Alpha',
      colPlayerName: activePreset?.colPlayerName || 'Agent Beta',
      rowActions: activePreset?.rowActions || ['Cooperate', 'Defect'],
      colActions: activePreset?.colActions || ['Cooperate', 'Defect'],
      payoffs: customPayoffs,
    };
    try {
      const res = await fetch('/api/game-theory/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        throw new Error('Static host');
      }
      const data = await res.json();
      setCustomAnalysis(data);
    } catch {
      setCustomAnalysis(analyzeLocalGameTheoryMatrix(payload));
    }
  };

  const allStrategies = result
    ? [result.primaryStrategy, ...result.benchmarks]
    : [];

  const COLORS = ['#0037B0', '#006C4A', '#D97706', '#5700C0', '#DC2626', '#5B5E6D'];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Chronological Backtest Configuration Form */}
        <div className="lg:col-span-4 p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)] space-y-4">
          <div>
            <h2 className="font-headline text-xl font-bold text-[#0B1C30] tracking-tight">
              Chronological Historical Backtesting Engine
            </h2>
            <p className="text-xs text-[#434655]">
              Strict Train / Validation / Out-of-Sample Test split preventing look-ahead bias and data leakage
            </p>
          </div>

          <form onSubmit={handleBacktestSubmit} className="space-y-3 text-xs">
            <div>
              <label htmlFor="bt-symbol" className="block text-[#434655] font-semibold mb-1">
                Historical Company Dataset
              </label>
              <select
                id="bt-symbol"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
              >
                {companies.map((c) => (
                  <option key={c.symbol} value={c.symbol}>
                    {c.symbol} — {c.name} ({c.sector})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="bt-agent" className="block text-[#434655] font-semibold mb-1">
                Primary AI Strategy to Evaluate
              </label>
              <select
                id="bt-agent"
                value={agentType}
                onChange={(e) => setAgentType(e.target.value as BacktestRequest['agentType'])}
                className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
              >
                <option value="Q_LEARNING">Tabular Q-Learning MDP Agent</option>
                <option value="DQN">Deep Q-Network (DQN) Neural Agent</option>
                <option value="GENETIC_BEST">Genetic Algorithm Evolved Strategy</option>
                <option value="TREND_FOLLOWING">Trend-Following Agent (SMA/RSI)</option>
                <option value="CONSERVATIVE">Conservative Capital-Preservation Agent</option>
                <option value="AGGRESSIVE">Aggressive Momentum Agent</option>
                <option value="RISK_MINIMIZING">Risk-Minimizing Parity Agent</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="bt-start" className="block text-[#434655] font-semibold mb-1">
                  Start Date
                </label>
                <input
                  id="bt-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-2.5 py-1.5 font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
                />
              </div>
              <div>
                <label htmlFor="bt-end" className="block text-[#434655] font-semibold mb-1">
                  End Date
                </label>
                <input
                  id="bt-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-2.5 py-1.5 font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="bt-cap" className="block text-[#434655] font-semibold mb-1">
                  Starting Capital ($)
                </label>
                <input
                  id="bt-cap"
                  type="number"
                  min={10000}
                  step={10000}
                  value={startingCapital}
                  onChange={(e) => setStartingCapital(Number(e.target.value))}
                  className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-2.5 py-1.5 font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
                />
              </div>
              <div>
                <label htmlFor="bt-fee" className="block text-[#434655] font-semibold mb-1">
                  Transaction Cost (%)
                </label>
                <input
                  id="bt-fee"
                  type="number"
                  min={0}
                  max={2}
                  step={0.05}
                  value={transactionFeePct}
                  onChange={(e) => setTransactionFeePct(Number(e.target.value))}
                  className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-2.5 py-1.5 font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
                />
              </div>
            </div>

            <div className="p-3 bg-[#F8F9FF] border border-[#C4C5D7] rounded-lg space-y-2">
              <div className="font-semibold text-[#0B1C30]">
                Chronological Split Allocation (Zero Data Leakage)
              </div>
              <div className="flex justify-between text-[11px] font-mono font-semibold">
                <span className="text-[#0037B0]">Train: {trainSplitPct}%</span>
                <span className="text-[#92400E]">Validation: {valSplitPct}%</span>
                <span className="text-[#006C4A]">
                  Test (OOS): {100 - trainSplitPct - valSplitPct}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full overflow-hidden flex bg-[#E5EEFF]">
                <div className="bg-[#0037B0]" style={{ width: `${trainSplitPct}%` }} />
                <div className="bg-[#D97706]" style={{ width: `${valSplitPct}%` }} />
                <div
                  className="bg-[#006C4A]"
                  style={{ width: `${100 - trainSplitPct - valSplitPct}%` }}
                />
              </div>
              <input
                type="range"
                min={40}
                max={75}
                value={trainSplitPct}
                onChange={(e) => setTrainSplitPct(Number(e.target.value))}
                className="w-full accent-[#0037B0]"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-2.5 px-4 bg-[#0037B0] hover:bg-[#002987] text-white font-semibold rounded-lg transition-colors shadow-xs"
            >
              {isLoading ? 'Running Historical Backtest...' : 'Run Historical Backtest & Benchmark'}
            </button>
          </form>
        </div>

        {/* Backtest Equity Curves & Benchmark Matrix */}
        <div className="lg:col-span-8 space-y-5">
          {result && (
            <>
              <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#0B1C30]">
                      Historical Backtest Equity Curves — {result.symbol} ({result.companyName})
                    </h3>
                    <p className="text-xs text-[#434655]">
                      Vertical dashed markers separate In-Sample Training (Bars 1–{result.trainEndIndex}), Validation (Bars {result.trainEndIndex + 1}–{result.valEndIndex}), and Out-of-Sample Test (Bars {result.valEndIndex + 1}–{result.totalBars})
                    </p>
                  </div>
                </div>

                <MultiLineChart
                  height={250}
                  yPrefix="$"
                  splitIndices={[
                    {
                      index: result.trainEndIndex,
                      label: 'VALIDATION SPLIT',
                      color: '#92400E',
                    },
                    {
                      index: result.valEndIndex,
                      label: 'OUT-OF-SAMPLE TEST',
                      color: '#006C4A',
                    },
                  ]}
                  series={allStrategies.map((st, idx) => ({
                    key: st.strategyName,
                    label: st.strategyName.split(' (')[0],
                    color: COLORS[idx % COLORS.length],
                    values: st.equityCurve.map((pt) => pt.portfolioValue),
                  }))}
                  labels={result.primaryStrategy.equityCurve.map((pt) => pt.date)}
                />
              </div>

              <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
                <h3 className="text-sm font-semibold text-[#0B1C30] mb-3">
                  In-Sample vs. Out-of-Sample Strategy Benchmark Matrix
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#C4C5D7] bg-[#E5EEFF]/70 text-[#434655]">
                        <th className="py-2.5 px-2 font-semibold">Strategy / Benchmark</th>
                        <th className="py-2.5 px-2 text-right font-semibold">Final Value</th>
                        <th className="py-2.5 px-2 text-right font-semibold">Total Return</th>
                        <th className="py-2.5 px-2 text-right font-semibold">In-Sample (Train)</th>
                        <th className="py-2.5 px-2 text-right font-semibold">Out-of-Sample (OOS)</th>
                        <th className="py-2.5 px-2 text-right font-semibold">OOS Sharpe</th>
                        <th className="py-2.5 px-2 text-right font-semibold">Max DD</th>
                        <th className="py-2.5 px-2 text-right font-semibold">Win Rate</th>
                        <th className="py-2.5 px-2 text-right font-semibold">Trades</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5EEFF] font-mono tabular-nums">
                      {allStrategies.map((st, idx) => (
                        <tr
                          key={st.strategyName}
                          className={idx === 0 ? 'bg-[#DCE1FF]/55' : 'hover:bg-[#EFF4FF]'}
                        >
                          <td className="py-2.5 px-2 font-sans font-semibold text-[#0B1C30]">
                            {st.strategyName} {idx === 0 ? '(Primary)' : ''}
                          </td>
                          <td className="py-2.5 px-2 text-right font-semibold text-[#0B1C30]">
                            ${st.finalValue.toLocaleString()}
                          </td>
                          <td
                            className={`py-2.5 px-2 text-right font-semibold ${
                              st.totalReturnPct >= 0 ? 'text-[#006C4A]' : 'text-[#BF0715]'
                            }`}
                          >
                            {st.totalReturnPct >= 0 ? '+' : ''}
                            {st.totalReturnPct.toFixed(2)}%
                          </td>
                          <td
                            className={`py-2.5 px-2 text-right ${
                              st.inSampleReturnPct >= 0 ? 'text-[#006C4A]' : 'text-[#BF0715]'
                            }`}
                          >
                            {st.inSampleReturnPct >= 0 ? '+' : ''}
                            {st.inSampleReturnPct.toFixed(2)}%
                          </td>
                          <td
                            className={`py-2.5 px-2 text-right font-bold ${
                              st.outOfSampleReturnPct >= 0 ? 'text-[#006C4A]' : 'text-[#BF0715]'
                            }`}
                          >
                            {st.outOfSampleReturnPct >= 0 ? '+' : ''}
                            {st.outOfSampleReturnPct.toFixed(2)}%
                          </td>
                          <td className="py-2.5 px-2 text-right font-semibold text-[#0037B0]">
                            {st.outOfSampleSharpe.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-medium text-[#92400E]">
                            -{st.maxDrawdownPct.toFixed(2)}%
                          </td>
                          <td className="py-2.5 px-2 text-right text-[#434655]">
                            {st.winRate.toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-2 text-right text-[#434655]">
                            {st.totalTrades}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Multi-Agent Game Theory & Nash Equilibrium Research Section */}
      <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-headline text-xl font-bold text-[#0B1C30] tracking-tight">
              Multi-Agent Game Theory & Strategic Payoff Matrix Analyzer
            </h2>
            <p className="text-xs text-[#434655]">
              Mathematically verifies Pure-Strategy Nash Equilibria, Interior Mixed-Strategy Equilibria, Dominant Strategies, and Pareto Optimality
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {gamePresets.map((g, idx) => (
              <button
                key={g.id}
                onClick={() => {
                  setSelectedGameIdx(idx);
                  setCustomAnalysis(g.analysis);
                  setCustomPayoffs(
                    g.analysis.matrix.map((row) =>
                      row.map((cell) => ({ row: cell.rowPayoff, col: cell.colPayoff }))
                    )
                  );
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  selectedGameIdx === idx
                    ? 'bg-[#DCE1FF] text-[#001551] border-[#0037B0]/50'
                    : 'bg-[#F8F9FF] text-[#434655] border-[#C4C5D7] hover:bg-[#EFF4FF]'
                }`}
              >
                {g.analysis.gameName.split(' (')[0]}
              </button>
            ))}
          </div>
        </div>

        {customAnalysis && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Interactive 2x2 Payoff Matrix Editor */}
            <div className="lg:col-span-6 p-4 bg-[#F8F9FF] border border-[#C4C5D7] rounded-lg space-y-3">
              <div className="text-xs font-semibold text-[#0B1C30]">
                Payoff Matrix: {customAnalysis.rowPlayerName} (Row) vs.{' '}
                {customAnalysis.colPlayerName} (Column)
              </div>
              <table className="w-full border-collapse text-xs bg-white">
                <thead>
                  <tr>
                    <th className="p-2 border border-[#C4C5D7] bg-[#E5EEFF] text-[#434655] font-semibold">
                      Row \ Col
                    </th>
                    {customAnalysis.colActions.map((ca, cIdx) => (
                      <th
                        key={cIdx}
                        className="p-2 border border-[#C4C5D7] bg-[#E5EEFF] text-[#0037B0] font-semibold"
                      >
                        {ca}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {customAnalysis.rowActions.map((ra, rIdx) => (
                    <tr key={rIdx}>
                      <td className="p-2 border border-[#C4C5D7] bg-[#EFF4FF] font-semibold text-[#006C4A]">
                        {ra}
                      </td>
                      {customAnalysis.colActions.map((_, cIdx) => {
                        const cell = customAnalysis.matrix[rIdx]?.[cIdx];
                        const editable = customPayoffs[rIdx]?.[cIdx] || { row: 0, col: 0 };
                        return (
                          <td
                            key={cIdx}
                            className={`p-3 border border-[#C4C5D7] ${
                              cell?.isPureNash ? 'bg-[#E6F7F0] border-[#006C4A]/60' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 font-mono">
                              <label className="text-[11px] text-[#5B5E6D]">
                                R:
                                <input
                                  type="number"
                                  aria-label={`Row ${rIdx} Col ${cIdx} Row Payoff`}
                                  value={editable.row}
                                  onChange={(e) => {
                                    const next = customPayoffs.map((r) => r.map((c) => ({ ...c })));
                                    next[rIdx][cIdx].row = Number(e.target.value);
                                    setCustomPayoffs(next);
                                  }}
                                  className="ml-1 w-14 bg-white border border-[#C4C5D7] rounded px-1.5 py-0.5 font-semibold text-[#006C4A]"
                                />
                              </label>
                              <label className="text-[11px] text-[#5B5E6D]">
                                C:
                                <input
                                  type="number"
                                  aria-label={`Row ${rIdx} Col ${cIdx} Col Payoff`}
                                  value={editable.col}
                                  onChange={(e) => {
                                    const next = customPayoffs.map((r) => r.map((c) => ({ ...c })));
                                    next[rIdx][cIdx].col = Number(e.target.value);
                                    setCustomPayoffs(next);
                                  }}
                                  className="ml-1 w-14 bg-white border border-[#C4C5D7] rounded px-1.5 py-0.5 font-semibold text-[#0037B0]"
                                />
                              </label>
                            </div>
                            {cell?.isPureNash && (
                              <div className="mt-1.5 text-[10px] font-mono font-bold text-[#006C4A]">
                                ★ Verified Pure Nash Equilibrium
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>

              <button
                type="button"
                onClick={handleAnalyzeCustomMatrix}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0037B0] hover:bg-[#002987] text-white rounded-lg transition-colors"
              >
                Re-Verify Mathematical Equilibria
              </button>
            </div>

            {/* Mathematical Verification Output */}
            <div className="lg:col-span-6 p-4 bg-[#F8F9FF] border border-[#C4C5D7] rounded-lg space-y-3 text-xs">
              <div className="font-semibold text-[#0B1C30]">
                Formal Game-Theoretic Verification Report
              </div>

              <div className="p-2.5 bg-white border border-[#C4C5D7] rounded-lg">
                <div className="text-[#5B5E6D] font-medium mb-1">
                  Pure-Strategy Nash Equilibria ({customAnalysis.pureNashEquilibria.length} Verified):
                </div>
                {customAnalysis.pureNashEquilibria.length === 0 ? (
                  <div className="font-mono text-[#92400E] font-medium">
                    No Pure-Strategy Nash Equilibrium exists in this game (verified by best-response intersection).
                  </div>
                ) : (
                  <div className="space-y-1 font-mono font-semibold text-[#006C4A]">
                    {customAnalysis.pureNashEquilibria.map((ne, i) => (
                      <div key={i}>
                        ({ne.rowAction}, {ne.colAction}) → Payoffs: ({ne.rowPayoff}, {ne.colPayoff})
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {customAnalysis.mixedNashEquilibrium && (
                <div className="p-2.5 bg-white border border-[#C4C5D7] rounded-lg">
                  <div className="text-[#5B5E6D] font-medium mb-1">
                    Interior Mixed-Strategy Nash Equilibrium Check:
                  </div>
                  <div className="font-mono font-medium text-[#5700C0]">
                    {customAnalysis.mixedNashEquilibrium.verificationNote}
                  </div>
                  {customAnalysis.mixedNashEquilibrium.exists && (
                    <div className="mt-1 font-mono text-[#434655]">
                      Expected Payoffs: Row = {customAnalysis.mixedNashEquilibrium.expectedRowPayoff}
                      , Col = {customAnalysis.mixedNashEquilibrium.expectedColPayoff}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="p-2.5 bg-white border border-[#C4C5D7] rounded-lg">
                  <div className="text-[#5B5E6D] font-medium">Strictly Dominant Strategies:</div>
                  <div className="mt-1 font-mono text-[#0B1C30] font-medium">
                    Row: {customAnalysis.dominantStrategies.rowDominant || 'None'}
                  </div>
                  <div className="font-mono text-[#0B1C30] font-medium">
                    Col: {customAnalysis.dominantStrategies.colDominant || 'None'}
                  </div>
                </div>
                <div className="p-2.5 bg-white border border-[#C4C5D7] rounded-lg">
                  <div className="text-[#5B5E6D] font-medium">Pareto Optimal Profiles:</div>
                  <div className="mt-1 font-mono text-[#0B1C30] font-medium space-y-0.5">
                    {customAnalysis.paretoOptimalCells.map((p, i) => (
                      <div key={i} className="truncate">
                        • ({p.rowAction.split(' ')[0]}, {p.colAction.split(' ')[0]})
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 10. SIMULATION SETTINGS & RELATIONAL DATABASE TELEMETRY VIEW
// ============================================================================
export const SimulationSettingsView: React.FC<{
  config: SimulationConfig;
  agents: AgentState[];
  dbStats: {
    tableCounts: Record<string, number>;
    recentRuns: Record<string, unknown>[];
  } | null;
  onUpdateConfig: (
    updates: Partial<SimulationConfig> & { resetNow?: boolean }
  ) => Promise<void>;
  onToggleAgent: (agentId: string, enabled: boolean) => Promise<void>;
}> = ({ config, agents, dbStats, onUpdateConfig, onToggleAgent }) => {
  const [name, setName] = useState<string>(config.name);
  const [scenario, setScenario] = useState<MarketScenario>(config.scenario);
  const [seed, setSeed] = useState<number>(config.seed);
  const [startingCapital, setStartingCapital] = useState<number>(config.startingCapital);
  const [transactionFeePct, setTransactionFeePct] = useState<number>(config.transactionFeePct);
  const [circuitBreakerPct, setCircuitBreakerPct] = useState<number>(config.circuitBreakerPct);
  const [tickIntervalMs, setTickIntervalMs] = useState<number>(config.tickIntervalMs);
  const [maxDurationTicks] = useState<number>(config.maxDurationTicks);
  const [interactionMode, setInteractionMode] = useState<SimulationConfig['interactionMode']>(
    config.interactionMode
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleApplySettings = async (resetNow: boolean) => {
    await onUpdateConfig({
      name,
      scenario,
      seed,
      startingCapital,
      transactionFeePct,
      circuitBreakerPct,
      tickIntervalMs,
      maxDurationTicks,
      interactionMode,
      resetNow,
    });
    setSavedNotice(
      resetNow
        ? `Started new reproducible simulation run (Seed: ${seed}, Scenario: ${scenario})`
        : 'Updated active simulation runtime parameters'
    );
    setTimeout(() => setSavedNotice(null), 4000);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Simulation Engine Configuration */}
        <div className="lg:col-span-7 p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)] space-y-4">
          <div>
            <h2 className="font-headline text-xl font-bold text-[#0B1C30] tracking-tight">
              Market Simulation Environment & Multi-Agent Controls
            </h2>
            <p className="text-xs text-[#434655]">
              Configure reproducible PRNG seed, macroeconomic scenario drift, transaction fees, circuit breakers, and multi-agent interaction mode
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label htmlFor="sim-name" className="block text-[#434655] font-semibold mb-1">
                Simulation Run Label
              </label>
              <input
                id="sim-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
              />
            </div>

            <div>
              <label htmlFor="sim-scenario" className="block text-[#434655] font-semibold mb-1">
                Market Regime Scenario
              </label>
              <select
                id="sim-scenario"
                value={scenario}
                onChange={(e) => setScenario(e.target.value as MarketScenario)}
                className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
              >
                <option value="BULL">BULL MARKET (Positive Drift, Expansion)</option>
                <option value="BEAR">BEAR MARKET (Negative Drift, Contraction)</option>
                <option value="SIDEWAYS">SIDEWAYS RANGE (Mean-Reverting)</option>
                <option value="VOLATILE">HIGH VOLATILITY REGIME (Fat-Tail Shocks)</option>
              </select>
            </div>

            <div>
              <label htmlFor="sim-seed" className="block text-[#434655] font-semibold mb-1">
                Reproducible PRNG Seed (Mulberry32)
              </label>
              <input
                id="sim-seed"
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value))}
                className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
              />
            </div>

            <div>
              <label htmlFor="sim-capital" className="block text-[#434655] font-semibold mb-1">
                Default Starting Capital per Agent ($)
              </label>
              <input
                id="sim-capital"
                type="number"
                min={10000}
                step={10000}
                value={startingCapital}
                onChange={(e) => setStartingCapital(Number(e.target.value))}
                className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
              />
            </div>

            <div>
              <label htmlFor="sim-fee" className="block text-[#434655] font-semibold mb-1">
                Exchange Transaction Fee (%)
              </label>
              <input
                id="sim-fee"
                type="number"
                min={0}
                max={2}
                step={0.05}
                value={transactionFeePct}
                onChange={(e) => setTransactionFeePct(Number(e.target.value))}
                className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
              />
            </div>

            <div>
              <label htmlFor="sim-cb" className="block text-[#434655] font-semibold mb-1">
                Exchange Circuit Breaker Limit (±%)
              </label>
              <input
                id="sim-cb"
                type="number"
                min={2}
                max={30}
                step={1}
                value={circuitBreakerPct}
                onChange={(e) => setCircuitBreakerPct(Number(e.target.value))}
                className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
              />
            </div>

            <div>
              <label htmlFor="sim-speed" className="block text-[#434655] font-semibold mb-1">
                Simulation Tick Interval (ms): {tickIntervalMs}ms
              </label>
              <input
                id="sim-speed"
                type="range"
                min={300}
                max={3000}
                step={100}
                value={tickIntervalMs}
                onChange={(e) => setTickIntervalMs(Number(e.target.value))}
                className="w-full accent-[#0037B0]"
              />
            </div>

            <div>
              <label htmlFor="sim-mode" className="block text-[#434655] font-semibold mb-1">
                Multi-Agent Strategic Interaction Mode
              </label>
              <select
                id="sim-mode"
                value={interactionMode}
                onChange={(e) =>
                  setInteractionMode(e.target.value as SimulationConfig['interactionMode'])
                }
                className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
              >
                <option value="INDEPENDENT">INDEPENDENT (Autonomous Isolated Policies)</option>
                <option value="COORDINATED">COORDINATED (Shared Consensus Filtering)</option>
                <option value="COMPETITIVE">COMPETITIVE (Aggressive Order Flow Predation)</option>
              </select>
            </div>
          </div>

          {savedNotice && (
            <div className="p-3 bg-[#E6F7F0] border border-[#006C4A]/40 rounded-lg text-xs font-medium text-[#002114]">
              {savedNotice}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => handleApplySettings(false)}
              className="px-4 py-2 text-xs font-semibold bg-[#0037B0] hover:bg-[#002987] text-white rounded-lg transition-colors shadow-xs"
            >
              Apply Live Parameters
            </button>
            <button
              type="button"
              onClick={() => handleApplySettings(true)}
              className="px-4 py-2 text-xs font-semibold bg-[#EFF4FF] hover:bg-[#DCE9FF] text-[#0B1C30] border border-[#C4C5D7] rounded-lg transition-colors"
            >
              Reset & Launch New Simulation Run
            </button>
          </div>
        </div>

        {/* Enable/Disable Agents & Relational SQLite Database Schema Inspector */}
        <div className="lg:col-span-5 space-y-5">
          <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
            <h3 className="text-sm font-semibold text-[#0B1C30] mb-3">
              Active Autonomous Agent Roster ({agents.filter((a) => a.enabled).length} /{' '}
              {agents.length})
            </h3>
            <div className="space-y-2">
              {agents.map((a) => (
                <div
                  key={a.id}
                  className="p-2.5 bg-[#F8F9FF] border border-[#C4C5D7]/80 rounded-lg flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#0B1C30]">{a.name}</div>
                    <div className="text-[11px] font-mono text-[#5B5E6D]">
                      {a.archetype} · Equity: ${a.totalValue.toLocaleString()}
                    </div>
                  </div>
                  <button
                    onClick={() => onToggleAgent(a.id, !a.enabled)}
                    className={`px-3 py-1 rounded-md font-semibold border transition-colors ${
                      a.enabled
                        ? 'bg-[#E6F7F0] text-[#002114] border-[#006C4A]/35'
                        : 'bg-[#EFF4FF] text-[#5B5E6D] border-[#C4C5D7]'
                    }`}
                  >
                    {a.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
            <h3 className="text-sm font-semibold text-[#0B1C30] mb-1 flex items-center gap-2">
              <Database className="w-4 h-4 text-[#0037B0]" />
              Persistent Relational Database Schema (14 Tables)
            </h3>
            <p className="text-xs text-[#434655] mb-3">
              Live row counts persisted in SQLite (`marketmind.db`) with foreign-key integrity
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
              {Object.entries(dbStats?.tableCounts || {}).map(([table, count]) => (
                <div
                  key={table}
                  className="p-2 bg-[#F8F9FF] border border-[#C4C5D7]/80 rounded-lg flex items-center justify-between"
                >
                  <span className="text-[#434655] truncate">{table}</span>
                  <span className="text-[#0037B0] font-bold">{count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
