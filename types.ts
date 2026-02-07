
export enum TradeSide {
  LONG = 'LONG',
  SHORT = 'SHORT'
}

export enum TradeStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED'
}

export type ActionType = 'OPEN' | 'ADD' | 'REDUCE' | 'CLOSE';

export interface TradeAction {
  id: string;
  type: ActionType;
  price: number; // Price of this specific action
  quantity: number; // Quantity involved in this action
  timestamp: number;
  fee: number;
  feeType?: 'maker' | 'taker';
  pnl?: number; // Realized PnL for REDUCE/CLOSE actions
  notes?: string;
  
  // Batch / Tranche Management
  relatedActionId?: string; // Points to the OPEN/ADD action this reduces
  remainingQuantity?: number; // For OPEN/ADD: How much of this specific batch is still open
}

export interface Trade {
  id: string;
  status: TradeStatus;
  pair: string;
  side: TradeSide;
  leverage: number;
  
  // Current State (Headlines)
  margin: number; 
  entryPrice: number; // Current Weighted Average Entry Price of REMAINING positions
  quantity: number; // Current Open Quantity
  contractSize: number; 
  
  openTimestamp: number;
  closeTimestamp?: number;
  
  // Project Management - History of all moves
  history: TradeAction[]; 

  // Aggregated Totals
  totalFees: number; // Sum of all fees
  realizedPnL: number; // PnL cached from REDUCE/CLOSE actions
  
  // Qualitative data
  notes: string; // Main strategy notes
}



// Real-time Price Data
export interface PriceData {
  symbol: string;
  price: number;
  change24h?: number;
  changePercent24h?: number;
  lastUpdated: number;
}

export interface PriceState {
  data: Record<string, PriceData>;
  loading: boolean;
  error: string | null;
}
