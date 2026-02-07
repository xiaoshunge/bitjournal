
import React, { useState, useEffect, useMemo } from 'react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, CartesianGrid } from 'recharts';
import { Wallet, TrendingUp, Activity, Percent, Plus, History, LayoutDashboard, ArrowUp, ArrowUpRight, ArrowDownRight, Loader2 } from 'lucide-react';
import { TradeForm, FormMode, TradeFormData } from './components/TradeForm';
import { TradeList } from './components/TradeList';
import { StatsCard } from './components/StatsCard';
import { ConfirmModal } from './components/ConfirmModal';
import { Trade, TradeStatus, TradeSide, TradeAction } from './types';
import { usePrices, extractSymbolsFromTrades } from './hooks/usePrices';

// 兼容移动端的 UUID 生成函数（crypto.randomUUID 在非 HTTPS 环境下不可用）
const generateUUID = (): string => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    try {
      return crypto.randomUUID();
    } catch {
      // fallback
    }
  }
  // Fallback: 使用 Math.random 生成 UUID v4
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
};

// 动态获取 API 地址，支持移动端和生产环境
const getApiBase = () => {
  const host = window.location.hostname;
  const protocol = window.location.protocol;
  
  console.log('Environment check:', {
    isProd: import.meta.env.PROD,
    host,
    protocol
  });
  
  // 生产环境使用相同域名的 /api 路径（通过 nginx 反向代理）
  // 开发环境使用 4000 端口
  if (import.meta.env.PROD) {
    return '/api';
  }
  // 开发环境
  if (host === 'localhost' || host === '127.0.0.1') {
    return 'http://localhost:4000/api';
  }
  return `http://${host}:4000/api`;
};

const API_BASE = getApiBase();
console.log('Final API_BASE:', API_BASE);

export default function App() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<FormMode>('NEW');
  const [activeTrade, setActiveTrade] = useState<Trade | null>(null);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'journal'>('journal');
  
  // New State: Pre-selected batch for closing
  const [initialBatchId, setInitialBatchId] = useState<string | undefined>(undefined);

  // Delete Confirmation State
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteActionMeta, setDeleteActionMeta] = useState<{tradeId: string, actionId: string} | null>(null);

  // Back to top button state
  const [showBackToTop, setShowBackToTop] = useState(false);

  // Trade filter state: 'all' | 'open' | 'closed', default to 'open'
  const [tradeFilter, setTradeFilter] = useState<'all' | 'open' | 'closed'>('open');

  // Loading state
  const [isLoading, setIsLoading] = useState(true);

  // Extract unique symbols from open trades for price fetching
  const priceSymbols = useMemo(() => {
    return extractSymbolsFromTrades(trades);
  }, [trades]);

  // Fetch real-time prices - 60秒刷新一次以节省API调用
  const { prices, isLoading: pricesLoading, nextRefreshIn } = usePrices({
    symbols: priceSymbols,
    refreshInterval: 60000, // 60 seconds - 减少API调用频率
    enabled: activeTab === 'journal' && priceSymbols.length > 0
  });

  // Handle scroll for back to top button
  useEffect(() => {
    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 300);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Load from DB on mount
  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      try {
        console.log('API_BASE:', API_BASE);
        console.log('Full URL:', `${API_BASE}/trades`);
        const res = await fetch(`${API_BASE}/trades`);
        const storedTrades = await res.json();
        const migrated = storedTrades.map((t: Trade) => {
          if (!t.history) return t;
          const newHistory = t.history.map((h: TradeAction) => {
            if ((h.type === 'OPEN' || h.type === 'ADD') && h.remainingQuantity === undefined) {
              return { ...h, remainingQuantity: t.status === 'CLOSED' ? 0 : h.quantity };
            }
            return h;
          });
          return { ...t, history: newHistory };
        });
        setTrades(migrated);
      } catch (error) {
        console.error('加载数据失败:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadData();
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing in input/textarea
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      
      // N - New trade
      if (e.key === 'n' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        openNewTradeForm();
      }
      // 1 - Open trades filter
      if (e.key === '1') {
        setTradeFilter('open');
        setActiveTab('journal');
      }
      // 2 - Closed trades filter
      if (e.key === '2') {
        setTradeFilter('closed');
        setActiveTab('journal');
      }
      // 3 - All trades filter
      if (e.key === '3') {
        setTradeFilter('all');
        setActiveTab('journal');
      }
      // D - Dashboard
      if (e.key === 'd' && !e.ctrlKey && !e.metaKey) {
        setActiveTab('dashboard');
      }
      // J - Journal
      if (e.key === 'j' && !e.ctrlKey && !e.metaKey) {
        setActiveTab('journal');
      }
      // Escape - Close form
      if (e.key === 'Escape') {
        setIsFormOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const openNewTradeForm = () => {
    setFormMode('NEW');
    setActiveTrade(null);
    setInitialBatchId(undefined);
    setIsFormOpen(true);
  };

  const openCloseTradeModal = (trade: Trade, batchId?: string) => {
    setFormMode('CLOSE');
    setActiveTrade(trade);
    setInitialBatchId(batchId);
    setIsFormOpen(true);
  };

  const openAddPositionModal = (trade: Trade) => {
    setFormMode('ADD');
    setActiveTrade(trade);
    setInitialBatchId(undefined);
    setIsFormOpen(true);
  };

  // --- CORE LOGIC: RECALCULATE STATE FROM HISTORY ---
  const recalculateTradeState = (trade: Trade, modifiedHistory: TradeAction[]): Trade => {
    // 1. Sort History by timestamp
    const sortedHistory = [...modifiedHistory].sort((a, b) => a.timestamp - b.timestamp);

    // 2. Reset State Variables
    let currentQuantity = 0;
    let totalMargin = 0; 
    let totalFees = 0;
    let realizedPnL = 0;
    
    // Step A: Reset Batch Availabilities
    const batches = new Map<string, TradeAction>(); 
    
    sortedHistory.forEach(action => {
        if (action.type === 'OPEN' || action.type === 'ADD') {
            batches.set(action.id, { ...action, remainingQuantity: action.quantity });
            totalFees += action.fee || 0;
            const val = action.quantity * action.price * trade.contractSize;
            totalMargin += val / trade.leverage;
        } else {
            totalFees += action.fee || 0;
        }
    });

    // Step B: Re-apply Reductions
    sortedHistory.forEach(action => {
        if ((action.type === 'REDUCE' || action.type === 'CLOSE') && action.relatedActionId) {
            const batch = batches.get(action.relatedActionId);
            if (batch) {
                const newRem = Math.max(0, (batch.remainingQuantity || 0) - action.quantity);
                
                const priceDiff = trade.side === TradeSide.LONG 
                    ? action.price - batch.price 
                    : batch.price - action.price;
                const valueClosed = action.quantity * trade.contractSize;
                const calculatedPnL = priceDiff * valueClosed;
                
                action.pnl = Number(calculatedPnL.toFixed(2));
                realizedPnL += (action.pnl - (action.fee || 0)); 

                batches.set(action.relatedActionId, { ...batch, remainingQuantity: newRem });
            }
        }
    });

    // Step C: Re-aggregate Final Metrics
    let sumWeightedPrice = 0;
    let sumQty = 0;

    const finalHistory = sortedHistory.map(action => {
        if (batches.has(action.id)) {
            return batches.get(action.id)!;
        }
        return action;
    });

    batches.forEach(batch => {
        if ((batch.remainingQuantity || 0) > 0) {
            sumQty += batch.remainingQuantity!;
            sumWeightedPrice += batch.price * batch.remainingQuantity!;
        }
    });

    currentQuantity = sumQty;
    const newEntryPrice = currentQuantity > 0 ? sumWeightedPrice / currentQuantity : 0;
    
    const totalRealized = finalHistory
        .filter(h => h.type === 'REDUCE' || h.type === 'CLOSE')
        .reduce((sum, h) => sum + (h.pnl || 0), 0);

    const newStatus = currentQuantity <= 0 ? TradeStatus.CLOSED : TradeStatus.OPEN;

    return {
        ...trade,
        status: newStatus,
        entryPrice: Number(newEntryPrice.toFixed(4)),
        quantity: currentQuantity,
        margin: trade.margin, 
        realizedPnL: totalRealized,
        totalFees: totalFees,
        history: finalHistory,
        closeTimestamp: newStatus === TradeStatus.CLOSED ? Date.now() : undefined
    };
  };

  const handleDeleteAction = (tradeId: string, actionId: string) => {
      setDeleteActionMeta({ tradeId, actionId });
  };

  const confirmDeleteAction = async () => {
      if (!deleteActionMeta) return;
      const { tradeId, actionId } = deleteActionMeta;
      let target = trades.find(t => t.id === tradeId);
      if (!target) return;
      const newHistory = target.history.filter(h => h.id !== actionId);
      const updated = newHistory.length === 0
        ? { ...target, history: [], quantity: 0, status: TradeStatus.CLOSED as TradeStatus, realizedPnL: 0, totalFees: 0, entryPrice: 0 }
        : recalculateTradeState(target, newHistory);
      await fetch(`${API_BASE}/trades/${tradeId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updated) });
      setTrades(prev => prev.map(t => t.id === tradeId ? updated : t));
      setDeleteActionMeta(null);
  };


  const handleFormSubmit = async (formData: TradeFormData, mode: FormMode, originalTradeId?: string) => {
    const now = Date.now();

    if (mode === 'NEW') {
      const initialAction: TradeAction = {
        id: generateUUID(),
        type: 'OPEN',
        price: formData.entryPrice!,
        quantity: formData.quantity!,
        remainingQuantity: formData.quantity!, 
        timestamp: now,
        fee: formData.entryFee || 0,
        feeType: formData.feeType,
        notes: formData.notes
      };

      const newTrade: Trade = {
        id: generateUUID(),
        status: TradeStatus.OPEN,
        pair: formData.pair!,
        side: formData.side!,
        leverage: formData.leverage!,
        contractSize: formData.contractSize!,
        entryPrice: formData.entryPrice!,
        quantity: formData.quantity!,
        margin: formData.margin!,
        openTimestamp: now,
        history: [initialAction],
        totalFees: formData.entryFee || 0,
        realizedPnL: 0,
        notes: formData.notes || ''
      };
      
      const res = await fetch(`${API_BASE}/trades`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newTrade) });
      const saved: Trade = await res.json();
      setTrades(prev => [saved, ...prev]);
    } else if (mode === 'ADD' && originalTradeId) {
      const targetTrade = trades.find(t => t.id === originalTradeId);
      if (targetTrade) {
        const action: TradeAction = {
            id: generateUUID(),
            type: 'ADD',
            price: formData.entryPrice || 0,
            quantity: formData.quantity || 0,
            remainingQuantity: formData.quantity || 0,
            timestamp: now,
            fee: formData.entryFee || 0,
            feeType: formData.feeType,
            notes: formData.notes
        };
        const updated = recalculateTradeState(targetTrade, [...targetTrade.history, action]);
        const res = await fetch(`${API_BASE}/trades/${targetTrade.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updated) });
        const saved: Trade = await res.json();
        setTrades(prev => prev.map(t => t.id === originalTradeId ? saved : t));
      }
    } else if (mode === 'CLOSE' && originalTradeId) {
      const targetTrade = trades.find(t => t.id === originalTradeId);
      if (targetTrade) {
        const exitPrice = formData.exitPrice || 0;
        const closeFee = formData.fees || 0;
        const targetActionId = formData.targetActionId;
        const inputQtyToClose = formData.quantity || 0;
        const actionsToAdd: TradeAction[] = [];
        
        const createReduceAction = (batchId: string, qty: number, fee: number): TradeAction => ({
          id: generateUUID(),
          type: 'REDUCE', 
          price: exitPrice,
          quantity: qty,
          timestamp: now,
          fee: fee,
          feeType: formData.feeType,
          relatedActionId: batchId,
          notes: formData.exitNotes
        });
        
        if (targetActionId) {
          actionsToAdd.push(createReduceAction(targetActionId, inputQtyToClose, closeFee));
        } else {
          const openBatches = targetTrade.history
            .filter(h => (h.type === 'OPEN' || h.type === 'ADD') && (h.remainingQuantity || 0) > 0)
            .sort((a,b) => a.timestamp - b.timestamp);
          
          let qtyLeft = inputQtyToClose;
          
          for (const batch of openBatches) {
            if (qtyLeft <= 0) break;
            const available = batch.remainingQuantity || 0;
            const take = Math.min(available, qtyLeft);
            const isLastChunk = (qtyLeft - take) <= 0;
            actionsToAdd.push(createReduceAction(batch.id, take, isLastChunk ? closeFee : 0));
            qtyLeft -= take;
          }
        }

        const updated = recalculateTradeState(targetTrade, [...targetTrade.history, ...actionsToAdd]);
        const res = await fetch(`${API_BASE}/trades/${targetTrade.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updated) });
        const saved: Trade = await res.json();
        setTrades(prev => prev.map(t => t.id === originalTradeId ? saved : t));
      }
    }
  };

  const handleDeleteRequest = (id: string) => {
    setDeleteId(id);
  };

  const confirmDeleteTrade = async () => {
    if (deleteId) {
      await fetch(`${API_BASE}/trades/${deleteId}`, { method: 'DELETE' });
      setTrades(prev => prev.filter(t => t.id !== deleteId));
      setDeleteId(null);
    }
  };

  // Stats Calculation based on HISTORY
  const stats = useMemo(() => {
    let wins = 0;
    let losses = 0;
    let totalTrades = 0; 
    let totalPnL = 0;
    let grossProfit = 0;
    let grossLoss = 0;
    let totalFees = 0;
    let bestTrade = -Infinity;
    let worstTrade = Infinity;
    let openLongs = 0;
    let openShorts = 0;

    trades.forEach(t => {
      const netPnL = t.realizedPnL - t.totalFees;
      totalFees += t.totalFees;
      
      if (t.status === TradeStatus.CLOSED) {
        totalTrades++;
        if (netPnL > 0) {
          wins++;
          grossProfit += netPnL;
        } else {
          losses++;
          grossLoss += netPnL;
        }
      }
      
      if (t.status === TradeStatus.OPEN) {
        if (t.side === TradeSide.LONG) openLongs++;
        else openShorts++;
      }

      totalPnL += netPnL; 
      
      if (netPnL > bestTrade) bestTrade = netPnL;
      if (netPnL < worstTrade) worstTrade = netPnL;
    });

    if (bestTrade === -Infinity) bestTrade = 0;
    if (worstTrade === Infinity) worstTrade = 0;

    const profitFactor = Math.abs(grossLoss) > 0 ? (grossProfit / Math.abs(grossLoss)).toFixed(2) : '∞';
    const avgWin = wins > 0 ? (grossProfit / wins).toFixed(2) : '0.00';
    const avgLoss = losses > 0 ? (grossLoss / losses).toFixed(2) : '0.00';

    return {
      totalTrades,
      winRate: totalTrades > 0 ? ((wins / totalTrades) * 100).toFixed(1) : '0.0',
      totalPnL: totalPnL.toFixed(2),
      bestTrade: bestTrade.toFixed(2),
      worstTrade: worstTrade.toFixed(2),
      openPositions: trades.filter(t => t.status === TradeStatus.OPEN).length,
      grossProfit: grossProfit.toFixed(2),
      grossLoss: grossLoss.toFixed(2),
      totalFees: totalFees.toFixed(2),
      profitFactor,
      avgWin,
      avgLoss,
      openLongs,
      openShorts,
      wins,
      losses
    };
  }, [trades]);

  const chartData = useMemo(() => {
    const actionsWithPnL: { time: number; pnl: number; name: string }[] = [];
    
    trades.forEach(t => {
      t.history.forEach(action => {
        const pnl = action.pnl || 0;
        const fee = action.fee || 0;
        const netEffect = pnl - fee;
        
        if (netEffect !== 0) {
          actionsWithPnL.push({
            time: action.timestamp,
            pnl: netEffect,
            name: t.pair
          });
        }
      });
    });

    actionsWithPnL.sort((a, b) => a.time - b.time);

    let cumulative = 0;
    return actionsWithPnL.map((item) => {
      cumulative += item.pnl;
      return {
        date: new Date(item.time).toLocaleDateString('zh-CN'),
        pnl: Number(cumulative.toFixed(2)),
        actionPnl: item.pnl
      };
    });
  }, [trades]);

  // Helper function for formatting duration
  const formatDuration = (ms: number) => {
    const minutes = Math.floor(ms / 60000);
    if (minutes < 60) return `${minutes}分钟`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}小时`;
    const days = Math.floor(hours / 24);
    return `${days}天`;
  };

  return (
    <div className="min-h-screen text-gray-200 pb-20">
      {/* Navigation */}
      <nav className="sticky top-0 z-40 glass border-b-0 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 sm:h-20">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-crypto-green to-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-500/20 ring-1 ring-white/10">
                <Wallet className="text-white w-5 h-5" />
              </div>
              <span className="font-bold text-xl sm:text-2xl tracking-tight text-white bg-clip-text text-transparent bg-gradient-to-r from-white to-gray-400">BitJournal</span>
            </div>
            
            <div className="flex bg-gray-950/50 p-1.5 rounded-xl border border-white/5 backdrop-blur-sm">
               <button 
                onClick={() => setActiveTab('journal')}
                className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                  activeTab === 'journal' 
                    ? 'bg-gray-800 text-white shadow-md' 
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
               >
                 <History size={16} className="sm:w-4 sm:h-4" />
                 <span className="hidden sm:inline">日志</span>
               </button>
               <button 
                onClick={() => setActiveTab('dashboard')}
                className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                  activeTab === 'dashboard' 
                    ? 'bg-gray-800 text-white shadow-md' 
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
               >
                 <LayoutDashboard size={16} className="sm:w-4 sm:h-4" />
                 <span className="hidden sm:inline">报表</span>
               </button>
            </div>
            
            <button 
              onClick={openNewTradeForm}
              className="ml-4 bg-gradient-to-r from-crypto-green to-emerald-500 hover:from-emerald-400 hover:to-crypto-green text-white px-4 sm:px-6 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 shadow-lg shadow-emerald-500/20 transition-all duration-200 hover:scale-105 active:scale-95"
            >
              <Plus size={18} />
              <span className="hidden sm:inline">建仓</span>
            </button>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* Loading State */}
        {isLoading && (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-crypto-green" />
            <span className="ml-3 text-gray-400">加载数据中...</span>
          </div>
        )}

        {!isLoading && (
          <>
        {/* Top Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 mb-4">
          <StatsCard 
            title="累计净利润" 
            value={`$${stats.totalPnL}`} 
            icon={<TrendingUp className="w-4 h-4 sm:w-5 sm:h-5" />} 
            trend={Number(stats.totalPnL) >= 0 ? 'up' : 'down'} 
          />
          <StatsCard 
            title="胜率" 
            value={`${stats.winRate}%`} 
            icon={<Percent className="w-4 h-4 sm:w-5 sm:h-5" />} 
            subValue={`${stats.totalTrades}个已结束`}
          />
          <StatsCard 
            title="持仓中" 
            value={stats.openPositions} 
            icon={<Activity className="w-4 h-4 sm:w-5 sm:h-5" />} 
          />
          <StatsCard 
            title="最佳盈利" 
            value={`+$${stats.bestTrade}`} 
            icon={<ArrowUp className="w-4 h-4 sm:w-5 sm:h-5" />} 
            trend="up"
          />
        </div>

        {activeTab === 'dashboard' ? (
          <div className="space-y-6 animate-in fade-in duration-500">
            <div className="glass rounded-xl p-6 shadow-lg">
              <div className="flex items-center justify-between mb-4 sm:mb-6">
                <h2 className="text-base sm:text-lg font-bold text-white">净利润增长曲线</h2>
                <div className="text-xs sm:text-sm text-gray-400">
                  累计: <span className={`font-mono font-bold ${Number(stats.totalPnL) >= 0 ? 'text-crypto-green' : 'text-crypto-red'}`}>
                    {Number(stats.totalPnL) >= 0 ? '+' : ''}{stats.totalPnL}U
                  </span>
                </div>
              </div>
              <div className="h-[250px] sm:h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <defs>
                      <linearGradient id="colorPnL" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10B981" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#10B981" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                    <XAxis 
                      dataKey="date" 
                      stroke="#6B7280" 
                      fontSize={11} 
                      tickLine={false}
                      axisLine={false}
                      interval="preserveStartEnd"
                    />
                    <YAxis 
                      stroke="#6B7280" 
                      fontSize={11} 
                      tickFormatter={(val) => `${val}`}
                      width={40}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: 'rgba(0, 0, 0, 0.8)', 
                        borderColor: 'rgba(255, 255, 255, 0.1)', 
                        color: '#F3F4F6',
                        borderRadius: '12px',
                        backdropFilter: 'blur(8px)',
                        boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.5)'
                      }}
                      itemStyle={{ color: '#10B981', fontWeight: 'bold' }}
                      formatter={(value: number) => [`$${value.toFixed(2)}`, '累计净利润']}
                      labelFormatter={() => ''}
                      cursor={{ stroke: 'rgba(255, 255, 255, 0.1)', strokeWidth: 1, strokeDasharray: '3 3' }}
                    />
                    <ReferenceLine y={0} stroke="rgba(255, 255, 255, 0.1)" strokeDasharray="3 3" />
                    <Area 
                      type="monotone" 
                      dataKey="pnl" 
                      stroke="#10B981" 
                      strokeWidth={3}
                      fillOpacity={1} 
                      fill="url(#colorPnL)" 
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* 盈亏分布 */}
            <div className="glass rounded-xl p-4 sm:p-6 shadow-lg">
              <h2 className="text-base sm:text-lg font-bold text-white mb-4 flex items-center gap-2">
                <LayoutDashboard size={18} className="text-crypto-accent" />
                盈亏分布
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div className="bg-black/20 rounded-xl p-3 sm:p-4 border border-white/5 backdrop-blur-sm hover:bg-white/5 transition-colors">
                  <div className="text-xs sm:text-sm text-gray-400 mb-1">最佳盈利</div>
                  <div className="text-lg sm:text-xl font-bold font-mono text-crypto-green shadow-green-500/10 drop-shadow-sm">
                    +{stats.bestTrade}U
                  </div>
                </div>
                <div className="bg-black/20 rounded-xl p-3 sm:p-4 border border-white/5 backdrop-blur-sm hover:bg-white/5 transition-colors">
                  <div className="text-xs sm:text-sm text-gray-400 mb-1">最大亏损</div>
                  <div className="text-lg sm:text-xl font-bold font-mono text-crypto-red shadow-red-500/10 drop-shadow-sm">
                    {stats.worstTrade}U
                  </div>
                </div>
                <div className="bg-black/20 rounded-xl p-3 sm:p-4 border border-white/5 backdrop-blur-sm hover:bg-white/5 transition-colors">
                  <div className="text-xs sm:text-sm text-gray-400 mb-1">平均盈利</div>
                  <div className="text-lg sm:text-xl font-bold font-mono text-white">
                    {stats.totalTrades > 0 ? (Number(stats.totalPnL) / stats.totalTrades).toFixed(2) : '0.00'}U
                  </div>
                </div>
                <div className="bg-black/20 rounded-xl p-3 sm:p-4 border border-white/5 backdrop-blur-sm hover:bg-white/5 transition-colors">
                  <div className="text-xs sm:text-sm text-gray-400 mb-1">盈亏比</div>
                  <div className="text-lg sm:text-xl font-bold font-mono text-white">
                    {stats.worstTrade !== '0.00' 
                      ? (Math.abs(Number(stats.bestTrade)) / Math.abs(Number(stats.worstTrade))).toFixed(2)
                      : '0.00'}
                  </div>
                </div>
              </div>
            </div>

            {/* 交易表现 */}
            <div className="glass rounded-xl p-4 sm:p-6 shadow-lg">
              <h2 className="text-base sm:text-lg font-bold text-white mb-4 flex items-center gap-2">
                <Activity size={18} className="text-blue-400" />
                交易表现
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div className="bg-black/20 rounded-xl p-3 sm:p-4 border border-white/5 backdrop-blur-sm hover:bg-white/5 transition-colors">
                  <div className="text-xs sm:text-sm text-gray-400 mb-1">已结束交易</div>
                  <div className="text-lg sm:text-xl font-bold font-mono text-white">
                    {stats.totalTrades}
                  </div>
                </div>
                <div className="bg-black/20 rounded-xl p-3 sm:p-4 border border-white/5 backdrop-blur-sm hover:bg-white/5 transition-colors">
                  <div className="text-xs sm:text-sm text-gray-400 mb-1">胜率</div>
                  <div className="text-lg sm:text-xl font-bold font-mono text-crypto-green">
                    {stats.winRate}%
                  </div>
                </div>
                <div className="bg-black/20 rounded-xl p-3 sm:p-4 border border-white/5 backdrop-blur-sm hover:bg-white/5 transition-colors">
                  <div className="text-xs sm:text-sm text-gray-400 mb-1">持仓中</div>
                  <div className="text-lg sm:text-xl font-bold font-mono text-blue-400">
                    {stats.openPositions}
                  </div>
                </div>
                <div className="bg-black/20 rounded-xl p-3 sm:p-4 border border-white/5 backdrop-blur-sm hover:bg-white/5 transition-colors">
                  <div className="text-xs sm:text-sm text-gray-400 mb-1">总手续费</div>
                  <div className="text-lg sm:text-xl font-bold font-mono text-gray-400">
                    {trades.reduce((sum, t) => sum + t.totalFees, 0).toFixed(2)}U
                  </div>
                </div>
              </div>
            </div>

            {/* 最近已结束交易 */}
            {(() => {
              const closedTrades = trades
                .filter(t => t.status === TradeStatus.CLOSED)
                .sort((a, b) => (b.closeTimestamp || 0) - (a.closeTimestamp || 0))
                .slice(0, 5);
              
              return closedTrades.length > 0 ? (
                <div className="glass rounded-xl p-4 sm:p-6 shadow-lg">
                  <h2 className="text-base sm:text-lg font-bold text-white mb-4 flex items-center gap-2">
                    <History size={18} className="text-gray-400" />
                    最近已结束交易
                  </h2>
                  <div className="space-y-2">
                    {closedTrades.map((trade) => {
                      const netPnL = trade.realizedPnL - trade.totalFees;
                      const duration = trade.closeTimestamp && trade.openTimestamp 
                        ? formatDuration(trade.closeTimestamp - trade.openTimestamp)
                        : '-';
                      
                      return (
                        <div 
                          key={trade.id}
                          className="bg-black/20 rounded-xl p-3 flex items-center justify-between border border-white/5 hover:bg-white/5 transition-all duration-200 group"
                        >
                          <div className="flex items-center gap-3">
                            <div className={`p-2 rounded-lg ${trade.side === TradeSide.LONG ? 'bg-crypto-green/20' : 'bg-crypto-red/20'}`}>
                              {trade.side === TradeSide.LONG ? (
                                <ArrowUpRight className="w-4 h-4 text-crypto-green" />
                              ) : (
                                <ArrowDownRight className="w-4 h-4 text-crypto-red" />
                              )}
                            </div>
                            <div>
                              <div className="font-bold text-sm sm:text-base text-white">{trade.pair}</div>
                              <div className="text-xs text-gray-500">{duration}</div>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className={`font-bold font-mono text-sm sm:text-base ${netPnL >= 0 ? 'text-crypto-green' : 'text-crypto-red'}`}>
                              {netPnL >= 0 ? '+' : ''}{netPnL.toFixed(2)}U
                            </div>
                            <div className="text-xs text-gray-500">
                              {trade.closeTimestamp ? new Date(trade.closeTimestamp).toLocaleDateString('zh-CN') : '-'}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null;
            })()}
          </div>
        ) : (
          <div className="animate-in fade-in duration-500">
             {/* Trade Filter Tabs */}
             <div className="flex flex-wrap items-center gap-2 mb-4 sm:mb-6 p-1">
               <button
                 onClick={() => setTradeFilter('open')}
                 className={`flex-1 sm:flex-none px-3 sm:px-5 py-2 rounded-xl text-sm sm:text-base font-bold transition-all duration-300 whitespace-nowrap ${
                   tradeFilter === 'open' 
                     ? 'bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-lg shadow-blue-900/20 ring-1 ring-white/20' 
                     : 'bg-black/20 text-gray-400 hover:bg-white/5 border border-white/5'
                 }`}
               >
                 进行中 ({trades.filter(t => t.status === TradeStatus.OPEN).length})
               </button>
               <button
                 onClick={() => setTradeFilter('closed')}
                 className={`flex-1 sm:flex-none px-3 sm:px-5 py-2 rounded-xl text-sm sm:text-base font-bold transition-all duration-300 whitespace-nowrap ${
                   tradeFilter === 'closed' 
                     ? 'bg-gradient-to-r from-gray-700 to-gray-600 text-white shadow-lg shadow-gray-900/20 ring-1 ring-white/20' 
                     : 'bg-black/20 text-gray-400 hover:bg-white/5 border border-white/5'
                 }`}
               >
                 已结束 ({trades.filter(t => t.status === TradeStatus.CLOSED).length})
               </button>
               <button
                 onClick={() => setTradeFilter('all')}
                 className={`flex-1 sm:flex-none px-3 sm:px-5 py-2 rounded-xl text-sm sm:text-base font-bold transition-all duration-300 whitespace-nowrap ${
                   tradeFilter === 'all' 
                     ? 'bg-gradient-to-r from-crypto-green to-emerald-600 text-black shadow-lg shadow-green-900/20 ring-1 ring-white/20' 
                     : 'bg-black/20 text-gray-400 hover:bg-white/5 border border-white/5'
                 }`}
               >
                 全部 ({trades.length})
               </button>
             </div>

             <TradeList 
                trades={trades.filter(t => {
                  if (tradeFilter === 'all') return true;
                  if (tradeFilter === 'open') return t.status === TradeStatus.OPEN;
                  return t.status === TradeStatus.CLOSED;
                })} 
                onCloseTrade={openCloseTradeModal} 
                onAddPosition={openAddPositionModal}
                onDeleteTrade={handleDeleteRequest}
                onUpdateTrade={(updated) => setTrades(prev => prev.map(t => t.id === updated.id ? updated : t))}
                onDeleteAction={handleDeleteAction}
                prices={prices}
                pricesLoading={pricesLoading}
                nextRefreshIn={nextRefreshIn}
             />
          </div>
        )}
          </>
        )}
      </main>

      <TradeForm 
        isOpen={isFormOpen} 
        onClose={() => setIsFormOpen(false)} 
        onSubmit={handleFormSubmit}
        activeTrade={activeTrade}
        initialMode={formMode}
        initialBatchId={initialBatchId}
      />

      <ConfirmModal 
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={confirmDeleteTrade}
        title="删除整个项目"
        message="确定要永久删除这个仓位及其所有的历史操作记录吗？这将不可恢复。"
      />
      
      <ConfirmModal 
        isOpen={!!deleteActionMeta}
        onClose={() => setDeleteActionMeta(null)}
        onConfirm={confirmDeleteAction}
        title="删除单条操作记录"
        message="确定要删除这条操作记录吗？系统将自动回滚并重新计算该仓位的所有状态（持仓均价、盈亏等）。"
      />

      {/* Back to Top Button */}
      {showBackToTop && (
        <button
          onClick={scrollToTop}
          className="fixed bottom-6 right-6 z-50 p-3 bg-crypto-green hover:bg-emerald-400 text-black rounded-full shadow-lg transition-all hover:scale-110"
          title="回到顶部"
        >
          <ArrowUp size={20} />
        </button>
      )}

      {/* Keyboard Shortcuts Hint */}
      <div className="fixed bottom-6 left-6 z-50 hidden lg:block">
        <div className="bg-crypto-card/90 backdrop-blur-sm border border-white/10 rounded-lg px-3 py-2 text-xs text-gray-500">
          <span className="text-gray-400">快捷键:</span>
          <span className="ml-2"><kbd className="px-1.5 py-0.5 bg-white/10 rounded text-gray-300">N</kbd> 建仓</span>
          <span className="ml-2"><kbd className="px-1.5 py-0.5 bg-white/10 rounded text-gray-300">1</kbd><kbd className="px-1.5 py-0.5 bg-white/10 rounded text-gray-300 ml-0.5">2</kbd><kbd className="px-1.5 py-0.5 bg-white/10 rounded text-gray-300 ml-0.5">3</kbd> 筛选</span>
          <span className="ml-2"><kbd className="px-1.5 py-0.5 bg-white/10 rounded text-gray-300">J</kbd>/<kbd className="px-1.5 py-0.5 bg-white/10 rounded text-gray-300">D</kbd> 切换</span>
        </div>
      </div>
    </div>
  );
}
