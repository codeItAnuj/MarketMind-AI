import {
  ArrowDownRight,
  ArrowUpRight,
  Newspaper,
  Zap,
} from 'lucide-react';
import React, { useState } from 'react';
import {
  AgentDecisionLog,
  AgentState,
  Company,
  MarketNewsEvent,
  SimulationConfig,
} from '../types/market';
import { CandlestickVolumeChart, MultiLineChart } from './Charts';

interface MarketViewsProps {
  mode: 'OVERVIEW' | 'LIVE_MARKET';
  config: SimulationConfig;
  status: string;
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
  newsFeed: MarketNewsEvent[];
  activityFeed: AgentDecisionLog[];
  onSelectSymbolForOrder?: (symbol: string) => void;
  onNavigateTab?: (tab: string) => void;
}

const AGENT_COLORS = ['#0284C7', '#DC2626', '#059669', '#7C3AED', '#D97706', '#1D4ED8'];

export const MarketViews: React.FC<MarketViewsProps> = ({
  mode,
  config,
  status,
  currentTick,
  marketIndex,
  marketIndexHistory,
  marketSentiment,
  advancingCount,
  decliningCount,
  totalVolume,
  totalTradesCount,
  bestPerformingStock,
  worstPerformingStock,
  companies,
  agents,
  newsFeed,
  activityFeed,
  onSelectSymbolForOrder,
  onNavigateTab,
}) => {
  const [selectedSymbol, setSelectedSymbol] = useState<string>(companies[0]?.symbol || 'NVTX');
  const [sectorFilter, setSectorFilter] = useState<string>('ALL');
  const [chartType, setChartType] = useState<'CANDLE' | 'LINE'>('CANDLE');

  const selectedCompany =
    companies.find((c) => c.symbol === selectedSymbol) || companies[0];

  const sectors = ['ALL', ...Array.from(new Set(companies.map((c) => c.sector)))];
  const filteredCompanies =
    sectorFilter === 'ALL'
      ? companies
      : companies.filter((c) => c.sector === sectorFilter);

  const activeAgentsCount = agents.filter((a) => a.enabled).length;
  const indexStart = marketIndexHistory[0]?.value || marketIndex;
  const indexChangePct =
    indexStart > 0 ? (((marketIndex - indexStart) / indexStart) * 100).toFixed(2) : '0.00';

  return (
    <div className="space-y-5">
      {/* Top 8 Quantitative KPI Grid (4x2 on medium, 8-across on XL) */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        <div className="p-3.5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
          <div className="text-xs font-medium text-[#5B5E6D]">Market Index</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-[#0B1C30]">
            {marketIndex.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
          <div
            className={`mt-0.5 text-xs font-mono tabular-nums font-semibold flex items-center gap-0.5 ${
              Number(indexChangePct) >= 0 ? 'text-[#006C4A]' : 'text-[#BF0715]'
            }`}
          >
            {Number(indexChangePct) >= 0 ? (
              <ArrowUpRight className="w-3.5 h-3.5" />
            ) : (
              <ArrowDownRight className="w-3.5 h-3.5" />
            )}
            {Number(indexChangePct) >= 0 ? `+${indexChangePct}%` : `${indexChangePct}%`}
          </div>
        </div>

        <div className="p-3.5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
          <div className="text-xs font-medium text-[#5B5E6D]">Listed Companies</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-[#0B1C30]">
            {companies.length}
          </div>
          <div className="mt-0.5 text-xs text-[#434655]">
            {advancingCount} Adv · {decliningCount} Dec
          </div>
        </div>

        <div className="p-3.5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
          <div className="text-xs font-medium text-[#5B5E6D]">Trading Volume</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-[#0B1C30]">
            {(totalVolume / 1000000).toFixed(2)}M
          </div>
          <div className="mt-0.5 text-xs text-[#434655]">Shares / Tick #{currentTick}</div>
        </div>

        <div className="p-3.5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
          <div className="text-xs font-medium text-[#5B5E6D]">Active AI Agents</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-[#0037B0]">
            {activeAgentsCount} / {agents.length}
          </div>
          <div className="mt-0.5 text-xs text-[#434655]">Mode: {config.interactionMode}</div>
        </div>

        <div className="p-3.5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
          <div className="text-xs font-medium text-[#5B5E6D]">Simulated Trades</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-[#0B1C30]">
            {totalTradesCount}
          </div>
          <div className="mt-0.5 text-xs text-[#434655]">Fee: {config.transactionFeePct}%</div>
        </div>

        <div className="p-3.5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
          <div className="text-xs font-medium text-[#5B5E6D]">Best Performer</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-[#006C4A]">
            {bestPerformingStock?.symbol || '—'}
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums font-medium text-[#006C4A]">
            {bestPerformingStock
              ? `${bestPerformingStock.changePct >= 0 ? '+' : ''}${bestPerformingStock.changePct}% ($${bestPerformingStock.price.toFixed(2)})`
              : '—'}
          </div>
        </div>

        <div className="p-3.5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
          <div className="text-xs font-medium text-[#5B5E6D]">Worst Performer</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-[#BF0715]">
            {worstPerformingStock?.symbol || '—'}
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums font-medium text-[#BF0715]">
            {worstPerformingStock
              ? `${worstPerformingStock.changePct >= 0 ? '+' : ''}${worstPerformingStock.changePct}% ($${worstPerformingStock.price.toFixed(2)})`
              : '—'}
          </div>
        </div>

        <div className="p-3.5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
          <div className="text-xs font-medium text-[#5B5E6D]">Market Sentiment</div>
          <div
            className={`mt-1 text-lg font-bold font-mono ${
              marketSentiment === 'BULLISH'
                ? 'text-[#006C4A]'
                : marketSentiment === 'BEARISH'
                ? 'text-[#BF0715]'
                : 'text-[#92400E]'
            }`}
          >
            {marketSentiment}
          </div>
          <div className="mt-0.5 text-xs text-[#434655]">
            {config.scenario} · {status}
          </div>
        </div>
      </div>

      {/* Overview Mode: Composite Market Index + Multi-Agent Equity Race + Live Activity */}
      {mode === 'OVERVIEW' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-5">
            <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="font-headline text-xl font-bold text-[#0B1C30] tracking-tight">
                    Autonomous Multi-Agent Equity Curve Competition
                  </h2>
                  <p className="text-xs text-[#434655]">
                    Real-time portfolio valuation across all {agents.length} autonomous AI investors (Starting Capital: ${config.startingCapital.toLocaleString()})
                  </p>
                </div>
                {onNavigateTab && (
                  <button
                    onClick={() => onNavigateTab('arena')}
                    className="px-3 py-1.5 text-xs font-semibold bg-[#DCE1FF] hover:bg-[#CBD4FF] text-[#001551] rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Inspect Agent Policies
                  </button>
                )}
              </div>

              <MultiLineChart
                height={265}
                yPrefix="$"
                series={agents.map((a, idx) => ({
                  key: a.id,
                  label: a.name.split(' (')[0],
                  color: AGENT_COLORS[idx % AGENT_COLORS.length],
                  values: a.equityHistory.map((e) => e.totalValue),
                }))}
                labels={agents[0]?.equityHistory.map((e) => `Tick #${e.tick}`) || []}
              />
            </div>

            <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="font-headline text-xl font-bold text-[#0B1C30] tracking-tight">
                    MarketMind Composite Index & Liquidity Volume
                  </h2>
                  <p className="text-xs text-[#434655]">
                    Market-cap weighted composite index reflecting exogenous scenario drift and endogenous AI agent order book pressure
                  </p>
                </div>
                {onNavigateTab && (
                  <button
                    onClick={() => onNavigateTab('market')}
                    className="px-3 py-1.5 text-xs font-semibold bg-[#EFF4FF] hover:bg-[#DCE9FF] text-[#0037B0] border border-[#C4C5D7] rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Open Candlestick Terminal
                  </button>
                )}
              </div>

              <MultiLineChart
                height={210}
                series={[
                  {
                    key: 'index',
                    label: 'Composite Index',
                    color: '#0037B0',
                    values: marketIndexHistory.map((m) => m.value),
                  },
                ]}
                labels={marketIndexHistory.map((m) => `Tick #${m.tick}`)}
              />
            </div>
          </div>

          {/* Right Column: Live Autonomous Agent Decision Feed & News Shocks */}
          <div className="lg:col-span-4 space-y-5">
            <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-[#0B1C30] flex items-center gap-2">
                  <Zap className="w-4 h-4 text-[#0037B0]" />
                  Live Autonomous Agent Decisions
                </h3>
                <span className="text-xs font-mono text-[#5B5E6D]">
                  {activityFeed.length} events
                </span>
              </div>

              <div className="space-y-2.5 max-h-[310px] overflow-y-auto pr-1">
                {activityFeed.slice(0, 14).map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 bg-[#F8F9FF] border border-[#C4C5D7]/70 rounded-lg text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#0B1C30] truncate">
                        {item.agentName.split(' (')[0]}
                      </span>
                      <span
                        className={`font-mono font-semibold ${
                          item.action === 'BUY'
                            ? 'text-[#006C4A]'
                            : item.action === 'SELL'
                            ? 'text-[#BF0715]'
                            : 'text-[#5B5E6D]'
                        }`}
                      >
                        {item.action}{' '}
                        {item.quantity > 0
                          ? `${item.quantity} ${item.symbol} @ $${item.price.toFixed(2)}`
                          : item.symbol}
                      </span>
                    </div>
                    <p className="mt-1 text-[#434655] leading-relaxed">{item.rationale}</p>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-[#5B5E6D] font-mono">
                      <span>Tick #{item.tick}</span>
                      <span>Conf: {(item.confidence * 100).toFixed(0)}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-[#0B1C30] flex items-center gap-2">
                  <Newspaper className="w-4 h-4 text-[#92400E]" />
                  Simulated Market News & Macro Shocks
                </h3>
              </div>
              <div className="space-y-2.5 max-h-[210px] overflow-y-auto pr-1">
                {newsFeed.length === 0 ? (
                  <p className="text-xs text-[#5B5E6D]">
                    Advance simulation ticks to observe sector & macro news catalysts.
                  </p>
                ) : (
                  newsFeed.slice(0, 10).map((n) => (
                    <div
                      key={n.id}
                      className="p-2.5 bg-[#F8F9FF] border border-[#C4C5D7]/70 rounded-lg text-xs"
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono text-[#5B5E6D] mb-1">
                        <span>
                          Tick #{n.tick} {n.sector ? `· ${n.sector}` : '· Macro'}
                        </span>
                        <span
                          className={`font-semibold ${
                            n.sentiment === 'POSITIVE'
                              ? 'text-[#006C4A]'
                              : n.sentiment === 'NEGATIVE'
                              ? 'text-[#BF0715]'
                              : 'text-[#5B5E6D]'
                          }`}
                        >
                          {n.sentiment} ({n.impactScore >= 0 ? '+' : ''}
                          {(n.impactScore * 100).toFixed(1)}%)
                        </span>
                      </div>
                      <p className="text-[#0B1C30] font-medium">{n.headline}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Interactive OHLCV Candlestick & Volume Terminal */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-headline text-xl font-bold text-[#0B1C30] tracking-tight">
                  {selectedCompany.symbol} — {selectedCompany.name}
                </h2>
                <span className="text-xs text-[#5B5E6D]">· {selectedCompany.sector}</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
                <span className="text-base font-bold text-[#0B1C30]">
                  ${selectedCompany.currentPrice.toFixed(2)}
                </span>
                {(() => {
                  const diff = selectedCompany.currentPrice - selectedCompany.previousClose;
                  const pct = (diff / selectedCompany.previousClose) * 100;
                  return (
                    <span
                      className={`font-semibold ${
                        diff >= 0 ? 'text-[#006C4A]' : 'text-[#BF0715]'
                      }`}
                    >
                      {diff >= 0 ? '+' : ''}
                      {diff.toFixed(2)} ({diff >= 0 ? '+' : ''}
                      {pct.toFixed(2)}%)
                    </span>
                  );
                })()}
                <span className="text-[#434655]">
                  H: ${selectedCompany.dayHigh.toFixed(2)} · L: ${selectedCompany.dayLow.toFixed(2)}
                </span>
                <span className="text-[#5B5E6D]">
                  Vol: {(selectedCompany.volatility * 100).toFixed(1)}% · Beta: {selectedCompany.beta}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Select company for chart"
                value={selectedSymbol}
                onChange={(e) => setSelectedSymbol(e.target.value)}
                className="bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
              >
                {companies.map((c) => (
                  <option key={c.symbol} value={c.symbol}>
                    {c.symbol} — ${c.currentPrice.toFixed(2)}
                  </option>
                ))}
              </select>

              <div className="flex items-center bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg p-0.5">
                <button
                  onClick={() => setChartType('CANDLE')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    chartType === 'CANDLE'
                      ? 'bg-[#0037B0] text-white shadow-xs'
                      : 'text-[#434655] hover:text-[#0B1C30]'
                  }`}
                >
                  Candlestick
                </button>
                <button
                  onClick={() => setChartType('LINE')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    chartType === 'LINE'
                      ? 'bg-[#0037B0] text-white shadow-xs'
                      : 'text-[#434655] hover:text-[#0B1C30]'
                  }`}
                >
                  Price Curve
                </button>
              </div>
            </div>
          </div>

          {chartType === 'CANDLE' ? (
            <CandlestickVolumeChart
              bars={selectedCompany.priceHistory}
              symbol={selectedCompany.symbol}
              height={310}
            />
          ) : (
            <MultiLineChart
              height={310}
              yPrefix="$"
              series={[
                {
                  key: selectedCompany.symbol,
                  label: `${selectedCompany.symbol} Close Price`,
                  color: '#006C4A',
                  values: selectedCompany.priceHistory.map((p) => p.close),
                },
              ]}
              labels={selectedCompany.priceHistory.map((p) => `Tick #${p.tick}`)}
            />
          )}
        </div>

        {/* Market Movement Table across all 12 Companies */}
        <div className="lg:col-span-5 p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)] flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold text-[#0B1C30]">
              Virtual Exchange Listed Equities ({filteredCompanies.length})
            </h3>
            <select
              aria-label="Filter companies by sector"
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              className="bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-2 py-1 text-xs text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
            >
              {sectors.map((s) => (
                <option key={s} value={s}>
                  {s === 'ALL' ? 'All Sectors' : s}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#C4C5D7] bg-[#E5EEFF]/70 text-[#434655]">
                  <th className="py-2 px-2 font-semibold">Symbol</th>
                  <th className="py-2 px-2 font-semibold">Sector</th>
                  <th className="py-2 px-2 font-semibold text-right">Price</th>
                  <th className="py-2 px-2 font-semibold text-right">Δ%</th>
                  <th className="py-2 px-2 font-semibold text-right">Vol</th>
                  <th className="py-2 px-2 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EEFF] font-mono tabular-nums">
                {filteredCompanies.map((c) => {
                  const chgPct = ((c.currentPrice - c.previousClose) / c.previousClose) * 100;
                  const isSelected = c.symbol === selectedSymbol;
                  return (
                    <tr
                      key={c.symbol}
                      onClick={() => setSelectedSymbol(c.symbol)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#DCE1FF]/55' : 'hover:bg-[#EFF4FF]'
                      }`}
                    >
                      <td className="py-2 px-2 font-semibold text-[#0B1C30]">
                        <div>{c.symbol}</div>
                        <div className="font-sans font-normal text-[11px] text-[#5B5E6D] truncate max-w-[115px]">
                          {c.name}
                        </div>
                      </td>
                      <td className="py-2 px-2 font-sans text-[#434655]">{c.sector}</td>
                      <td className="py-2 px-2 text-right font-semibold text-[#0B1C30]">
                        ${c.currentPrice.toFixed(2)}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-semibold ${
                          chgPct >= 0 ? 'text-[#006C4A]' : 'text-[#BF0715]'
                        }`}
                      >
                        {chgPct >= 0 ? '+' : ''}
                        {chgPct.toFixed(2)}%
                      </td>
                      <td className="py-2 px-2 text-right text-[#5B5E6D]">
                        {(c.volume / 1000).toFixed(0)}k
                      </td>
                      <td className="py-2 px-2 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedSymbol(c.symbol);
                            if (onSelectSymbolForOrder) {
                              onSelectSymbolForOrder(c.symbol);
                            }
                          }}
                          className="px-2.5 py-1 text-[11px] font-sans font-semibold bg-[#DCE1FF] hover:bg-[#0037B0] hover:text-white text-[#001551] rounded-md transition-colors"
                        >
                          Trade
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
