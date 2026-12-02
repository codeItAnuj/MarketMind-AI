import {
  AgentState,
  Company,
  ExecutedTrade,
  Holding,
  Order,
  OrderType,
} from '../types/market';

export interface OrderValidationResult {
  valid: boolean;
  reason: string;
}

/**
 * Virtual Exchange & Order Book Engine.
 * Enforces strict validation:
 * 1. Sufficient cash for BUY orders (including estimated transaction fee)
 * 2. Sufficient share holdings for SELL orders (no naked shorting)
 * 3. Valid stock symbol and positive integer quantity
 * 4. Circuit breaker / limit price band restrictions
 */
export class VirtualExchange {
  private openOrders: Order[] = [];
  private orderHistory: Order[] = [];
  private executedTrades: ExecutedTrade[] = [];
  private orderCounter = 1;
  private tradeCounter = 1;

  public getOpenOrders(): Order[] {
    return [...this.openOrders];
  }

  public getOrderHistory(limit = 100): Order[] {
    return this.orderHistory.slice(-limit).reverse();
  }

  public getExecutedTrades(limit = 100): ExecutedTrade[] {
    return this.executedTrades.slice(-limit).reverse();
  }

  public reset(): void {
    this.openOrders = [];
    this.orderHistory = [];
    this.executedTrades = [];
    this.orderCounter = 1;
    this.tradeCounter = 1;
  }

  public validateOrder(
    agent: AgentState,
    company: Company | undefined,
    side: 'BUY' | 'SELL',
    type: OrderType,
    quantity: number,
    price: number,
    transactionFeePct: number,
    circuitBreakerPct: number
  ): OrderValidationResult {
    if (!company) {
      return { valid: false, reason: 'Invalid stock symbol: company not listed on exchange' };
    }
    if (!Number.isFinite(quantity) || quantity <= 0 || Math.floor(quantity) !== quantity) {
      return { valid: false, reason: 'Invalid order quantity: must be a positive integer' };
    }
    if (!Number.isFinite(price) || price <= 0) {
      return { valid: false, reason: 'Invalid order price: must be strictly positive' };
    }

    // Circuit breaker check (price deviation from previous close or current price)
    const refPrice = company.currentPrice;
    const priceDeviationPct = (Math.abs(price - refPrice) / refPrice) * 100;
    if (type === 'LIMIT' && priceDeviationPct > circuitBreakerPct) {
      return {
        valid: false,
        reason: `Trading restriction: limit price deviates ${priceDeviationPct.toFixed(1)}% (> ${circuitBreakerPct}% circuit breaker)`,
      };
    }

    if (side === 'BUY') {
      // Include reserved cash from existing open BUY orders by this agent
      const reservedCash = this.openOrders
        .filter((o) => o.agentId === agent.id && o.side === 'BUY' && o.status === 'OPEN')
        .reduce(
          (sum, o) =>
            sum + (o.quantity - o.filledQuantity) * o.price * (1 + transactionFeePct / 100),
          0
        );
      const executionPrice = type === 'MARKET' ? company.currentPrice : price;
      const requiredCash = quantity * executionPrice * (1 + transactionFeePct / 100);
      if (agent.cash - reservedCash < requiredCash) {
        return {
          valid: false,
          reason: `Insufficient cash balance: required $${requiredCash.toFixed(2)}, available $${Math.max(0, agent.cash - reservedCash).toFixed(2)}`,
        };
      }
    } else if (side === 'SELL') {
      const currentHolding = agent.holdings[company.symbol]?.quantity || 0;
      const reservedShares = this.openOrders
        .filter(
          (o) =>
            o.agentId === agent.id &&
            o.symbol === company.symbol &&
            o.side === 'SELL' &&
            o.status === 'OPEN'
        )
        .reduce((sum, o) => sum + (o.quantity - o.filledQuantity), 0);

      if (currentHolding - reservedShares < quantity) {
        return {
          valid: false,
          reason: `Insufficient share quantity for ${company.symbol}: trying to sell ${quantity}, unencumbered shares ${currentHolding - reservedShares}`,
        };
      }
    }

    return { valid: true, reason: 'Validated' };
  }

  /**
   * Submits and attempts to match an order.
   * Matches against existing resting opposite orders in the order book first (price-time priority),
   * and fills remaining MARKET or crossing LIMIT liquidity against the Exchange Designated Market Maker (DMM)
   * with realistic order-book slippage.
   */
  public submitOrder(params: {
    simulationId: string;
    agent: AgentState;
    allAgents: Map<string, AgentState>;
    company: Company | undefined;
    side: 'BUY' | 'SELL';
    type: OrderType;
    quantity: number;
    limitPrice?: number;
    reason: string;
    tick: number;
    transactionFeePct: number;
    circuitBreakerPct: number;
  }): { order: Order; trades: ExecutedTrade[]; netOrderImbalance: number } {
    const {
      simulationId,
      agent,
      allAgents,
      company,
      side,
      type,
      quantity,
      limitPrice,
      reason,
      tick,
      transactionFeePct,
      circuitBreakerPct,
    } = params;

    const now = new Date().toISOString();
    const effectivePrice =
      type === 'LIMIT' && limitPrice ? Number(limitPrice.toFixed(2)) : company?.currentPrice || 0;

    const validation = this.validateOrder(
      agent,
      company,
      side,
      type,
      quantity,
      effectivePrice,
      transactionFeePct,
      circuitBreakerPct
    );

    const order: Order = {
      id: `ORD-${String(this.orderCounter++).padStart(5, '0')}`,
      simulationId,
      agentId: agent.id,
      agentName: agent.name,
      symbol: company?.symbol || 'INVALID',
      side,
      type,
      quantity,
      filledQuantity: 0,
      price: effectivePrice,
      status: validation.valid ? 'OPEN' : 'REJECTED',
      reason: validation.valid ? reason : validation.reason,
      tick,
      timestamp: now,
    };

    if (!validation.valid || !company) {
      this.orderHistory.push(order);
      return { order, trades: [], netOrderImbalance: 0 };
    }

    const trades: ExecutedTrade[] = [];
    let netOrderImbalance = 0;

    // 1. Try matching against resting opposite orders in the Order Book
    const oppositeSide = side === 'BUY' ? 'SELL' : 'BUY';
    const matchingCandidates = this.openOrders
      .filter(
        (o) =>
          o.symbol === company.symbol &&
          o.side === oppositeSide &&
          o.status === 'OPEN' &&
          o.agentId !== agent.id &&
          (type === 'MARKET' ||
            (side === 'BUY' && o.price <= order.price) ||
            (side === 'SELL' && o.price >= order.price))
      )
      .sort((a, b) => (side === 'BUY' ? a.price - b.price : b.price - a.price));

    for (const resting of matchingCandidates) {
      if (order.filledQuantity >= order.quantity) break;
      const counterAgent = allAgents.get(resting.agentId);
      if (!counterAgent) continue;

      const remainingIncoming = order.quantity - order.filledQuantity;
      const remainingResting = resting.quantity - resting.filledQuantity;
      const matchQty = Math.min(remainingIncoming, remainingResting);
      const matchPrice = resting.price;

      const buyer = side === 'BUY' ? agent : counterAgent;
      const seller = side === 'SELL' ? agent : counterAgent;
      const feePerSide = Number(((matchQty * matchPrice * transactionFeePct) / 100).toFixed(2));

      // Verify both parties still satisfy constraints at execution time
      if (buyer.cash < matchQty * matchPrice + feePerSide) continue;
      if ((seller.holdings[company.symbol]?.quantity || 0) < matchQty) continue;

      this.settleTrade(buyer, seller, company, matchQty, matchPrice, feePerSide);

      order.filledQuantity += matchQty;
      resting.filledQuantity += matchQty;
      resting.status = resting.filledQuantity >= resting.quantity ? 'FILLED' : 'PARTIAL';

      const trade: ExecutedTrade = {
        id: `TRD-${String(this.tradeCounter++).padStart(5, '0')}`,
        simulationId,
        buyOrderId: side === 'BUY' ? order.id : resting.id,
        sellOrderId: side === 'SELL' ? order.id : resting.id,
        buyerAgentId: buyer.id,
        buyerAgentName: buyer.name,
        sellerAgentId: seller.id,
        sellerAgentName: seller.name,
        symbol: company.symbol,
        quantity: matchQty,
        price: matchPrice,
        totalValue: Number((matchQty * matchPrice).toFixed(2)),
        fee: Number((feePerSide * 2).toFixed(2)),
        tick,
        timestamp: now,
      };

      trades.push(trade);
      this.executedTrades.push(trade);
      netOrderImbalance += side === 'BUY' ? matchQty : -matchQty;
    }

    // Prune filled resting orders
    this.openOrders = this.openOrders.filter((o) => o.status === 'OPEN' || o.status === 'PARTIAL');

    // 2. If remaining quantity exists, check if fillable against Exchange Designated Liquidity Pool
    const remainingQty = order.quantity - order.filledQuantity;
    if (remainingQty > 0) {
      const canCrossSpread =
        type === 'MARKET' ||
        (side === 'BUY' && order.price >= company.currentPrice) ||
        (side === 'SELL' && order.price <= company.currentPrice);

      if (canCrossSpread) {
        // Calculate micro-slippage proportional to order size vs average volume
        const sizeRatio = remainingQty / Math.max(10000, company.volume * 0.05);
        const slippagePct = Math.min(0.004, sizeRatio * 0.01);
        const fillPrice = Number(
          (
            company.currentPrice *
            (side === 'BUY' ? 1 + slippagePct : 1 - slippagePct)
          ).toFixed(2)
        );
        const fee = Number(((remainingQty * fillPrice * transactionFeePct) / 100).toFixed(2));

        const canAfford =
          side === 'BUY'
            ? agent.cash >= remainingQty * fillPrice + fee
            : (agent.holdings[company.symbol]?.quantity || 0) >= remainingQty;

        if (canAfford) {
          if (side === 'BUY') {
            this.applyBuyToAgent(agent, company, remainingQty, fillPrice, fee);
          } else {
            this.applySellToAgent(agent, company, remainingQty, fillPrice, fee);
          }

          order.filledQuantity += remainingQty;
          order.price = fillPrice;

          const trade: ExecutedTrade = {
            id: `TRD-${String(this.tradeCounter++).padStart(5, '0')}`,
            simulationId,
            buyOrderId: side === 'BUY' ? order.id : 'DMM-LIQUIDITY',
            sellOrderId: side === 'SELL' ? order.id : 'DMM-LIQUIDITY',
            buyerAgentId: side === 'BUY' ? agent.id : 'EXCHANGE_DMM',
            buyerAgentName: side === 'BUY' ? agent.name : 'Exchange Liquidity Book',
            sellerAgentId: side === 'SELL' ? agent.id : 'EXCHANGE_DMM',
            sellerAgentName: side === 'SELL' ? agent.name : 'Exchange Liquidity Book',
            symbol: company.symbol,
            quantity: remainingQty,
            price: fillPrice,
            totalValue: Number((remainingQty * fillPrice).toFixed(2)),
            fee,
            tick,
            timestamp: now,
          };

          trades.push(trade);
          this.executedTrades.push(trade);
          netOrderImbalance += side === 'BUY' ? remainingQty : -remainingQty;
        }
      }
    }

    if (order.filledQuantity >= order.quantity) {
      order.status = 'FILLED';
    } else if (order.filledQuantity > 0) {
      order.status = 'PARTIAL';
      this.openOrders.push(order);
    } else if (type === 'LIMIT') {
      order.status = 'OPEN';
      this.openOrders.push(order);
    } else {
      order.status = 'CANCELLED';
    }

    this.orderHistory.push(order);
    return { order, trades, netOrderImbalance };
  }

  public cancelOrder(orderId: string): Order | null {
    const idx = this.openOrders.findIndex((o) => o.id === orderId);
    if (idx === -1) return null;
    const [order] = this.openOrders.splice(idx, 1);
    order.status = 'CANCELLED';
    return order;
  }

  private settleTrade(
    buyer: AgentState,
    seller: AgentState,
    company: Company,
    quantity: number,
    price: number,
    feePerSide: number
  ): void {
    this.applyBuyToAgent(buyer, company, quantity, price, feePerSide);
    this.applySellToAgent(seller, company, quantity, price, feePerSide);
  }

  private applyBuyToAgent(
    agent: AgentState,
    company: Company,
    quantity: number,
    price: number,
    fee: number
  ): void {
    const cost = quantity * price;
    agent.cash = Number((agent.cash - cost - fee).toFixed(2));
    agent.totalFeesPaid = Number((agent.totalFeesPaid + fee).toFixed(2));
    agent.totalTrades += 1;

    const existing: Holding | undefined = agent.holdings[company.symbol];
    const oldQty = existing ? existing.quantity : 0;
    const oldCost = existing ? existing.averageCost * oldQty : 0;
    const newQty = oldQty + quantity;
    const newAvgCost = (oldCost + cost) / newQty;

    agent.holdings[company.symbol] = {
      symbol: company.symbol,
      quantity: newQty,
      averageCost: Number(newAvgCost.toFixed(4)),
      currentPrice: company.currentPrice,
      marketValue: Number((newQty * company.currentPrice).toFixed(2)),
      unrealizedPnL: Number(((company.currentPrice - newAvgCost) * newQty).toFixed(2)),
      unrealizedPnLPct: Number((((company.currentPrice - newAvgCost) / newAvgCost) * 100).toFixed(2)),
      allocationPct: 0,
    };
  }

  private applySellToAgent(
    agent: AgentState,
    company: Company,
    quantity: number,
    price: number,
    fee: number
  ): void {
    const existing = agent.holdings[company.symbol];
    if (!existing || existing.quantity < quantity) {
      throw new Error(`Invariant violation: ${agent.name} cannot sell ${quantity} of ${company.symbol}`);
    }

    const proceeds = quantity * price;
    const costBasis = quantity * existing.averageCost;
    const realizedDelta = proceeds - costBasis - fee;

    agent.cash = Number((agent.cash + proceeds - fee).toFixed(2));
    agent.realizedPnL = Number((agent.realizedPnL + realizedDelta).toFixed(2));
    agent.totalFeesPaid = Number((agent.totalFeesPaid + fee).toFixed(2));
    agent.totalTrades += 1;

    if (realizedDelta > 0) {
      agent.winningTrades += 1;
    } else {
      agent.losingTrades += 1;
    }
    const closedCount = agent.winningTrades + agent.losingTrades;
    agent.winRate = closedCount > 0 ? Number(((agent.winningTrades / closedCount) * 100).toFixed(1)) : 0;

    const remainingQty = existing.quantity - quantity;
    if (remainingQty <= 0) {
      delete agent.holdings[company.symbol];
    } else {
      existing.quantity = remainingQty;
      existing.marketValue = Number((remainingQty * company.currentPrice).toFixed(2));
      existing.unrealizedPnL = Number(
        ((company.currentPrice - existing.averageCost) * remainingQty).toFixed(2)
      );
      existing.unrealizedPnLPct = Number(
        (((company.currentPrice - existing.averageCost) / existing.averageCost) * 100).toFixed(2)
      );
    }
  }
}

/**
 * Re-values an agent's portfolio holdings against current market prices
 * and updates unrealized PnL, totalValue, and allocation percentages.
 */
export function updateAgentPortfolioValuation(
  agent: AgentState,
  companiesBySymbol: Map<string, Company>
): void {
  let holdingsMarketValue = 0;
  let totalUnrealizedPnL = 0;

  for (const symbol of Object.keys(agent.holdings)) {
    const holding = agent.holdings[symbol];
    const company = companiesBySymbol.get(symbol);
    if (!company || holding.quantity <= 0) continue;

    holding.currentPrice = company.currentPrice;
    holding.marketValue = Number((holding.quantity * company.currentPrice).toFixed(2));
    holding.unrealizedPnL = Number(
      ((company.currentPrice - holding.averageCost) * holding.quantity).toFixed(2)
    );
    holding.unrealizedPnLPct =
      holding.averageCost > 0
        ? Number(
            (((company.currentPrice - holding.averageCost) / holding.averageCost) * 100).toFixed(2)
          )
        : 0;

    holdingsMarketValue += holding.marketValue;
    totalUnrealizedPnL += holding.unrealizedPnL;
  }

  agent.unrealizedPnL = Number(totalUnrealizedPnL.toFixed(2));
  agent.totalValue = Number((agent.cash + holdingsMarketValue).toFixed(2));

  for (const symbol of Object.keys(agent.holdings)) {
    const holding = agent.holdings[symbol];
    holding.allocationPct =
      agent.totalValue > 0
        ? Number(((holding.marketValue / agent.totalValue) * 100).toFixed(1))
        : 0;
  }
}
