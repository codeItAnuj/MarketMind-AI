import { Sliders } from 'lucide-react';
import React, { useState } from 'react';
import { AgentState, Company } from '../types/market';
import { MultiLineChart } from './Charts';

interface AgentAndPortfolioViewsProps {
  mode: 'ARENA' | 'PORTFOLIO' | 'LEADERBOARD';
  agents: AgentState[];
  companies: Company[];
  onToggleAgent: (agentId: string, enabled: boolean) => Promise<void>;
  onUpdateAgentConfig: (agentId: string, configUpdates: Partial<AgentState['config']>) => Promise<void>;
}

const AGENT_PALETTE = ['#0284C7', '#DC2626', '#059669', '#7C3AED', '#D97706', '#1D4ED8'];

export const AgentAndPortfolioViews: React.FC<AgentAndPortfolioViewsProps> = ({
  mode,
  agents,
  onToggleAgent,
  onUpdateAgentConfig,
}) => {
  const [selectedAgentId, setSelectedAgentId] = useState<string>(agents[0]?.id || 'agent-conservative');
  const [comparedAgentIds, setComparedAgentIds] = useState<string[]>(
    agents.slice(0, 3).map((a) => a.id)
  );
  const [rankingMode, setRankingMode] = useState<
    'TOTAL_RETURN' | 'SHARPE' | 'LOWEST_DRAWDOWN' | 'RISK_ADJUSTED' | 'CONSISTENCY'
  >('TOTAL_RETURN');

  const selectedAgent = agents.find((a) => a.id === selectedAgentId) || agents[0];

  const toggleComparedAgent = (id: string) => {
    setComparedAgentIds((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id]
    );
  };

  const rankedAgents = [...agents].sort((a, b) => {
    switch (rankingMode) {
      case 'TOTAL_RETURN':
        return b.totalReturnPct - a.totalReturnPct;
      case 'SHARPE':
        return b.sharpeRatio - a.sharpeRatio;
      case 'LOWEST_DRAWDOWN':
        return a.maxDrawdownPct - b.maxDrawdownPct;
      case 'RISK_ADJUSTED': {
        const scoreA = a.totalReturnPct / Math.max(0.5, a.maxDrawdownPct + 1) + a.sharpeRatio;
        const scoreB = b.totalReturnPct / Math.max(0.5, b.maxDrawdownPct + 1) + b.sharpeRatio;
        return scoreB - scoreA;
      }
      case 'CONSISTENCY': {
        const scoreA = a.winRate * 0.6 - a.volatility * 0.4;
        const scoreB = b.winRate * 0.6 - b.volatility * 0.4;
        return scoreB - scoreA;
      }
    }
  });

  if (mode === 'LEADERBOARD') {
    return (
      <div className="space-y-5">
        <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="font-headline text-xl font-bold text-[#0B1C30] tracking-tight">
                Multi-Agent Competition Leaderboard
              </h2>
              <p className="text-xs text-[#434655]">
                Live quantitative ranking across all autonomous investors competing in the shared virtual exchange
              </p>
            </div>

            {/* 5 Ranking Mode Selectors */}
            <div className="flex flex-wrap items-center gap-1 bg-[#EFF4FF] p-1 border border-[#C4C5D7] rounded-lg">
              {[
                { id: 'TOTAL_RETURN', label: '1. Highest Total Return' },
                { id: 'SHARPE', label: '2. Highest Sharpe Ratio' },
                { id: 'LOWEST_DRAWDOWN', label: '3. Lowest Max Drawdown' },
                { id: 'RISK_ADJUSTED', label: '4. Best Risk-Adjusted' },
                { id: 'CONSISTENCY', label: '5. Most Consistent' },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => setRankingMode(m.id as typeof rankingMode)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    rankingMode === m.id
                      ? 'bg-[#0037B0] text-white shadow-xs'
                      : 'text-[#434655] hover:text-[#0B1C30] hover:bg-[#DCE9FF]/60'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#C4C5D7] bg-[#E5EEFF]/70 text-[#434655]">
                  <th className="py-2.5 px-3 font-semibold">Rank</th>
                  <th className="py-2.5 px-3 font-semibold">Autonomous Agent</th>
                  <th className="py-2.5 px-3 font-semibold">Archetype</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Portfolio Value</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Total Return</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Sharpe Ratio</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Max Drawdown</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Volatility</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Win Rate</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Trades</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EEFF] font-mono tabular-nums">
                {rankedAgents.map((agent, idx) => (
                  <tr key={agent.id} className="hover:bg-[#EFF4FF] transition-colors">
                    <td className="py-3 px-3 font-bold text-[#0037B0]">#{idx + 1}</td>
                    <td className="py-3 px-3 font-sans font-semibold text-[#0B1C30]">
                      {agent.name}
                    </td>
                    <td className="py-3 px-3 font-sans text-[#434655]">{agent.archetype}</td>
                    <td className="py-3 px-3 text-right font-semibold text-[#0B1C30]">
                      ${agent.totalValue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-semibold ${
                        agent.totalReturnPct >= 0 ? 'text-[#006C4A]' : 'text-[#BF0715]'
                      }`}
                    >
                      {agent.totalReturnPct >= 0 ? '+' : ''}
                      {agent.totalReturnPct.toFixed(2)}%
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-[#0037B0]">
                      {agent.sharpeRatio.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-medium text-[#92400E]">
                      -{agent.maxDrawdownPct.toFixed(2)}%
                    </td>
                    <td className="py-3 px-3 text-right text-[#434655]">
                      {agent.volatility.toFixed(2)}%
                    </td>
                    <td className="py-3 px-3 text-right text-[#0B1C30]">
                      {agent.winRate.toFixed(1)}%
                    </td>
                    <td className="py-3 px-3 text-right text-[#434655]">{agent.totalTrades}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
          <h3 className="text-sm font-semibold text-[#0B1C30] mb-3">
            Cumulative Return Trajectory Comparison (%)
          </h3>
          <MultiLineChart
            height={250}
            ySuffix="%"
            series={rankedAgents.map((a, idx) => ({
              key: a.id,
              label: `#${idx + 1} ${a.name.split(' (')[0]}`,
              color: AGENT_PALETTE[idx % AGENT_PALETTE.length],
              values: a.equityHistory.map((e) => e.returnPct),
            }))}
            labels={rankedAgents[0]?.equityHistory.map((e) => `Tick #${e.tick}`) || []}
          />
        </div>
      </div>
    );
  }

  if (mode === 'PORTFOLIO') {
    const holdingsList = Object.values(selectedAgent.holdings).filter((h) => h.quantity > 0);
    const holdingsTotalValue = holdingsList.reduce((s, h) => s + h.marketValue, 0);
    const cashAllocationPct =
      selectedAgent.totalValue > 0
        ? Number(((selectedAgent.cash / selectedAgent.totalValue) * 100).toFixed(1))
        : 100;

    return (
      <div className="space-y-5">
        {/* Agent Selector + Multi-Agent Comparison Selector */}
        <div className="p-4 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label htmlFor="portfolio-agent-select" className="text-xs font-semibold text-[#434655]">
              Primary Portfolio Investor:
            </label>
            <select
              id="portfolio-agent-select"
              value={selectedAgent.id}
              onChange={(e) => setSelectedAgentId(e.target.value)}
              className="bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-1.5 text-xs font-semibold text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} (${a.totalValue.toLocaleString()})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#5B5E6D]">Compare Agents:</span>
            {agents.map((a, idx) => {
              const active = comparedAgentIds.includes(a.id);
              return (
                <button
                  key={a.id}
                  onClick={() => toggleComparedAgent(a.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#DCE1FF] text-[#001551] border-[#0037B0]/50 font-semibold'
                      : 'bg-[#F8F9FF] text-[#434655] border-[#C4C5D7] hover:bg-[#EFF4FF]'
                  }`}
                >
                  <span
                    className="inline-block w-2 h-2 rounded-full mr-1.5"
                    style={{ backgroundColor: AGENT_PALETTE[idx % AGENT_PALETTE.length] }}
                  />
                  {a.name.split(' (')[0]}
                </button>
              );
            })}
          </div>
        </div>

        {/* All 14 Required Financial Metrics for the Selected Investor */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {[
            {
              label: 'Starting Capital',
              value: `$${selectedAgent.startingCapital.toLocaleString()}`,
              color: 'text-[#0B1C30]',
            },
            {
              label: 'Available Cash',
              value: `$${selectedAgent.cash.toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
              color: 'text-[#0037B0]',
            },
            {
              label: 'Stock Holdings Value',
              value: `$${holdingsTotalValue.toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
              color: 'text-[#0B1C30]',
            },
            {
              label: 'Total Portfolio Value',
              value: `$${selectedAgent.totalValue.toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
              color: 'text-[#0B1C30]',
            },
            {
              label: 'Realized P&L',
              value: `${selectedAgent.realizedPnL >= 0 ? '+' : ''}$${selectedAgent.realizedPnL.toFixed(2)}`,
              color: selectedAgent.realizedPnL >= 0 ? 'text-[#006C4A]' : 'text-[#BF0715]',
            },
            {
              label: 'Unrealized P&L',
              value: `${selectedAgent.unrealizedPnL >= 0 ? '+' : ''}$${selectedAgent.unrealizedPnL.toFixed(2)}`,
              color: selectedAgent.unrealizedPnL >= 0 ? 'text-[#006C4A]' : 'text-[#BF0715]',
            },
            {
              label: 'Total Return',
              value: `${selectedAgent.totalReturnPct >= 0 ? '+' : ''}${selectedAgent.totalReturnPct.toFixed(2)}%`,
              color: selectedAgent.totalReturnPct >= 0 ? 'text-[#006C4A]' : 'text-[#BF0715]',
            },
            {
              label: 'Step / Daily Return',
              value: `${selectedAgent.dailyReturnPct >= 0 ? '+' : ''}${selectedAgent.dailyReturnPct.toFixed(2)}%`,
              color: selectedAgent.dailyReturnPct >= 0 ? 'text-[#006C4A]' : 'text-[#BF0715]',
            },
            {
              label: 'Annualized Volatility',
              value: `${selectedAgent.volatility.toFixed(2)}%`,
              color: 'text-[#434655]',
            },
            {
              label: 'Maximum Drawdown',
              value: `-${selectedAgent.maxDrawdownPct.toFixed(2)}%`,
              color: 'text-[#92400E]',
            },
            {
              label: 'Sharpe Ratio',
              value: selectedAgent.sharpeRatio.toFixed(2),
              color: 'text-[#0037B0]',
            },
            {
              label: 'Win Rate',
              value: `${selectedAgent.winRate.toFixed(1)}%`,
              color: 'text-[#0B1C30]',
            },
            {
              label: 'Executed Trades',
              value: String(selectedAgent.totalTrades),
              color: 'text-[#0B1C30]',
            },
            {
              label: 'Transaction Costs',
              value: `$${selectedAgent.totalFeesPaid.toFixed(2)}`,
              color: 'text-[#BF0715]',
            },
          ].map((m, i) => (
            <div
              key={i}
              className="p-3 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]"
            >
              <div className="text-[11px] font-medium text-[#5B5E6D]">{m.label}</div>
              <div className={`mt-1 text-sm font-bold font-mono tabular-nums ${m.color}`}>
                {m.value}
              </div>
            </div>
          ))}
        </div>

        {/* Multi-Agent Equity Curve Comparison & Drawdown Curves */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
            <h3 className="text-sm font-semibold text-[#0B1C30] mb-1">
              Multi-Agent Equity Curve Comparison ($)
            </h3>
            <p className="text-xs text-[#434655] mb-3">
              Comparing total portfolio valuation across selected autonomous agents
            </p>
            <MultiLineChart
              height={230}
              yPrefix="$"
              series={agents
                .filter((a) => comparedAgentIds.includes(a.id))
                .map((a) => {
                  const idx = agents.findIndex((x) => x.id === a.id);
                  return {
                    key: a.id,
                    label: a.name.split(' (')[0],
                    color: AGENT_PALETTE[idx % AGENT_PALETTE.length],
                    values: a.equityHistory.map((e) => e.totalValue),
                  };
                })}
              labels={selectedAgent.equityHistory.map((e) => `Tick #${e.tick}`)}
            />
          </div>

          <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
            <h3 className="text-sm font-semibold text-[#0B1C30] mb-1">
              Underwater Drawdown Profile (%)
            </h3>
            <p className="text-xs text-[#434655] mb-3">
              Peak-to-trough percentage drawdown across compared agents
            </p>
            <MultiLineChart
              height={230}
              ySuffix="%"
              series={agents
                .filter((a) => comparedAgentIds.includes(a.id))
                .map((a) => {
                  const idx = agents.findIndex((x) => x.id === a.id);
                  return {
                    key: `${a.id}-dd`,
                    label: `${a.name.split(' (')[0]} DD`,
                    color: AGENT_PALETTE[idx % AGENT_PALETTE.length],
                    values: a.equityHistory.map((e) => -e.drawdownPct),
                  };
                })}
              labels={selectedAgent.equityHistory.map((e) => `Tick #${e.tick}`)}
            />
          </div>
        </div>

        {/* Asset Allocation & Active Holdings Table */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
            <h3 className="text-sm font-semibold text-[#0B1C30] mb-3">
              Portfolio Allocation Breakdown — {selectedAgent.name.split(' (')[0]}
            </h3>
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#434655] font-medium">Cash Reserve (USD)</span>
                  <span className="font-mono tabular-nums font-semibold text-[#0037B0]">
                    ${selectedAgent.cash.toLocaleString(undefined, { maximumFractionDigits: 0 })} (
                    {cashAllocationPct}%)
                  </span>
                </div>
                <div className="w-full h-2 bg-[#E5EEFF] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0037B0] rounded-full"
                    style={{ width: `${Math.min(100, cashAllocationPct)}%` }}
                  />
                </div>
              </div>

              {holdingsList.map((h) => (
                <div key={h.symbol}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#0B1C30] font-mono font-semibold">
                      {h.symbol} ({h.quantity} sh)
                    </span>
                    <span className="font-mono tabular-nums text-[#434655]">
                      ${h.marketValue.toLocaleString(undefined, { maximumFractionDigits: 0 })} (
                      {h.allocationPct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-[#E5EEFF] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#006C4A] rounded-full"
                      style={{ width: `${Math.min(100, h.allocationPct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
            <h3 className="text-sm font-semibold text-[#0B1C30] mb-3">
              Current Stock Holdings & Cost Basis Ledger
            </h3>
            {holdingsList.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#5B5E6D] bg-[#F8F9FF] border border-dashed border-[#C4C5D7] rounded-lg">
                100% Cash Allocation — No open equity positions currently held by {selectedAgent.name}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#C4C5D7] bg-[#E5EEFF]/70 text-[#434655]">
                      <th className="py-2 px-2 font-semibold">Symbol</th>
                      <th className="py-2 px-2 font-semibold text-right">Shares</th>
                      <th className="py-2 px-2 font-semibold text-right">Avg Cost</th>
                      <th className="py-2 px-2 font-semibold text-right">Mark Price</th>
                      <th className="py-2 px-2 font-semibold text-right">Market Value</th>
                      <th className="py-2 px-2 font-semibold text-right">Unrealized P&L</th>
                      <th className="py-2 px-2 font-semibold text-right">Weight</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EEFF] font-mono tabular-nums">
                    {holdingsList.map((h) => (
                      <tr key={h.symbol} className="hover:bg-[#EFF4FF]">
                        <td className="py-2.5 px-2 font-semibold text-[#0B1C30]">{h.symbol}</td>
                        <td className="py-2.5 px-2 text-right text-[#434655]">{h.quantity}</td>
                        <td className="py-2.5 px-2 text-right text-[#434655]">
                          ${h.averageCost.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-2 text-right text-[#0B1C30]">
                          ${h.currentPrice.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-semibold text-[#0B1C30]">
                          ${h.marketValue.toFixed(2)}
                        </td>
                        <td
                          className={`py-2.5 px-2 text-right font-semibold ${
                            h.unrealizedPnL >= 0 ? 'text-[#006C4A]' : 'text-[#BF0715]'
                          }`}
                        >
                          {h.unrealizedPnL >= 0 ? '+' : ''}${h.unrealizedPnL.toFixed(2)} (
                          {h.unrealizedPnLPct >= 0 ? '+' : ''}
                          {h.unrealizedPnLPct.toFixed(2)}%)
                        </td>
                        <td className="py-2.5 px-2 text-right font-semibold text-[#0037B0]">
                          {h.allocationPct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Default Mode: AI AGENT ARENA
  return (
    <div className="space-y-5">
      {/* Agent Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {agents.map((agent, idx) => {
          const isSelected = agent.id === selectedAgent.id;
          return (
            <div
              key={agent.id}
              onClick={() => setSelectedAgentId(agent.id)}
              className={`p-4 rounded-lg border cursor-pointer transition-all shadow-[0_1px_2px_rgba(11,28,48,0.03)] ${
                isSelected
                  ? 'bg-white border-[#0037B0] ring-1 ring-[#0037B0]/25'
                  : 'bg-white border-[#C4C5D7] hover:border-[#747686]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: AGENT_PALETTE[idx % AGENT_PALETTE.length] }}
                    />
                    <h3 className="text-sm font-semibold text-[#0B1C30]">{agent.name}</h3>
                  </div>
                  <div className="mt-0.5 text-xs font-mono text-[#5B5E6D]">
                    {agent.archetype} · {agent.enabled ? 'ACTIVE' : 'PAUSED'}
                  </div>
                </div>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleAgent(agent.id, !agent.enabled);
                  }}
                  aria-label={`Toggle ${agent.name}`}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors ${
                    agent.enabled
                      ? 'bg-[#E6F7F0] text-[#002114] border-[#006C4A]/35'
                      : 'bg-[#EFF4FF] text-[#5B5E6D] border-[#C4C5D7]'
                  }`}
                >
                  {agent.enabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <p className="mt-2.5 text-xs text-[#434655] leading-relaxed line-clamp-2">
                {agent.description}
              </p>

              <div className="mt-3 pt-3 border-t border-[#E5EEFF] grid grid-cols-4 gap-2 font-mono tabular-nums text-xs">
                <div>
                  <div className="text-[10px] font-sans text-[#5B5E6D]">Equity</div>
                  <div className="font-semibold text-[#0B1C30]">
                    ${(agent.totalValue / 1000).toFixed(1)}k
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-[#5B5E6D]">Return</div>
                  <div
                    className={`font-semibold ${
                      agent.totalReturnPct >= 0 ? 'text-[#006C4A]' : 'text-[#BF0715]'
                    }`}
                  >
                    {agent.totalReturnPct >= 0 ? '+' : ''}
                    {agent.totalReturnPct.toFixed(2)}%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-[#5B5E6D]">Sharpe</div>
                  <div className="font-semibold text-[#0037B0]">{agent.sharpeRatio.toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-[#5B5E6D]">Trades</div>
                  <div className="font-semibold text-[#434655]">{agent.totalTrades}</div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Agent Deep-Dive Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-xl font-bold text-[#0B1C30] tracking-tight">
                Agent Inspector: {selectedAgent.name}
              </h2>
              <p className="text-xs text-[#434655]">{selectedAgent.description}</p>
            </div>
          </div>

          <MultiLineChart
            height={220}
            yPrefix="$"
            series={[
              {
                key: selectedAgent.id,
                label: 'Total Portfolio Equity',
                color: '#0037B0',
                values: selectedAgent.equityHistory.map((e) => e.totalValue),
              },
              {
                key: `${selectedAgent.id}-cash`,
                label: 'Available Cash',
                color: '#747686',
                values: selectedAgent.equityHistory.map((e) => e.cash),
              },
            ]}
            labels={selectedAgent.equityHistory.map((e) => `Tick #${e.tick}`)}
          />

          {/* Policy Parameter Controls */}
          <div className="pt-4 border-t border-[#E5EEFF]">
            <h3 className="text-xs font-semibold text-[#0B1C30] mb-3 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-[#0037B0]" />
              Live Autonomous Strategy Parameters
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-[#434655] font-medium mb-1">
                  Max Position Size: {selectedAgent.config.maxPositionPct}%
                </label>
                <input
                  type="range"
                  min={5}
                  max={60}
                  value={selectedAgent.config.maxPositionPct}
                  onChange={(e) =>
                    onUpdateAgentConfig(selectedAgent.id, {
                      maxPositionPct: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[#0037B0]"
                />
              </div>
              <div>
                <label className="block text-[#434655] font-medium mb-1">
                  Cash Reserve Floor: {selectedAgent.config.cashReservePct}%
                </label>
                <input
                  type="range"
                  min={0}
                  max={50}
                  value={selectedAgent.config.cashReservePct}
                  onChange={(e) =>
                    onUpdateAgentConfig(selectedAgent.id, {
                      cashReservePct: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[#0037B0]"
                />
              </div>
              <div>
                <label className="block text-[#434655] font-medium mb-1">
                  Stop-Loss Trigger: -{selectedAgent.config.stopLossPct}%
                </label>
                <input
                  type="range"
                  min={1}
                  max={12}
                  step={0.5}
                  value={selectedAgent.config.stopLossPct}
                  onChange={(e) =>
                    onUpdateAgentConfig(selectedAgent.id, {
                      stopLossPct: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[#0037B0]"
                />
              </div>
              <div>
                <label className="block text-[#434655] font-medium mb-1">
                  Take-Profit Target: +{selectedAgent.config.takeProfitPct}%
                </label>
                <input
                  type="range"
                  min={2}
                  max={20}
                  step={0.5}
                  value={selectedAgent.config.takeProfitPct}
                  onChange={(e) =>
                    onUpdateAgentConfig(selectedAgent.id, {
                      takeProfitPct: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[#0037B0]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Decision History Log for Selected Agent */}
        <div className="lg:col-span-5 p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
          <h3 className="text-sm font-semibold text-[#0B1C30] mb-3">
            Decision & Rationale Audit Trail — {selectedAgent.name.split(' (')[0]}
          </h3>
          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            {selectedAgent.recentDecisions.length === 0 ? (
              <p className="text-xs text-[#5B5E6D]">No decisions logged yet.</p>
            ) : (
              selectedAgent.recentDecisions.map((d) => (
                <div
                  key={d.id}
                  className="p-2.5 bg-[#F8F9FF] border border-[#C4C5D7]/70 rounded-lg text-xs"
                >
                  <div className="flex items-center justify-between font-mono">
                    <span className="text-[#0B1C30] font-semibold">
                      Tick #{d.tick} · {d.symbol}
                    </span>
                    <span
                      className={
                        d.action === 'BUY'
                          ? 'text-[#006C4A] font-bold'
                          : d.action === 'SELL'
                          ? 'text-[#BF0715] font-bold'
                          : 'text-[#5B5E6D]'
                      }
                    >
                      {d.action} {d.quantity > 0 ? `${d.quantity} sh @ $${d.price.toFixed(2)}` : ''}
                    </span>
                  </div>
                  <p className="mt-1 text-[#434655]">{d.rationale}</p>
                  {d.stateSummary && (
                    <div className="mt-1 font-mono text-[11px] text-[#0037B0]">
                      State: {d.stateSummary}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
