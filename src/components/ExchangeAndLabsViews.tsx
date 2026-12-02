import { AlertCircle, CheckCircle2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  AgentState,
  Company,
  ExecutedTrade,
  GeneticChromosome,
  GeneticGenerationSummary,
  Order,
  OrderType,
  QTableEntry,
  RLTrainingEpisode,
  SimulationConfig,
} from '../types/market';
import { MultiLineChart } from './Charts';

// ============================================================================
// 4. VIRTUAL EXCHANGE & ORDER BOOK VIEW
// ============================================================================
export const VirtualExchangeView: React.FC<{
  companies: Company[];
  agents: AgentState[];
  openOrders: Order[];
  recentOrders: Order[];
  executedTrades: ExecutedTrade[];
  config: SimulationConfig;
  initialSymbol?: string;
  onSubmitOrder: (payload: {
    agentId: string;
    symbol: string;
    side: 'BUY' | 'SELL';
    type: OrderType;
    quantity: number;
    limitPrice?: number;
  }) => Promise<{ order: Order; trades: ExecutedTrade[] }>;
  onCancelOrder: (orderId: string) => Promise<void>;
}> = ({
  companies,
  agents,
  openOrders,
  recentOrders,
  executedTrades,
  config,
  initialSymbol,
  onSubmitOrder,
  onCancelOrder,
}) => {
  const [selectedAgentId, setSelectedAgentId] = useState<string>(agents[0]?.id || 'agent-conservative');
  const [symbol, setSymbol] = useState<string>(initialSymbol || companies[0]?.symbol || 'NVTX');
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [orderType, setOrderType] = useState<OrderType>('MARKET');
  const [quantity, setQuantity] = useState<string>('10');
  const [limitPrice, setLimitPrice] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'SUCCESS' | 'ERROR'; message: string } | null>(
    null
  );

  useEffect(() => {
    if (initialSymbol) {
      setSymbol(initialSymbol);
    }
  }, [initialSymbol]);

  const selectedCompany = companies.find((c) => c.symbol === symbol) || companies[0];
  const selectedAgent = agents.find((a) => a.id === selectedAgentId) || agents[0];

  useEffect(() => {
    if (selectedCompany && !limitPrice) {
      setLimitPrice(selectedCompany.currentPrice.toFixed(2));
    }
  }, [selectedCompany]);

  const handleOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const parsedQty = Number(quantity);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0 || Math.floor(parsedQty) !== parsedQty) {
      setFeedback({
        type: 'ERROR',
        message: 'Validation Rejected: Order quantity must be a positive integer.',
      });
      return;
    }

    try {
      const res = await onSubmitOrder({
        agentId: selectedAgentId,
        symbol,
        side,
        type: orderType,
        quantity: parsedQty,
        limitPrice: orderType === 'LIMIT' ? Number(limitPrice) : undefined,
      });

      if (res.order.status === 'REJECTED') {
        setFeedback({
          type: 'ERROR',
          message: `Order Rejected (${res.order.id}): ${res.order.reason}`,
        });
      } else {
        setFeedback({
          type: 'SUCCESS',
          message: `Order ${res.order.id} ${res.order.status}: ${res.order.side} ${res.order.filledQuantity}/${res.order.quantity} ${res.order.symbol} @ $${res.order.price.toFixed(2)}`,
        });
      }
    } catch (err: unknown) {
      setFeedback({
        type: 'ERROR',
        message: err instanceof Error ? err.message : 'Order execution failed',
      });
    }
  };

  const agentCurrentHolding = selectedAgent?.holdings[symbol]?.quantity || 0;
  const effectivePrice =
    orderType === 'LIMIT' && Number(limitPrice) > 0
      ? Number(limitPrice)
      : selectedCompany?.currentPrice || 0;
  const estimatedTotal =
    Number(quantity || 0) * effectivePrice * (1 + config.transactionFeePct / 100);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Order Entry Ticket with Pre-Trade Validation Inspector */}
        <div className="lg:col-span-4 p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
          <h2 className="font-headline text-xl font-bold text-[#0B1C30] tracking-tight mb-1">
            Virtual Exchange Order Execution Desk
          </h2>
          <p className="text-xs text-[#434655] mb-4">
            Submit validated MARKET or LIMIT orders on behalf of any agent into the shared matching book
          </p>

          <form onSubmit={handleOrderSubmit} className="space-y-3.5 text-xs">
            <div>
              <label htmlFor="exchange-agent" className="block text-[#434655] font-semibold mb-1">
                Executing Investor Account
              </label>
              <select
                id="exchange-agent"
                value={selectedAgentId}
                onChange={(e) => setSelectedAgentId(e.target.value)}
                className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} — Cash: ${a.cash.toFixed(0)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="exchange-symbol" className="block text-[#434655] font-semibold mb-1">
                  Stock Symbol
                </label>
                <select
                  id="exchange-symbol"
                  value={symbol}
                  onChange={(e) => {
                    setSymbol(e.target.value);
                    const c = companies.find((x) => x.symbol === e.target.value);
                    if (c) setLimitPrice(c.currentPrice.toFixed(2));
                  }}
                  className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
                >
                  {companies.map((c) => (
                    <option key={c.symbol} value={c.symbol}>
                      {c.symbol} (${c.currentPrice.toFixed(2)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="exchange-type" className="block text-[#434655] font-semibold mb-1">
                  Order Type
                </label>
                <select
                  id="exchange-type"
                  value={orderType}
                  onChange={(e) => setOrderType(e.target.value as OrderType)}
                  className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
                >
                  <option value="MARKET">MARKET (Immediate)</option>
                  <option value="LIMIT">LIMIT (Order Book)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSide('BUY')}
                className={`py-2 font-semibold rounded-lg border transition-colors ${
                  side === 'BUY'
                    ? 'bg-[#006C4A] text-white border-[#006C4A]'
                    : 'bg-[#F8F9FF] text-[#434655] border-[#C4C5D7] hover:bg-[#EFF4FF]'
                }`}
              >
                BUY (Long)
              </button>
              <button
                type="button"
                onClick={() => setSide('SELL')}
                className={`py-2 font-semibold rounded-lg border transition-colors ${
                  side === 'SELL'
                    ? 'bg-[#BF0715] text-white border-[#BF0715]'
                    : 'bg-[#F8F9FF] text-[#434655] border-[#C4C5D7] hover:bg-[#EFF4FF]'
                }`}
              >
                SELL (Close)
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="exchange-qty" className="block text-[#434655] font-semibold mb-1">
                  Share Quantity
                </label>
                <input
                  id="exchange-qty"
                  type="number"
                  min={1}
                  step={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
                />
              </div>

              {orderType === 'LIMIT' && (
                <div>
                  <label htmlFor="exchange-limit" className="block text-[#434655] font-semibold mb-1">
                    Limit Price ($)
                  </label>
                  <input
                    id="exchange-limit"
                    type="number"
                    step="0.01"
                    value={limitPrice}
                    onChange={(e) => setLimitPrice(e.target.value)}
                    className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
                  />
                </div>
              )}
            </div>

            {/* Pre-Trade Validation Box */}
            <div className="p-3 bg-[#F8F9FF] border border-[#C4C5D7] rounded-lg space-y-1 font-mono tabular-nums text-[11px]">
              <div className="flex justify-between text-[#5B5E6D]">
                <span>Available Cash:</span>
                <span className="text-[#0B1C30] font-semibold">${selectedAgent?.cash.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-[#5B5E6D]">
                <span>Current {symbol} Shares Owned:</span>
                <span className="text-[#0B1C30] font-semibold">{agentCurrentHolding} sh</span>
              </div>
              <div className="flex justify-between text-[#5B5E6D]">
                <span>Estimated Total (incl. {config.transactionFeePct}% fee):</span>
                <span className="text-[#0037B0] font-bold">${estimatedTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-[#5B5E6D]">
                <span>Circuit Breaker Band:</span>
                <span className="text-[#434655]">±{config.circuitBreakerPct}%</span>
              </div>
            </div>

            {feedback && (
              <div
                className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                  feedback.type === 'SUCCESS'
                    ? 'bg-[#E6F7F0] border-[#006C4A]/40 text-[#002114]'
                    : 'bg-[#FFDAD6] border-[#BF0715]/40 text-[#410002]'
                }`}
              >
                {feedback.type === 'SUCCESS' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#006C4A] shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-[#BF0715] shrink-0 mt-0.5" />
                )}
                <span>{feedback.message}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 px-4 bg-[#0037B0] hover:bg-[#002987] text-white font-semibold rounded-lg transition-colors shadow-xs"
            >
              Submit {side} {orderType} Order
            </button>
          </form>
        </div>

        {/* Resting Order Book & Recent Validated Orders */}
        <div className="lg:col-span-8 space-y-5">
          <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold text-[#0B1C30]">
                  Open Limit Order Book ({openOrders.length})
                </h3>
                <p className="text-xs text-[#434655]">
                  Resting limit orders awaiting price-time priority matching; can be cancelled anytime
                </p>
              </div>
            </div>

            {openOrders.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#5B5E6D] bg-[#F8F9FF] border border-dashed border-[#C4C5D7] rounded-lg">
                No resting limit orders currently open. Place a LIMIT order outside the immediate spread to see it rest in the Order Book.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#C4C5D7] bg-[#E5EEFF]/70 text-[#434655]">
                      <th className="py-2 px-2 font-semibold">Order ID</th>
                      <th className="py-2 px-2 font-semibold">Agent</th>
                      <th className="py-2 px-2 font-semibold">Symbol</th>
                      <th className="py-2 px-2 font-semibold">Side</th>
                      <th className="py-2 px-2 font-semibold text-right">Qty</th>
                      <th className="py-2 px-2 font-semibold text-right">Limit Price</th>
                      <th className="py-2 px-2 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EEFF] font-mono tabular-nums">
                    {openOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-[#EFF4FF]">
                        <td className="py-2 px-2 text-[#5B5E6D]">{o.id}</td>
                        <td className="py-2 px-2 font-sans text-[#0B1C30]">
                          {o.agentName.split(' (')[0]}
                        </td>
                        <td className="py-2 px-2 font-semibold text-[#0B1C30]">{o.symbol}</td>
                        <td
                          className={`py-2 px-2 font-bold ${
                            o.side === 'BUY' ? 'text-[#006C4A]' : 'text-[#BF0715]'
                          }`}
                        >
                          {o.side}
                        </td>
                        <td className="py-2 px-2 text-right text-[#434655]">
                          {o.filledQuantity}/{o.quantity}
                        </td>
                        <td className="py-2 px-2 text-right font-semibold text-[#0037B0]">
                          ${o.price.toFixed(2)}
                        </td>
                        <td className="py-2 px-2 text-right">
                          <button
                            onClick={() => onCancelOrder(o.id)}
                            className="px-2 py-1 text-[11px] font-sans font-semibold bg-[#FFDAD6] hover:bg-[#BF0715] hover:text-white text-[#410002] rounded-md transition-colors"
                          >
                            Cancel
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
            <h3 className="text-sm font-semibold text-[#0B1C30] mb-3">
              Executed Trade Tape ({executedTrades.length})
            </h3>
            <div className="overflow-x-auto max-h-[290px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#C4C5D7] bg-[#E5EEFF]/70 text-[#434655]">
                    <th className="py-2 px-2 font-semibold">Trade ID</th>
                    <th className="py-2 px-2 font-semibold">Tick</th>
                    <th className="py-2 px-2 font-semibold">Symbol</th>
                    <th className="py-2 px-2 font-semibold">Buyer</th>
                    <th className="py-2 px-2 font-semibold">Seller</th>
                    <th className="py-2 px-2 font-semibold text-right">Shares</th>
                    <th className="py-2 px-2 font-semibold text-right">Exec Price</th>
                    <th className="py-2 px-2 font-semibold text-right">Notional</th>
                    <th className="py-2 px-2 font-semibold text-right">Fee</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EEFF] font-mono tabular-nums">
                  {executedTrades.slice(0, 30).map((t) => (
                    <tr key={t.id} className="hover:bg-[#EFF4FF]">
                      <td className="py-2 px-2 text-[#5B5E6D]">{t.id}</td>
                      <td className="py-2 px-2 text-[#5B5E6D]">#{t.tick}</td>
                      <td className="py-2 px-2 font-semibold text-[#0037B0]">{t.symbol}</td>
                      <td className="py-2 px-2 font-sans font-medium text-[#006C4A] truncate max-w-[130px]">
                        {t.buyerAgentName.split(' (')[0]}
                      </td>
                      <td className="py-2 px-2 font-sans font-medium text-[#BF0715] truncate max-w-[130px]">
                        {t.sellerAgentName.split(' (')[0]}
                      </td>
                      <td className="py-2 px-2 text-right text-[#0B1C30]">{t.quantity}</td>
                      <td className="py-2 px-2 text-right text-[#0B1C30]">${t.price.toFixed(2)}</td>
                      <td className="py-2 px-2 text-right font-semibold text-[#0B1C30]">
                        ${t.totalValue.toFixed(2)}
                      </td>
                      <td className="py-2 px-2 text-right text-[#5B5E6D]">${t.fee.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Order Validation & Audit Ledger */}
      <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
        <h3 className="text-sm font-semibold text-[#0B1C30] mb-3">
          Exchange Order Validation & Status Ledger
        </h3>
        <div className="overflow-x-auto max-h-[240px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#C4C5D7] bg-[#E5EEFF]/70 text-[#434655]">
                <th className="py-2 px-2 font-semibold">Order ID</th>
                <th className="py-2 px-2 font-semibold">Tick</th>
                <th className="py-2 px-2 font-semibold">Agent</th>
                <th className="py-2 px-2 font-semibold">Symbol</th>
                <th className="py-2 px-2 font-semibold">Side / Type</th>
                <th className="py-2 px-2 font-semibold text-right">Filled / Qty</th>
                <th className="py-2 px-2 font-semibold text-right">Price</th>
                <th className="py-2 px-2 font-semibold">Status</th>
                <th className="py-2 px-2 font-semibold">Validation / Execution Rationale</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EEFF] font-mono tabular-nums">
              {recentOrders.slice(0, 25).map((o) => (
                <tr key={o.id} className="hover:bg-[#EFF4FF]">
                  <td className="py-2 px-2 text-[#5B5E6D]">{o.id}</td>
                  <td className="py-2 px-2 text-[#5B5E6D]">#{o.tick}</td>
                  <td className="py-2 px-2 font-sans text-[#0B1C30]">
                    {o.agentName.split(' (')[0]}
                  </td>
                  <td className="py-2 px-2 font-semibold text-[#0B1C30]">{o.symbol}</td>
                  <td
                    className={`py-2 px-2 font-semibold ${
                      o.side === 'BUY' ? 'text-[#006C4A]' : 'text-[#BF0715]'
                    }`}
                  >
                    {o.side} {o.type}
                  </td>
                  <td className="py-2 px-2 text-right text-[#434655]">
                    {o.filledQuantity}/{o.quantity}
                  </td>
                  <td className="py-2 px-2 text-right text-[#0B1C30]">${o.price.toFixed(2)}</td>
                  <td
                    className={`py-2 px-2 font-semibold ${
                      o.status === 'FILLED'
                        ? 'text-[#006C4A]'
                        : o.status === 'REJECTED'
                        ? 'text-[#BF0715]'
                        : 'text-[#92400E]'
                    }`}
                  >
                    {o.status}
                  </td>
                  <td className="py-2 px-2 font-sans text-[#434655]">{o.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 6. REINFORCEMENT LEARNING LAB (Q-LEARNING & DEEP Q-NETWORK)
// ============================================================================
export const ReinforcementLearningLabView: React.FC<{
  companies: Company[];
  trainingHistory: RLTrainingEpisode[];
  qTableTopStates: QTableEntry[];
  dqnReplayBufferSize: number;
  onTrainRL: (payload: {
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
  }) => Promise<void>;
}> = ({ companies, trainingHistory, qTableTopStates, dqnReplayBufferSize, onTrainRL }) => {
  const [algorithm, setAlgorithm] = useState<'Q_LEARNING' | 'DQN'>('Q_LEARNING');
  const [symbol, setSymbol] = useState<string>(companies[0]?.symbol || 'NVTX');
  const [episodes, setEpisodes] = useState<number>(20);
  const [learningRate, setLearningRate] = useState<number>(0.15);
  const [discountFactor, setDiscountFactor] = useState<number>(0.95);
  const [initialEpsilon, setInitialEpsilon] = useState<number>(0.35);
  const [epsilonDecay, setEpsilonDecay] = useState<number>(0.93);
  const [riskPenaltyWeight, setRiskPenaltyWeight] = useState<number>(0.4);
  const [drawdownPenaltyWeight, setDrawdownPenaltyWeight] = useState<number>(0.6);
  const [isTraining, setIsTraining] = useState<boolean>(false);

  const filteredEpisodes = trainingHistory.filter((e) => e.algorithm === algorithm);

  const handleRunTraining = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsTraining(true);
    try {
      await onTrainRL({
        algorithm,
        symbol,
        episodes,
        learningRate,
        discountFactor,
        initialEpsilon,
        epsilonDecay,
        rewardParams: {
          pnlWeight: 100.0,
          transactionCostPenalty: 1.5,
          riskPenaltyWeight,
          turnoverPenalty: 0.08,
          drawdownPenaltyWeight,
        },
      });
    } finally {
      setIsTraining(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Training Configuration & Risk-Aware Reward Shaping Deck */}
        <div className="lg:col-span-4 p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)] space-y-4">
          <div>
            <h2 className="font-headline text-xl font-bold text-[#0B1C30] tracking-tight">
              Reinforcement Learning & DQN Training Lab
            </h2>
            <p className="text-xs text-[#434655]">
              Train Tabular Q-Learning or Deep Q-Network (7-D State Vector, Experience Replay & Target Network) with shaped risk-aware rewards
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setAlgorithm('Q_LEARNING');
                setLearningRate(0.15);
              }}
              className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                algorithm === 'Q_LEARNING'
                  ? 'bg-[#DCE1FF] text-[#001551] border-[#0037B0]/50'
                  : 'bg-[#F8F9FF] text-[#434655] border-[#C4C5D7] hover:bg-[#EFF4FF]'
              }`}
            >
              Tabular Q-Learning
            </button>
            <button
              type="button"
              onClick={() => {
                setAlgorithm('DQN');
                setLearningRate(0.008);
              }}
              className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                algorithm === 'DQN'
                  ? 'bg-[#EADDFF] text-[#25005A] border-[#5700C0]/50'
                  : 'bg-[#F8F9FF] text-[#434655] border-[#C4C5D7] hover:bg-[#EFF4FF]'
              }`}
            >
              Deep Q-Network (DQN)
            </button>
          </div>

          <form onSubmit={handleRunTraining} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="rl-symbol" className="block text-[#434655] font-semibold mb-1">
                  Target Asset
                </label>
                <select
                  id="rl-symbol"
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-2.5 py-1.5 font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
                >
                  {companies.map((c) => (
                    <option key={c.symbol} value={c.symbol}>
                      {c.symbol} — {c.sector}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="rl-episodes" className="block text-[#434655] font-semibold mb-1">
                  Training Episodes: {episodes}
                </label>
                <input
                  id="rl-episodes"
                  type="range"
                  min={5}
                  max={50}
                  value={episodes}
                  onChange={(e) => setEpisodes(Number(e.target.value))}
                  className="w-full accent-[#0037B0]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[#434655] font-medium mb-1">
                  Learning Rate (α): {learningRate}
                </label>
                <input
                  type="range"
                  min={algorithm === 'Q_LEARNING' ? 0.02 : 0.001}
                  max={algorithm === 'Q_LEARNING' ? 0.5 : 0.03}
                  step={algorithm === 'Q_LEARNING' ? 0.01 : 0.001}
                  value={learningRate}
                  onChange={(e) => setLearningRate(Number(e.target.value))}
                  className="w-full accent-[#0037B0]"
                />
              </div>
              <div>
                <label className="block text-[#434655] font-medium mb-1">
                  Discount Factor (γ): {discountFactor}
                </label>
                <input
                  type="range"
                  min={0.8}
                  max={0.99}
                  step={0.01}
                  value={discountFactor}
                  onChange={(e) => setDiscountFactor(Number(e.target.value))}
                  className="w-full accent-[#0037B0]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[#434655] font-medium mb-1">
                  Initial Exploration (ε): {initialEpsilon}
                </label>
                <input
                  type="range"
                  min={0.05}
                  max={0.9}
                  step={0.05}
                  value={initialEpsilon}
                  onChange={(e) => setInitialEpsilon(Number(e.target.value))}
                  className="w-full accent-[#0037B0]"
                />
              </div>
              <div>
                <label className="block text-[#434655] font-medium mb-1">
                  ε Decay Rate: {epsilonDecay}
                </label>
                <input
                  type="range"
                  min={0.85}
                  max={0.99}
                  step={0.01}
                  value={epsilonDecay}
                  onChange={(e) => setEpsilonDecay(Number(e.target.value))}
                  className="w-full accent-[#0037B0]"
                />
              </div>
            </div>

            {/* Reward Shaping Weights */}
            <div className="p-3 bg-[#F8F9FF] border border-[#C4C5D7] rounded-lg space-y-2">
              <div className="font-semibold text-[#0B1C30]">
                Risk-Aware Reward Shaping Function R(s, a, s')
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#5B5E6D] mb-1">
                    Volatility Risk Penalty: {riskPenaltyWeight}
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.1}
                    value={riskPenaltyWeight}
                    onChange={(e) => setRiskPenaltyWeight(Number(e.target.value))}
                    className="w-full accent-[#0037B0]"
                  />
                </div>
                <div>
                  <label className="block text-[#5B5E6D] mb-1">
                    Drawdown Penalty: {drawdownPenaltyWeight}
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={2.0}
                    step={0.1}
                    value={drawdownPenaltyWeight}
                    onChange={(e) => setDrawdownPenaltyWeight(Number(e.target.value))}
                    className="w-full accent-[#0037B0]"
                  />
                </div>
              </div>
              <div className="text-[11px] font-mono text-[#434655]">
                R = 100·ΔV - 1.5·Fee - {riskPenaltyWeight}·(Alloc·σ) - 0.08·Turnover -{' '}
                {drawdownPenaltyWeight}·Drawdown
              </div>
            </div>

            <button
              type="submit"
              disabled={isTraining}
              className="w-full py-2.5 px-4 bg-[#0037B0] hover:bg-[#002987] disabled:opacity-50 text-white font-semibold rounded-lg transition-colors shadow-xs"
            >
              {isTraining
                ? `Training ${algorithm} Policy...`
                : `Train ${algorithm === 'Q_LEARNING' ? 'Q-Learning' : 'Deep Q-Network'} (${episodes} Episodes)`}
            </button>
          </form>

          <div className="p-3 bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg text-xs font-mono space-y-1">
            <div className="flex justify-between">
              <span className="text-[#5B5E6D]">Visited Q-Table States:</span>
              <span className="text-[#0037B0] font-semibold">{qTableTopStates.length} states</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5B5E6D]">DQN Experience Replay Buffer:</span>
              <span className="text-[#006C4A] font-semibold">
                {dqnReplayBufferSize} / 1500 transitions
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5B5E6D]">DQN Architecture:</span>
              <span className="text-[#5700C0] font-semibold">7-D → 16 LeakyReLU → 3 Q</span>
            </div>
          </div>
        </div>

        {/* Learning Curves: Reward per Episode, Portfolio Value, Exploration Decay & Q-Table */}
        <div className="lg:col-span-8 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
              <h3 className="text-sm font-semibold text-[#0B1C30] mb-1">
                Episode Reward & Cumulative Learning Curve
              </h3>
              <p className="text-xs text-[#434655] mb-3">
                Shaped risk-aware reward trajectory over {filteredEpisodes.length} episodes
              </p>
              <MultiLineChart
                height={200}
                series={[
                  {
                    key: 'ep-reward',
                    label: 'Episode Reward',
                    color: '#0037B0',
                    values: filteredEpisodes.map((e) => e.totalReward),
                  },
                  {
                    key: 'cum-reward',
                    label: 'Cumulative Reward (÷5)',
                    color: '#006C4A',
                    values: filteredEpisodes.map((e) => Number((e.cumulativeReward / 5).toFixed(2))),
                  },
                ]}
                labels={filteredEpisodes.map((e) => `Ep ${e.episode}`)}
              />
            </div>

            <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
              <h3 className="text-sm font-semibold text-[#0B1C30] mb-1">
                Final Portfolio Value Over Training ($)
              </h3>
              <p className="text-xs text-[#434655] mb-3">
                Terminal episode equity achieved by learned policy
              </p>
              <MultiLineChart
                height={200}
                yPrefix="$"
                series={[
                  {
                    key: 'ep-val',
                    label: 'Terminal Portfolio Value',
                    color: '#006C4A',
                    values: filteredEpisodes.map((e) => e.finalPortfolioValue),
                  },
                ]}
                labels={filteredEpisodes.map((e) => `Ep ${e.episode}`)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
              <h3 className="text-sm font-semibold text-[#0B1C30] mb-1">
                Epsilon-Greedy Exploration Decay & Trading Frequency
              </h3>
              <p className="text-xs text-[#434655] mb-3">
                Transition from exploration to greedy policy exploitation
              </p>
              <MultiLineChart
                height={190}
                series={[
                  {
                    key: 'eps',
                    label: 'Exploration Rate (ε × 100%)',
                    color: '#D97706',
                    values: filteredEpisodes.map((e) => Number((e.epsilon * 100).toFixed(1))),
                  },
                  {
                    key: 'trades',
                    label: 'Trades Executed / Episode',
                    color: '#5700C0',
                    values: filteredEpisodes.map((e) => e.tradesCount),
                  },
                ]}
                labels={filteredEpisodes.map((e) => `Ep ${e.episode}`)}
              />
            </div>

            <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
              <h3 className="text-sm font-semibold text-[#0B1C30] mb-2">
                Learned Bellman Q-Table Policy Matrix (Top Visited MDP States)
              </h3>
              <div className="overflow-x-auto max-h-[195px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-[#C4C5D7] bg-[#E5EEFF]/70 text-[#434655]">
                      <th className="py-1.5 px-1.5 font-semibold">MDP State Representation</th>
                      <th className="py-1.5 px-1.5 text-right font-semibold">Q(BUY)</th>
                      <th className="py-1.5 px-1.5 text-right font-semibold">Q(SELL)</th>
                      <th className="py-1.5 px-1.5 text-right font-semibold">Q(HOLD)</th>
                      <th className="py-1.5 px-1.5 text-right font-semibold">Policy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5EEFF] font-mono tabular-nums">
                    {qTableTopStates.map((row) => {
                      const best =
                        row.buyQ >= row.sellQ && row.buyQ >= row.holdQ
                          ? 'BUY'
                          : row.sellQ >= row.buyQ && row.sellQ >= row.holdQ
                          ? 'SELL'
                          : 'HOLD';
                      return (
                        <tr key={row.stateKey} className="hover:bg-[#EFF4FF]">
                          <td className="py-1.5 px-1.5 text-[10px] text-[#434655] leading-tight">
                            {row.stateLabel}
                          </td>
                          <td className="py-1.5 px-1.5 text-right font-semibold text-[#006C4A]">
                            {row.buyQ.toFixed(2)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right font-semibold text-[#BF0715]">
                            {row.sellQ.toFixed(2)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right text-[#5B5E6D]">
                            {row.holdQ.toFixed(2)}
                          </td>
                          <td className="py-1.5 px-1.5 text-right font-bold text-[#0037B0]">
                            {best}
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
      </div>
    </div>
  );
};

// ============================================================================
// 7. GENETIC STRATEGY LAB VIEW
// ============================================================================
export const GeneticStrategyLabView: React.FC<{
  companies: Company[];
  geneticHistory: GeneticGenerationSummary[];
  onEvolveGenetic: (payload: {
    symbol: string;
    populationSize: number;
    generations: number;
    mutationRate: number;
    elitismCount: number;
  }) => Promise<void>;
}> = ({ companies, geneticHistory, onEvolveGenetic }) => {
  const [symbol, setSymbol] = useState<string>(companies[0]?.symbol || 'NVTX');
  const [populationSize, setPopulationSize] = useState<number>(16);
  const [generations, setGenerations] = useState<number>(12);
  const [mutationRate, setMutationRate] = useState<number>(0.25);
  const [elitismCount, setElitismCount] = useState<number>(2);
  const [isEvolving, setIsEvolving] = useState<boolean>(false);

  const latestGen = geneticHistory[geneticHistory.length - 1];
  const bestChrom: GeneticChromosome | undefined = latestGen?.bestChromosome;

  const handleRunEvolution = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsEvolving(true);
    try {
      await onEvolveGenetic({
        symbol,
        populationSize,
        generations,
        mutationRate,
        elitismCount,
      });
    } finally {
      setIsEvolving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Evolutionary Hyperparameters Deck */}
        <div className="lg:col-span-4 p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)] space-y-4">
          <div>
            <h2 className="font-headline text-xl font-bold text-[#0B1C30] tracking-tight">
              Genetic Algorithm Strategy Optimizer
            </h2>
            <p className="text-xs text-[#434655]">
              Evolves multi-indicator chromosomes via Tournament Selection, Uniform Crossover, Gaussian Mutation, and Elitism using chronological Train (65%) and Validation (35%) splits
            </p>
          </div>

          <form onSubmit={handleRunEvolution} className="space-y-3 text-xs">
            <div>
              <label htmlFor="ga-symbol" className="block text-[#434655] font-semibold mb-1">
                Target Historical Dataset
              </label>
              <select
                id="ga-symbol"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className="w-full bg-[#EFF4FF] border border-[#C4C5D7] rounded-lg px-3 py-2 font-mono text-[#0B1C30] focus:outline-none focus:border-[#0037B0]"
              >
                {companies.map((c) => (
                  <option key={c.symbol} value={c.symbol}>
                    {c.symbol} — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[#434655] font-medium mb-1">
                  Population Size: {populationSize}
                </label>
                <input
                  type="range"
                  min={8}
                  max={32}
                  step={2}
                  value={populationSize}
                  onChange={(e) => setPopulationSize(Number(e.target.value))}
                  className="w-full accent-[#5700C0]"
                />
              </div>
              <div>
                <label className="block text-[#434655] font-medium mb-1">
                  Generations: {generations}
                </label>
                <input
                  type="range"
                  min={4}
                  max={30}
                  value={generations}
                  onChange={(e) => setGenerations(Number(e.target.value))}
                  className="w-full accent-[#5700C0]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[#434655] font-medium mb-1">
                  Mutation Rate: {(mutationRate * 100).toFixed(0)}%
                </label>
                <input
                  type="range"
                  min={0.05}
                  max={0.6}
                  step={0.05}
                  value={mutationRate}
                  onChange={(e) => setMutationRate(Number(e.target.value))}
                  className="w-full accent-[#5700C0]"
                />
              </div>
              <div>
                <label className="block text-[#434655] font-medium mb-1">
                  Elite Survivors: {elitismCount}
                </label>
                <input
                  type="range"
                  min={1}
                  max={6}
                  value={elitismCount}
                  onChange={(e) => setElitismCount(Number(e.target.value))}
                  className="w-full accent-[#5700C0]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isEvolving}
              className="w-full py-2.5 px-4 bg-[#5700C0] hover:bg-[#46009B] disabled:opacity-50 text-white font-semibold rounded-lg transition-colors shadow-xs"
            >
              {isEvolving
                ? 'Evolving Strategy Generations...'
                : `Evolve ${generations} Generations (${populationSize} Chromosomes)`}
            </button>
          </form>

          {bestChrom && (
            <div className="p-3.5 bg-[#EADDFF]/50 border border-[#5700C0]/30 rounded-lg space-y-2 text-xs">
              <div className="font-semibold text-[#25005A]">
                Best Evolved Strategy Chromosome ({bestChrom.id})
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-[11px]">
                <div>
                  <span className="text-[#5B5E6D]">Short / Long MA:</span>{' '}
                  <span className="text-[#0B1C30] font-semibold">
                    {bestChrom.shortMaPeriod} / {bestChrom.longMaPeriod}d
                  </span>
                </div>
                <div>
                  <span className="text-[#5B5E6D]">RSI Period:</span>{' '}
                  <span className="text-[#0B1C30] font-semibold">{bestChrom.rsiPeriod}d</span>
                </div>
                <div>
                  <span className="text-[#5B5E6D]">RSI Buy / Sell:</span>{' '}
                  <span className="text-[#0B1C30] font-semibold">
                    ≤{bestChrom.rsiBuyThreshold} / ≥{bestChrom.rsiSellThreshold}
                  </span>
                </div>
                <div>
                  <span className="text-[#5B5E6D]">Momentum Thresh:</span>{' '}
                  <span className="text-[#0B1C30] font-semibold">
                    {bestChrom.momentumThresholdPct}%
                  </span>
                </div>
                <div>
                  <span className="text-[#5B5E6D]">Stop-Loss / TP:</span>{' '}
                  <span className="text-[#0B1C30] font-semibold">
                    -{bestChrom.stopLossPct}% / +{bestChrom.takeProfitPct}%
                  </span>
                </div>
                <div>
                  <span className="text-[#5B5E6D]">Position Size:</span>{' '}
                  <span className="text-[#0B1C30] font-semibold">{bestChrom.positionSizePct}%</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Fitness Evolution Chart & Population Comparison Table */}
        <div className="lg:col-span-8 space-y-5">
          <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
            <h3 className="text-sm font-semibold text-[#0B1C30] mb-1">
              Fitness Evolution Curve Across Generations (Risk-Adjusted Sharpe & Drawdown Fitness)
            </h3>
            <p className="text-xs text-[#434655] mb-3">
              Comparing In-Sample Best Fitness, Population Average Fitness, and Out-of-Sample Validation Fitness
            </p>
            <MultiLineChart
              height={230}
              series={[
                {
                  key: 'best-train',
                  label: 'Best Train Fitness',
                  color: '#006C4A',
                  values: geneticHistory.map((g) => g.bestTrainFitness),
                },
                {
                  key: 'avg-train',
                  label: 'Avg Population Fitness',
                  color: '#0037B0',
                  values: geneticHistory.map((g) => g.avgTrainFitness),
                },
                {
                  key: 'val-fit',
                  label: 'Out-of-Sample Validation Fitness',
                  color: '#D97706',
                  values: geneticHistory.map((g) => g.bestValidationFitness),
                },
              ]}
              labels={geneticHistory.map((g) => `Gen #${g.generation}`)}
            />
          </div>

          <div className="p-5 bg-white border border-[#C4C5D7] rounded-lg shadow-[0_1px_2px_rgba(11,28,48,0.03)]">
            <h3 className="text-sm font-semibold text-[#0B1C30] mb-3">
              Generation #{latestGen?.generation || 1} Population Chromosome Comparison
            </h3>
            <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#C4C5D7] bg-[#E5EEFF]/70 text-[#434655]">
                    <th className="py-2 px-2 font-semibold">Chromosome</th>
                    <th className="py-2 px-2 text-right font-semibold">MA (S/L)</th>
                    <th className="py-2 px-2 text-right font-semibold">RSI (B/S)</th>
                    <th className="py-2 px-2 text-right font-semibold">Stop / Pos%</th>
                    <th className="py-2 px-2 text-right font-semibold">Train Fitness</th>
                    <th className="py-2 px-2 text-right font-semibold">Val Fitness</th>
                    <th className="py-2 px-2 text-right font-semibold">Train Return</th>
                    <th className="py-2 px-2 text-right font-semibold">Val Return</th>
                    <th className="py-2 px-2 text-right font-semibold">Sharpe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EEFF] font-mono tabular-nums">
                  {(latestGen?.population || []).map((c, idx) => (
                    <tr
                      key={c.id}
                      className={idx === 0 ? 'bg-[#E6F7F0]/80' : 'hover:bg-[#EFF4FF]'}
                    >
                      <td className="py-2 px-2 font-semibold text-[#0B1C30]">
                        {c.id} {idx === 0 ? '★' : ''}
                      </td>
                      <td className="py-2 px-2 text-right text-[#434655]">
                        {c.shortMaPeriod}/{c.longMaPeriod}
                      </td>
                      <td className="py-2 px-2 text-right text-[#434655]">
                        {c.rsiBuyThreshold}/{c.rsiSellThreshold}
                      </td>
                      <td className="py-2 px-2 text-right text-[#434655]">
                        -{c.stopLossPct}% / {c.positionSizePct}%
                      </td>
                      <td className="py-2 px-2 text-right font-semibold text-[#006C4A]">
                        {c.trainFitness.toFixed(2)}
                      </td>
                      <td className="py-2 px-2 text-right font-semibold text-[#92400E]">
                        {c.validationFitness.toFixed(2)}
                      </td>
                      <td className="py-2 px-2 text-right text-[#0B1C30]">
                        {c.trainReturnPct >= 0 ? '+' : ''}
                        {c.trainReturnPct.toFixed(2)}%
                      </td>
                      <td className="py-2 px-2 text-right text-[#0B1C30]">
                        {c.valReturnPct >= 0 ? '+' : ''}
                        {c.valReturnPct.toFixed(2)}%
                      </td>
                      <td className="py-2 px-2 text-right font-semibold text-[#0037B0]">
                        {c.trainSharpe.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
