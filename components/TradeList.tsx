import React, { useState } from 'react';
import { Trade, TradeSide, TradeStatus, PriceData } from '../types';
import { ArrowUpRight, ArrowDownRight, Trash2, ChevronDown, ChevronUp, TrendingUp, Flag, Clock, Loader2, Activity } from 'lucide-react';
import { calculateUnrealizedPnL, getPriceDirection } from '../utils/pnlCalculator';
import { AnimatedNumber, AnimatedPrice } from './AnimatedNumber';

interface TradeListProps {
  trades: Trade[];
  onCloseTrade: (trade: Trade, batchId?: string) => void;
  onAddPosition: (trade: Trade) => void;
  onDeleteTrade: (id: string) => void;
  onUpdateTrade: (trade: Trade) => void;
  onDeleteAction: (tradeId: string, actionId: string) => void;
  prices?: Record<string, PriceData>;
  pricesLoading?: boolean;
  nextRefreshIn?: number;
}

export const TradeList: React.FC<TradeListProps> = ({ trades, onCloseTrade, onAddPosition, onDeleteTrade, onDeleteAction, prices = {}, pricesLoading = false, nextRefreshIn }) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedBatches, setExpandedBatches] = useState<Set<string>>(new Set());
  const [batchFilters, setBatchFilters] = useState<Map<string, 'open' | 'closed' | 'all'>>(new Map());

  const toggleExpand = (id: string) => {
    setExpandedId(expandedId === id ? null : id);
  };

  const toggleBatchExpand = (batchId: string) => {
    setExpandedBatches(prev => {
      const newSet = new Set(prev);
      if (newSet.has(batchId)) {
        newSet.delete(batchId);
      } else {
        newSet.add(batchId);
      }
      return newSet;
    });
  };

  const getBatchFilter = (tradeId: string): 'open' | 'closed' | 'all' => {
    return batchFilters.get(tradeId) || 'open';
  };

  const setBatchFilter = (tradeId: string, filter: 'open' | 'closed' | 'all') => {
    setBatchFilters(prev => {
      const newMap = new Map(prev);
      newMap.set(tradeId, filter);
      return newMap;
    });
  };

  const formatDuration = (ms: number) => {
    const minutes = Math.floor(ms / 60000);
    if (minutes < 60) return `${minutes}分钟`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}小时`;
    const days = Math.floor(hours / 24);
    return `${days}天`;
  };

  const sortedTrades = [...trades].sort((a, b) => 
    (b.closeTimestamp || b.openTimestamp) - (a.closeTimestamp || a.openTimestamp)
  );

  // 渲染批次详情
  const renderBatchDetails = (trade: Trade) => {
    const batches = trade.history.filter(h => h.type === 'OPEN' || h.type === 'ADD').sort((a, b) => a.timestamp - b.timestamp);
    const currentFilter = getBatchFilter(trade.id);
    
    // 获取当前交易对的价格数据
    const symbol = getSymbol(trade.pair);
    const priceData = prices[symbol];
    const currentPrice = priceData?.price;
    const hasPrice = currentPrice !== undefined && !('error' in priceData);
    
    // 根据过滤条件筛选批次
    const filteredBatches = batches.filter(batch => {
      const isFullyClosed = batch.remainingQuantity === 0;
      if (currentFilter === 'open') return !isFullyClosed;
      if (currentFilter === 'closed') return isFullyClosed;
      return true; // 'all'
    });
    
    return (
      <div className="space-y-2.5">
        {/* 过滤按钮 */}
        <div className="flex items-center gap-2 pb-2 border-b border-white/5">
          <button
            onClick={() => setBatchFilter(trade.id, 'open')}
            className={`flex-1 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              currentFilter === 'open'
                ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                : 'bg-white/5 text-gray-500 hover:bg-white/10'
            }`}
          >
            进行中 ({batches.filter(b => b.remainingQuantity !== 0).length})
          </button>
          <button
            onClick={() => setBatchFilter(trade.id, 'closed')}
            className={`flex-1 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              currentFilter === 'closed'
                ? 'bg-gray-600/30 text-gray-300 border border-gray-600/50'
                : 'bg-white/5 text-gray-500 hover:bg-white/10'
            }`}
          >
            已完成 ({batches.filter(b => b.remainingQuantity === 0).length})
          </button>
          <button
            onClick={() => setBatchFilter(trade.id, 'all')}
            className={`flex-1 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              currentFilter === 'all'
                ? 'bg-crypto-green/20 text-crypto-green border border-crypto-green/30'
                : 'bg-white/5 text-gray-500 hover:bg-white/10'
            }`}
          >
            全部 ({batches.length})
          </button>
        </div>

        {filteredBatches.length === 0 && (
          <div className="text-center py-6 text-gray-500 text-sm">
            暂无{currentFilter === 'open' ? '进行中' : currentFilter === 'closed' ? '已完成' : ''}的批次
          </div>
        )}

        {filteredBatches.map((batch) => {
          // 使用原始索引
          const originalIdx = batches.findIndex(b => b.id === batch.id);
          const children = trade.history.filter(h => h.relatedActionId === batch.id).sort((a, b) => a.timestamp - b.timestamp);
          const isFullyClosed = batch.remainingQuantity === 0;
          const batchPnL = children.reduce((sum, c) => sum + (c.pnl || 0), 0);
          const isBatchExpanded = expandedBatches.has(batch.id);

          // 如果已全部平仓，显示简化的摘要卡片
          if (isFullyClosed && !isBatchExpanded) {
            return (
              <div 
                key={batch.id} 
                onClick={() => toggleBatchExpand(batch.id)}
                className="rounded-lg border border-white/5 bg-black/40 p-3 opacity-50 hover:opacity-70 hover:border-white/10 cursor-pointer transition-all"
              >
                {/* 移动端优化：垂直布局 */}
                <div className="flex flex-col gap-2">
                  {/* 第一行：标签和状态 */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-bold px-2 py-1 rounded-md ${batch.type === 'OPEN' ? 'bg-blue-500/15 text-blue-400/70' : 'bg-purple-500/15 text-purple-400/70'}`}>
                        {batch.type === 'OPEN' ? '初始' : `加仓#${originalIdx}`}
                      </span>
                      <span className="text-xs px-1.5 py-0.5 bg-black/40 rounded text-gray-600">
                        已平 · {children.length}笔
                      </span>
                    </div>
                    <ChevronDown size={16} className="text-gray-600 flex-shrink-0" />
                  </div>
                  
                  {/* 第二行：价格、数量和盈亏 */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-gray-400 text-sm font-bold">${Math.floor(batch.price)}</span>
                      <span className="text-xs text-gray-600">×{batch.quantity}张</span>
                    </div>
                    <span className={`text-base font-mono font-bold ${batchPnL >= 0 ? 'text-emerald-600' : 'text-red-700'}`}>
                      {batchPnL > 0 ? '+' : ''}{batchPnL.toFixed(2)}U
                    </span>
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div key={batch.id} className={`rounded-lg border overflow-hidden ${isFullyClosed ? 'border-white/5 bg-black/40 opacity-50' : 'border-white/10'}`}>
              {/* 批次头部 - 移动端优化 */}
              <div className={`p-3 ${isFullyClosed ? 'bg-black/30' : 'bg-white/5'} relative`}>
                {/* 删除按钮 - 绝对定位到右上角 */}
                <button 
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteAction(trade.id, batch.id);
                  }} 
                  className="absolute top-2 right-2 p-1.5 text-gray-500 hover:text-red-400 hover:bg-white/5 rounded-lg transition-colors z-10"
                >
                  <Trash2 size={14} />
                </button>

                <div className="flex flex-col gap-3">
                  {/* 第一行：标签和时间 */}
                  <div className="flex items-center gap-2 pr-8">
                    <span className={`text-xs font-bold px-2 py-1 rounded-md ${batch.type === 'OPEN' ? (isFullyClosed ? 'bg-blue-500/15 text-blue-400/70' : 'bg-blue-500/20 text-blue-300') : (isFullyClosed ? 'bg-purple-500/15 text-purple-400/70' : 'bg-purple-500/20 text-purple-300')}`}>
                      {batch.type === 'OPEN' ? '初始建仓' : `加仓 #${originalIdx}`}
                    </span>
                    <span className={`text-xs ${isFullyClosed ? 'text-gray-600' : 'text-gray-500'}`}>
                      {new Date(batch.timestamp).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {isFullyClosed && (
                      <span className="text-xs bg-gray-800/50 px-1.5 py-0.5 rounded text-gray-600">已平</span>
                    )}
                  </div>
                  
                  {/* 第二行：核心数据网格 */}
                  <div className={`grid ${!isFullyClosed && batch.remainingQuantity > 0 ? 'grid-cols-5' : 'grid-cols-4'} gap-2`}>
                    <div className="bg-white/5 rounded-lg p-2 border border-white/5 text-center col-span-2">
                      <span className={`text-[10px] block mb-0.5 ${isFullyClosed ? 'text-gray-600' : 'text-gray-500'}`}>价格</span>
                      <div className={`font-mono font-bold text-sm ${isFullyClosed ? 'text-gray-400' : 'text-white'}`}>${Math.floor(batch.price)}</div>
                    </div>
                    <div className="bg-white/5 rounded-lg p-2 border border-white/5 text-center">
                      <span className={`text-[10px] block mb-0.5 ${isFullyClosed ? 'text-gray-600' : 'text-gray-500'}`}>数量</span>
                      <div className={`font-mono text-sm ${isFullyClosed ? 'text-gray-400' : 'text-white'}`}>{batch.quantity}张</div>
                    </div>
                    <div className="bg-white/5 rounded-lg p-2 border border-white/5 text-center">
                      <span className={`text-[10px] block mb-0.5 ${isFullyClosed ? 'text-gray-600' : 'text-gray-500'}`}>剩余</span>
                      <div className={`font-mono font-bold text-sm ${isFullyClosed ? 'text-gray-700' : batch.remainingQuantity === 0 ? 'text-gray-600' : 'text-crypto-green'}`}>
                        {batch.remainingQuantity}张
                      </div>
                    </div>
                    {/* 未实现盈亏 - 仅对未完成批次显示 */}
                    {!isFullyClosed && batch.remainingQuantity > 0 && (
                      <div className="bg-white/5 rounded-lg p-2 border border-white/5 text-center">
                        <span className="text-[10px] block mb-0.5 text-blue-400">浮动</span>
                        {pricesLoading ? (
                          <Loader2 size={14} className="animate-spin text-gray-400 mx-auto" />
                        ) : hasPrice ? (
                          (() => {
                            const unrealizedPnL = calculateUnrealizedPnL(
                              currentPrice,
                              batch.price,
                              batch.remainingQuantity,
                              trade.contractSize,
                              trade.side
                            );
                            
                            if (isNaN(unrealizedPnL) || !isFinite(unrealizedPnL)) {
                              return <span className="text-xs text-red-400">错误</span>;
                            }
                            
                            return (
                              <AnimatedNumber 
                                value={unrealizedPnL}
                                suffix="U"
                                showSign={true}
                                decimals={0}
                                className={`font-mono text-sm font-bold ${unrealizedPnL >= 0 ? 'text-crypto-green' : 'text-crypto-red'}`}
                              />
                            );
                          })()
                        ) : (
                          <span className="text-xs text-gray-500">--</span>
                        )}
                      </div>
                    )}
                  </div>
                  
                  {/* 第三行：底部操作栏 */}
                  <div className="flex items-center justify-between mt-1">
                    <div className="text-xs text-gray-500 flex items-center gap-2">
                      {batch.fee && batch.fee > 0 && (
                        <span>手续费: <span className={`font-mono ${isFullyClosed ? 'text-gray-500' : 'text-gray-400'}`}>-${batch.fee.toFixed(2)}</span></span>
                      )}
                    </div>
                    
                    {!isFullyClosed && trade.status === TradeStatus.OPEN && (
                      <button 
                        onClick={() => onCloseTrade(trade, batch.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-orange-300 bg-orange-500/10 border border-orange-500/20 hover:bg-orange-500/20 hover:border-orange-500/30 rounded-lg transition-all active:scale-95"
                      >
                        <Flag size={12} />
                        平仓
                      </button>
                    )}
                  </div>
                </div>

                {batch.notes && (
                  <div className="mt-2.5 pt-2.5 border-t border-white/10 text-xs text-gray-400">
                    {batch.notes}
                  </div>
                )}
              </div>

              {/* 该批次的出场记录 - 可折叠 */}
              {children.length > 0 && (
                <div className={`border-t border-white/10 ${isFullyClosed ? 'bg-black/30' : 'bg-white/5'}`}>
                  <div 
                    onClick={() => toggleBatchExpand(batch.id)}
                    className="px-3 py-2.5 flex justify-between items-center cursor-pointer hover:bg-white/5 transition-colors group"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 font-medium">出场记录</span>
                      <span className="text-xs px-1.5 py-0.5 bg-black/30 rounded text-gray-500">{children.length}笔</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className={`text-sm font-mono font-bold ${batchPnL >= 0 ? 'text-crypto-green' : 'text-crypto-red'}`}>
                        {batchPnL > 0 ? '+' : ''}{batchPnL.toFixed(2)}U
                      </span>
                      {isBatchExpanded ? (
                        <ChevronUp size={16} className="text-gray-500 group-hover:text-gray-400 transition-colors" />
                      ) : (
                        <ChevronDown size={16} className="text-gray-500 group-hover:text-gray-400 transition-colors" />
                      )}
                    </div>
                  </div>
                  
                  {isBatchExpanded && (
                    <div className="divide-y divide-white/5 border-t border-white/10">
                      {children.map(child => {
                        const feeTypeLabel = child.feeType === 'maker' ? '挂单' : child.feeType === 'taker' ? '吃单' : '未记录';
                        const feeTypeClass = child.feeType === 'maker'
                          ? 'bg-blue-500/20 text-blue-300'
                          : child.feeType === 'taker'
                            ? 'bg-purple-500/20 text-purple-300'
                            : 'bg-white/5 text-gray-500';
                        
                        return (
                        <div key={child.id} className="px-3 py-2.5 hover:bg-white/5 transition-colors">
                          {/* 移动端：垂直布局 */}
                          <div className="flex flex-col gap-1.5">
                            {/* 第一行：类型和时间 */}
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${child.type === 'CLOSE' ? 'bg-red-500/20 text-red-300' : 'bg-orange-500/20 text-orange-300'}`}>
                                  {child.type === 'CLOSE' ? '全平' : '减仓'}
                                </span>
                                <span className="text-xs text-gray-600">
                                  {new Date(child.timestamp).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                </span>
                                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${feeTypeClass}`}>
                                  {feeTypeLabel}
                                </span>
                              </div>
                              <button 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteAction(trade.id, child.id);
                                }} 
                                className="p-1 text-gray-600 hover:text-red-400 transition-colors"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                            
                            {/* 第二行：价格、数量和盈亏 */}
                            <div className="flex items-center justify-between">
                              <div className="flex flex-col sm:flex-row sm:items-baseline gap-0.5 sm:gap-2">
                                <span className="text-sm font-mono text-white font-bold">${Math.floor(child.price)}</span>
                                <span className="text-xs text-gray-500">×{child.quantity}张</span>
                              </div>
                              <span className={`text-base font-mono font-bold ${(child.pnl || 0) >= 0 ? 'text-crypto-green' : 'text-crypto-red'}`}>
                                {(child.pnl || 0) >= 0 ? '+' : ''}{child.pnl?.toFixed(2)}U
                              </span>
                            </div>
                            
                            <div className="flex items-center justify-between text-[11px] text-gray-500">
                              <span>手续费</span>
                              <span className="font-mono text-gray-400">{(child.fee || 0).toFixed(2)}U</span>
                            </div>
                          </div>
                        </div>
                      )})}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* 无关联的操作 */}
        {trade.history.filter(h => (h.type === 'REDUCE' || h.type === 'CLOSE') && !h.relatedActionId).length > 0 && (
          <div className="rounded-lg border border-white/10 bg-white/5 p-3">
            <div className="text-xs text-gray-400 font-medium mb-2">其他操作</div>
            <div className="space-y-2">
              {trade.history.filter(h => (h.type === 'REDUCE' || h.type === 'CLOSE') && !h.relatedActionId).map(action => {
                const feeTypeLabel = action.feeType === 'maker' ? '挂单' : action.feeType === 'taker' ? '吃单' : '未记录';
                const feeTypeClass = action.feeType === 'maker'
                  ? 'bg-blue-500/20 text-blue-300'
                  : action.feeType === 'taker'
                    ? 'bg-purple-500/20 text-purple-300'
                    : 'bg-white/5 text-gray-500';
                
                return (
                <div key={action.id} className="flex items-center justify-between py-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-400">{action.type === 'CLOSE' ? '平仓' : '减仓'}</span>
                    <span className="text-xs font-mono text-white">${Math.floor(action.price)}</span>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${feeTypeClass}`}>
                      {feeTypeLabel}
                    </span>
                    <span className="text-[10px] text-gray-500 font-mono">费 {(action.fee || 0).toFixed(2)}U</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-mono font-bold ${(action.pnl || 0) > 0 ? 'text-crypto-green' : 'text-crypto-red'}`}>
                      {(action.pnl || 0) > 0 ? '+' : ''}{action.pnl}U
                    </span>
                    <button 
                      onClick={() => onDeleteAction(trade.id, action.id)} 
                      className="p-1 text-gray-600 hover:text-red-400 transition-colors"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              )})}
            </div>
          </div>
        )}
      </div>
    );
  };

  if (sortedTrades.length === 0) {
    return (
      <div className="text-center py-12 text-gray-500 border border-dashed border-white/10 rounded-xl">
        <p>暂无仓位记录</p>
      </div>
    );
  }

  // Helper to get symbol from pair (e.g., "ETHUSDT" -> "ETH", "ETH/USDT" -> "ETH")
  const getSymbol = (pair: string) => {
    return pair
      .replace(/\/.*$/, '')           // Remove everything after / (e.g., ETH/USDT -> ETH)
      .replace(/USDT$|USD$|BUSD$/i, '') // Remove common quote currencies
      .trim()
      .toUpperCase();
  };

  return (
    <div className="space-y-4 sm:space-y-6 pb-20">
      {sortedTrades.map((trade) => {
        const netPnL = trade.realizedPnL - trade.totalFees;
        const isProfitable = netPnL >= 0;
        const duration = trade.closeTimestamp 
          ? trade.closeTimestamp - trade.openTimestamp 
          : Date.now() - trade.openTimestamp;
        const isExpanded = expandedId === trade.id;

        // Get real-time price data
        const symbol = getSymbol(trade.pair);
        const priceData = prices[symbol];
        const currentPrice = priceData?.price;
        const hasPrice = currentPrice !== undefined && !('error' in priceData);
        
        // Calculate unrealized PnL for open positions
        // 总盈亏 = 当前持仓浮动盈亏 + 已实现盈亏（包含已平仓的收益/亏损）
        const currentUnrealizedPnL = hasPrice && trade.status === TradeStatus.OPEN && trade.quantity > 0
          ? calculateUnrealizedPnL(currentPrice, trade.entryPrice, trade.quantity, trade.contractSize, trade.side)
          : 0;
        const totalPnL = currentUnrealizedPnL + trade.realizedPnL;
        const isTotalProfitable = totalPnL >= 0;
        
        // Price direction - use changePercent24h since API provides percentage
        const priceDirection = priceData ? getPriceDirection(priceData.changePercent24h) : 'neutral';

        return (
          <div 
            key={trade.id} 
            className={`glass rounded-xl overflow-hidden transition-all duration-300 hover:shadow-glow hover:border-white/20 group ${
              trade.status === TradeStatus.CLOSED ? 'opacity-80 hover:opacity-100' : ''
            }`}
          >
            {/* 主卡片 */}
            <div className="p-4 sm:p-5">
              {/* 顶部信息 */}
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3 sm:gap-4">
                  <div className={`p-2.5 rounded-xl shadow-inner ${
                    trade.side === TradeSide.LONG 
                      ? 'bg-crypto-green/10 text-crypto-green ring-1 ring-crypto-green/20' 
                      : 'bg-crypto-red/10 text-crypto-red ring-1 ring-crypto-red/20'
                  }`}>
                    {trade.side === TradeSide.LONG ? <ArrowUpRight size={22} /> : <ArrowDownRight size={22} />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white text-lg sm:text-xl tracking-tight">{trade.pair}</span>
                      <span className="text-xs px-2 py-0.5 rounded-md bg-white/5 text-gray-400 font-mono border border-white/5">{trade.leverage}x</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      {trade.status === TradeStatus.OPEN ? (
                        <span className="text-xs px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-400 border border-blue-500/20 font-medium">进行中</span>
                      ) : (
                        <span className="text-xs px-2 py-0.5 rounded-md bg-gray-700/30 text-gray-500 border border-gray-700/30 font-medium">已结束</span>
                      )}
                      <span className="text-xs text-gray-500 flex items-center gap-1">
                        <Clock size={12}/> {formatDuration(duration)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  {trade.status === TradeStatus.OPEN && trade.quantity > 0 ? (
                    <>
                      <div className="text-xs text-gray-500 mb-0.5">总盈亏</div>
                      {pricesLoading ? (
                        <div className="flex items-center justify-end gap-1">
                          <Loader2 size={14} className="animate-spin text-gray-400" />
                        </div>
                      ) : hasPrice ? (
                        <AnimatedNumber 
                          value={totalPnL}
                          suffix="U"
                          showSign={true}
                          decimals={0}
                          className={`font-mono text-xl font-bold ${isTotalProfitable ? 'text-crypto-green' : 'text-crypto-red'}`}
                        />
                      ) : (
                        <div className="font-mono text-xl font-bold text-gray-500">--</div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="text-xs text-gray-500 mb-0.5">净利润</div>
                      <div className={`font-mono text-xl font-bold ${isProfitable ? 'text-crypto-green' : 'text-crypto-red'}`}>
                        {isProfitable ? '+' : ''}{Math.floor(netPnL)}U
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* 实时价格显示 - 仅对进行中的仓位 */}
              {trade.status === TradeStatus.OPEN && (
                <div className="grid grid-cols-3 items-center gap-2 p-2 bg-gradient-to-r from-blue-500/10 to-purple-500/10 rounded-lg mb-3 border border-white/5 text-center">
                  <span className="text-xs text-gray-400">实时价格</span>
                  {pricesLoading ? (
                    <div className="flex items-center justify-center">
                      <Loader2 size={12} className="animate-spin text-gray-400" />
                    </div>
                  ) : hasPrice ? (
                    <div className="flex items-center justify-center gap-1">
                      <AnimatedPrice value={currentPrice} className="font-mono font-bold text-white text-sm" />
                      {priceData.changePercent24h !== undefined && (
                        <span className={`text-xs font-mono ${priceDirection === 'up' ? 'text-crypto-green' : priceDirection === 'down' ? 'text-crypto-red' : 'text-gray-400'}`}>
                          {priceDirection === 'up' ? '↑' : priceDirection === 'down' ? '↓' : ''}
                          {priceData.changePercent24h > 0 ? '+' : ''}{priceData.changePercent24h?.toFixed(2)}%
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="font-mono text-gray-500">--</span>
                  )}
                  
                  {nextRefreshIn !== undefined && nextRefreshIn > 0 ? (
                    <div className="flex items-center justify-center gap-1 text-[10px] text-gray-400">
                      <Activity size={10} className="text-blue-400 animate-pulse" />
                      <span className="font-mono">{nextRefreshIn}s</span>
                    </div>
                  ) : (
                    <div />
                  )}
                </div>
              )}

              {/* 统计 */}
              <div className="grid grid-cols-4 gap-2 p-3 bg-black/20 rounded-xl mb-4 text-center border border-white/5">
                <div>
                  <p className="text-[10px] text-gray-500 mb-1 uppercase tracking-wider">均价</p>
                  <p className="font-mono text-white text-sm font-bold">{trade.quantity > 0 ? `$${Math.floor(trade.entryPrice)}` : '-'}</p>
                </div>
                <div>
                  <p className="text-[10px] text-gray-500 mb-1 uppercase tracking-wider">持仓</p>
                  <p className="font-mono text-white text-sm font-bold">{trade.quantity}张</p>
                </div>
                <div>
                  <p className="text-[10px] text-gray-500 mb-1 uppercase tracking-wider">手续费</p>
                  <p className="font-mono text-gray-400 text-sm">${trade.totalFees.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-gray-500 mb-1 uppercase tracking-wider">{trade.status === TradeStatus.OPEN ? '已实现' : '净利润'}</p>
                  <p className={`font-mono text-sm font-bold ${netPnL >= 0 ? 'text-crypto-green' : 'text-crypto-red'}`}>
                    {netPnL >= 0 ? '+' : ''}{netPnL.toFixed(2)}
                  </p>
                </div>
              </div>

              {/* 按钮 */}
              <div className="flex items-center gap-3">
                <button 
                  onClick={() => toggleExpand(trade.id)}
                  className={`flex-1 text-sm flex items-center justify-center gap-1.5 py-3 rounded-xl font-medium transition-all duration-200 ${isExpanded ? 'bg-white/10 text-white shadow-inner' : 'bg-white/5 text-gray-400 hover:bg-white/10 hover:text-gray-300'}`}
                >
                  {isExpanded ? <ChevronUp size={16}/> : <ChevronDown size={16}/>}
                  {isExpanded ? '收起' : '详情'}
                </button>
                {trade.status === TradeStatus.OPEN && (
                  <React.Fragment>
                    <button 
                      onClick={() => onAddPosition(trade)}
                      className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-xl text-sm font-bold bg-blue-500/10 text-blue-400 border border-blue-500/20 hover:bg-blue-500/20 hover:border-blue-500/30 transition-all duration-200 active:scale-[0.98]"
                    >
                      <TrendingUp size={16} /> 加仓
                    </button>
                    <button 
                      onClick={() => onCloseTrade(trade)}
                      className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-xl text-sm font-bold bg-orange-500/10 text-orange-400 border border-orange-500/20 hover:bg-orange-500/20 hover:border-orange-500/30 transition-all duration-200 active:scale-[0.98]"
                    >
                      <Flag size={16} /> 平仓
                    </button>
                  </React.Fragment>
                )}
                <button 
                  onClick={() => onDeleteTrade(trade.id)} 
                  className="p-3 text-gray-500 hover:text-red-500 hover:bg-red-500/10 rounded-xl transition-all duration-200"
                >
                  <Trash2 size={18} />
                </button>
              </div>
            </div>

            {/* 详情区域 - 优化布局 */}
            {isExpanded && (
              <div className="border-t border-white/5 bg-gradient-to-b from-black/30 to-black/20 p-4">
                <div className="flex items-center gap-2 mb-3 pb-2 border-b border-white/5">
                  <Clock size={14} className="text-blue-400" />
                  <span className="text-sm font-medium text-gray-300">操作记录</span>
                  <span className="text-xs text-gray-500">（按批次分组）</span>
                </div>
                {renderBatchDetails(trade)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
