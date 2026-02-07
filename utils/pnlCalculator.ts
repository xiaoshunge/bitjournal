import { TradeSide } from '../types';

/**
 * Calculate unrealized PnL for an open position
 * LONG: (currentPrice - entryPrice) * quantity * contractSize
 * SHORT: (entryPrice - currentPrice) * quantity * contractSize
 */
export function calculateUnrealizedPnL(
  currentPrice: number,
  entryPrice: number,
  quantity: number,
  contractSize: number,
  side: TradeSide
): number {
  if (quantity === 0 || contractSize === 0) {
    return 0;
  }

  const priceDiff = side === TradeSide.LONG
    ? currentPrice - entryPrice
    : entryPrice - currentPrice;

  return Number((priceDiff * quantity * contractSize).toFixed(2));
}

/**
 * Get price direction based on 24h change
 */
export function getPriceDirection(change24h: number | undefined): 'up' | 'down' | 'neutral' {
  if (change24h === undefined || change24h === 0) {
    return 'neutral';
  }
  return change24h > 0 ? 'up' : 'down';
}
