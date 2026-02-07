
import React, { useState, useEffect } from 'react';
import { Trade, TradeSide, TradeStatus, TradeAction } from '../types';
import { X, Calculator, Zap, Layers, TrendingUp, Scale } from 'lucide-react';

export type FormMode = 'NEW' | 'ADD' | 'CLOSE';

export interface TradeFormData extends Partial<Trade> {
  entryFee?: number;
  exitPrice?: number;
  fees?: number;
  exitNotes?: string;
  targetActionId?: string; // ID of the specific batch being reduced
  feeType?: 'maker' | 'taker';
}

interface TradeFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (trade: TradeFormData, mode: FormMode, originalTradeId?: string) => void;
  activeTrade?: Trade | null; 
  initialMode?: FormMode;
  initialBatchId?: string; // New Prop: Pre-select a specific batch
}

const MAKER_FEE = 0.0002; 
const TAKER_FEE = 0.0005; 

const QUICK_PAIRS = ['BTC/USDT', 'ETH/USDT', 'SOL/USDT'];

const DEFAULT_CONTRACT_SIZES: Record<string, number> = {
  'BTC': 0.01,
  'ETH': 0.1,
  'SOL': 1.0
};

export const TradeForm: React.FC<TradeFormProps> = ({ isOpen, onClose, onSubmit, activeTrade, initialMode = 'NEW', initialBatchId }) => {
  const [mode, setMode] = useState<FormMode>('NEW');
  
  // Generic State
  const [pair, setPair] = useState('BTC/USDT');
  const [side, setSide] = useState<TradeSide>(TradeSide.LONG);
  const [leverage, setLeverage] = useState<number>(10);
  const [contractSize, setContractSize] = useState<number>(0.01);
  
  // Entry / Add State
  const [entryPrice, setEntryPrice] = useState<number>(0);
  const [quantity, setQuantity] = useState<number>(10); // Input Quantity
  const [notes, setNotes] = useState('');
  const [feeType, setFeeType] = useState<'maker' | 'taker'>('taker');
  
  // Close State
  const [exitPrice, setExitPrice] = useState<number>(0);
  const [exitNotes, setExitNotes] = useState('');
  const [selectedBatchId, setSelectedBatchId] = useState<string>('ALL');
  
  // Computed Displays
  const [calculatedMargin, setCalculatedMargin] = useState<number>(0);
  const [estimatedFee, setEstimatedFee] = useState(0);

  // Weighted Avg Preview (For Add Mode)
  const [newAvgPrice, setNewAvgPrice] = useState<number>(0);

  // Active Batches (Tranches) for Close Mode
  const [activeBatches, setActiveBatches] = useState<TradeAction[]>([]);
  const handleZeroSelect = (e: React.FocusEvent<HTMLInputElement>) => {
    if (e.currentTarget.value === '0') {
      e.currentTarget.select();
    }
  };
  const clampNumber = (value: number, min?: number, max?: number) => {
    let nextValue = value;
    if (min !== undefined) nextValue = Math.max(min, nextValue);
    if (max !== undefined) nextValue = Math.min(max, nextValue);
    return nextValue;
  };
  const adjustNumber = (current: number, delta: number, min?: number, max?: number, precision?: number) => {
    let nextValue = current + delta;
    if (precision !== undefined) {
      const factor = 10 ** precision;
      nextValue = Math.round(nextValue * factor) / factor;
    }
    return clampNumber(nextValue, min, max);
  };

  const resetForm = () => {
    setPair('BTC/USDT');
    setSide(TradeSide.LONG);
    setLeverage(10);
    setContractSize(0.01);
    
    setEntryPrice(0);
    setQuantity(10);
    setNotes('');
    setFeeType('taker');
    
    setExitPrice(0);
    setExitNotes('');
    setSelectedBatchId('ALL');
    
    setCalculatedMargin(0);
    setEstimatedFee(0);
    setNewAvgPrice(0);
  };

  useEffect(() => {
    if (isOpen && initialMode) {
      setMode(initialMode);
      resetForm();

      if (activeTrade) {
        // Pre-fill logic
        setPair(activeTrade.pair);
        setSide(activeTrade.side);
        setLeverage(activeTrade.leverage);
        setContractSize(activeTrade.contractSize || 0.01);
        
        if (initialMode === 'ADD') {
          setEntryPrice(activeTrade.entryPrice); 
          setQuantity(1);
        } else if (initialMode === 'CLOSE') {
          setEntryPrice(activeTrade.entryPrice);
          setExitPrice(activeTrade.entryPrice); 
          
          // Filter open batches
          const openBatches = activeTrade.history.filter(
            h => (h.type === 'OPEN' || h.type === 'ADD') && (h.remainingQuantity !== undefined ? h.remainingQuantity > 0 : true)
          );
          setActiveBatches(openBatches);
          
          // Handle Pre-selected Batch (Direct Close from Timeline)
          if (initialBatchId) {
            setSelectedBatchId(initialBatchId);
            const targetBatch = openBatches.find(b => b.id === initialBatchId);
            if (targetBatch) {
                setQuantity(targetBatch.remainingQuantity || 0);
            } else {
                // Fallback if batch not found (shouldn't happen)
                setQuantity(activeTrade.quantity);
                setSelectedBatchId('ALL');
            }
          } else {
            // Default to ALL
            setQuantity(activeTrade.quantity); 
            setSelectedBatchId('ALL');
          }
        }
      }
    }
  }, [isOpen, activeTrade, initialMode, initialBatchId]);

  useEffect(() => {
    if (mode === 'NEW') {
      const symbol = pair.split('/')[0];
      if (DEFAULT_CONTRACT_SIZES[symbol]) {
        setContractSize(DEFAULT_CONTRACT_SIZES[symbol]);
      }
    }
  }, [pair, mode]);

  // Handle Batch Selection Change (User Manual Selection)
  useEffect(() => {
    if (isOpen && mode === 'CLOSE' && activeTrade) {
        // Only update quantity if user explicitly changes the dropdown
        // We need to avoid overriding the initialBatchId logic in the first render
        // But since this effect runs on selectedBatchId change, it's fine.
        
        if (selectedBatchId !== 'ALL') {
            const batch = activeBatches.find(b => b.id === selectedBatchId);
            if (batch) {
                // Set quantity to the max remaining of this batch
                setQuantity(batch.remainingQuantity || 0);
            }
        } else {
             // If switching back to ALL, set to max total
             // NOTE: Check if we are just opening the form (to avoid overriding user input immediately if they type)
             // A simple heuristic: if quantity is 0 or uninitialized? 
             // Actually, better to just set it.
             setQuantity(activeTrade.quantity);
        }
    }
  }, [selectedBatchId, mode, activeTrade, isOpen]); // Removed activeBatches to avoid loop, logic is safe

  // Calculations
  useEffect(() => {
    const rate = feeType === 'maker' ? MAKER_FEE : TAKER_FEE;
    const priceToUse = mode === 'CLOSE' ? exitPrice : entryPrice;
    
    const positionValue = quantity * contractSize * priceToUse;
    const marginReq = leverage > 0 ? positionValue / leverage : 0;
    setCalculatedMargin(marginReq);

    if (mode === 'CLOSE' && activeTrade) {
        const exitFee = positionValue * rate;
        setEstimatedFee(exitFee);
    } else {
        setEstimatedFee(positionValue * rate);
    }

    if (mode === 'ADD' && activeTrade) {
      const oldQty = activeTrade.quantity;
      const oldPrice = activeTrade.entryPrice;
      const addQty = quantity;
      const addPrice = entryPrice;

      const totalQ = oldQty + addQty;
      const weightedPrice = ((oldQty * oldPrice) + (addQty * addPrice)) / totalQ;
      
      setNewAvgPrice(weightedPrice);
    }

  }, [quantity, contractSize, entryPrice, exitPrice, leverage, feeType, mode, activeTrade]);


  const handleSubmit = (e?: React.FormEvent | React.MouseEvent) => {
    if (e) e.preventDefault();
    console.log('handleSubmit called, mode:', mode);

    // 验证价格
    const priceToCheck = mode === 'CLOSE' ? exitPrice : entryPrice;
    if (!priceToCheck || priceToCheck <= 0) {
      alert('请输入有效的价格');
      return;
    }

    // 验证数量
    if (!quantity || quantity <= 0) {
      alert('请输入有效的数量');
      return;
    }

    // 平仓模式：验证平仓数量不能超过可用数量
    if (mode === 'CLOSE' && activeTrade) {
      let maxAvailableQty = 0;
      
      if (selectedBatchId === 'ALL') {
        // 全局平仓：不能超过总持仓
        maxAvailableQty = activeTrade.quantity;
      } else {
        // 特定批次平仓：不能超过该批次剩余数量
        const targetBatch = activeBatches.find(b => b.id === selectedBatchId);
        if (targetBatch) {
          maxAvailableQty = targetBatch.remainingQuantity || 0;
        }
      }
      
      if (quantity > maxAvailableQty) {
        alert(`平仓数量不能超过可用数量 ${maxAvailableQty} 张`);
        return;
      }
    }

    const tradeData: TradeFormData = {
      pair: pair.toUpperCase(),
      side,
      leverage,
      contractSize,
    };

    if (mode === 'NEW') {
      tradeData.status = TradeStatus.OPEN;
      tradeData.entryPrice = entryPrice;
      tradeData.quantity = quantity;
      tradeData.margin = Number(calculatedMargin.toFixed(2));
      tradeData.notes = notes;
      tradeData.entryFee = estimatedFee;
      tradeData.feeType = feeType;
      
      onSubmit(tradeData, 'NEW');
    } 
    else if (mode === 'ADD' && activeTrade) {
      onSubmit({
        entryPrice: entryPrice, 
        quantity: quantity,     
        margin: calculatedMargin, 
        entryFee: estimatedFee,   
        notes: notes,
        feeType
      }, 'ADD', activeTrade.id);
    }
    else if (mode === 'CLOSE' && activeTrade) {
      onSubmit({
        exitPrice,
        quantity, 
        exitNotes,
        fees: estimatedFee,
        targetActionId: selectedBatchId === 'ALL' ? undefined : selectedBatchId,
        feeType
      }, 'CLOSE', activeTrade.id);
    }

    onClose();
  };

  if (!isOpen) return null;

  const getTitle = () => {
    if (mode === 'ADD') return '加仓 (Scale In)';
    if (mode === 'CLOSE') return '减仓 / 平仓';
    return '启动新项目';
  };

  const getHeaderColor = () => {
    if (mode === 'ADD') return 'text-blue-400';
    if (mode === 'CLOSE') return 'text-orange-400';
    return 'text-crypto-green';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-md sm:p-4 transition-opacity animate-in fade-in duration-200">
      <div className="glass border border-white/10 w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[90vh] flex flex-col transform transition-all animate-in slide-in-from-bottom-10 sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-300">
        <div className="flex justify-between items-center p-5 border-b border-white/5 flex-shrink-0">
          <h2 className={`text-xl font-bold flex items-center gap-3 ${getHeaderColor()}`}>
            <div className={`p-2 rounded-lg bg-white/5 ${getHeaderColor()}`}>
              {mode === 'ADD' ? <TrendingUp size={20} /> : mode === 'CLOSE' ? <Calculator size={20}/> : <Zap size={20}/>}
            </div>
            {getTitle()}
          </h2>
          <button onClick={onClose} className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 custom-scrollbar">
          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
          
          {(mode === 'ADD' || mode === 'CLOSE') && activeTrade && (
             <div className="p-4 bg-gray-900/40 rounded-xl border border-white/5 text-sm space-y-2 backdrop-blur-sm">
                <div className="flex justify-between">
                   <span className="text-gray-500">当前项目</span>
                   <span className="text-white font-mono">{activeTrade.pair} {activeTrade.side === TradeSide.LONG ? '做多' : '做空'} x{activeTrade.leverage}</span>
                </div>
                <div className="flex justify-between">
                   <span className="text-gray-500">当前总持仓</span>
                   <span className="text-white font-mono">{activeTrade.quantity} 张</span>
                </div>
                <div className="flex justify-between">
                   <span className="text-gray-500">总持仓均价</span>
                   <span className="text-white font-mono">${activeTrade.entryPrice}</span>
                </div>
             </div>
          )}

          {mode === 'NEW' && (
            <>
              <div>
                <label className="block text-sm text-gray-400 mb-2">交易对</label>
                <div className="flex gap-2 mb-2">
                  {QUICK_PAIRS.map(p => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPair(p)}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-all duration-200 ${pair === p ? 'bg-crypto-green text-black border-crypto-green shadow-glow' : 'bg-white/5 text-gray-400 border-white/5 hover:bg-white/10 hover:border-white/20 hover:text-gray-200'}`}
                    >
                      {p.split('/')[0]}
                    </button>
                  ))}
                </div>
                <input 
                  type="text" 
                  value={pair}
                  onChange={(e) => setPair(e.target.value)}
                  className="w-full bg-black/20 backdrop-blur-sm border border-white/10 rounded-xl px-4 py-3 text-white text-base focus:border-crypto-accent focus:ring-1 focus:ring-crypto-accent/50 outline-none uppercase font-mono transition-all placeholder-gray-600"
                  placeholder="BTC/USDT"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-gray-400 mb-2">方向</label>
                  <div className="flex bg-black/40 p-1 rounded-xl border border-white/5 h-[50px]">
                    <button
                      type="button"
                      onClick={() => setSide(TradeSide.LONG)}
                      className={`flex-1 text-sm font-bold rounded-lg transition-all duration-300 flex items-center justify-center gap-1 ${side === TradeSide.LONG ? 'bg-crypto-green text-black shadow-lg shadow-green-900/20' : 'text-gray-500 hover:text-gray-300 hover:bg-white/5'}`}
                    >
                      <TrendingUp size={14} className={side === TradeSide.LONG ? 'opacity-100' : 'opacity-0 w-0'} />
                      做多
                    </button>
                    <button
                      type="button"
                      onClick={() => setSide(TradeSide.SHORT)}
                      className={`flex-1 text-sm font-bold rounded-lg transition-all duration-300 flex items-center justify-center gap-1 ${side === TradeSide.SHORT ? 'bg-crypto-red text-white shadow-lg shadow-red-900/20' : 'text-gray-500 hover:text-gray-300 hover:bg-white/5'}`}
                    >
                      <TrendingUp size={14} className={`transform rotate-180 ${side === TradeSide.SHORT ? 'opacity-100' : 'opacity-0 w-0'}`} />
                      做空
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-sm text-gray-400 mb-2">杠杆 (x)</label>
                  <div className="relative">
                    <input 
                        type="number" 
                        min="1"
                        max="125"
                        value={leverage}
                        onChange={(e) => setLeverage(Number(e.target.value))}
                        onFocus={handleZeroSelect}
                        className="w-full bg-black/20 backdrop-blur-sm border border-white/10 rounded-xl px-4 py-3 pr-16 text-white text-base focus:border-crypto-accent focus:ring-1 focus:ring-crypto-accent/50 outline-none h-[50px] transition-all font-mono"
                    />
                    <div className="absolute right-12 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none text-sm font-mono">
                        x
                    </div>
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex flex-col gap-1 sm:hidden">
                      <button
                        type="button"
                        onClick={() => setLeverage(adjustNumber(leverage, 1, 1, 125))}
                        className="w-6 h-5 rounded-md bg-white/5 text-gray-300 text-xs leading-none active:scale-95"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => setLeverage(adjustNumber(leverage, -1, 1, 125))}
                        className="w-6 h-5 rounded-md bg-white/5 text-gray-300 text-xs leading-none active:scale-95"
                      >
                        -
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Batch Selection for CLOSE mode */}
          {mode === 'CLOSE' && activeBatches.length > 0 && (
            <div className="space-y-2">
                <label className="block text-xs text-gray-400">选择操作批次 (Tranche)</label>
                <div className="space-y-2 max-h-40 overflow-y-auto pr-1 custom-scrollbar">
                    <button
                        type="button"
                        onClick={() => setSelectedBatchId('ALL')}
                        className={`w-full text-left px-3 py-3 rounded-xl border text-xs transition-all duration-200 flex justify-between items-center
                            ${selectedBatchId === 'ALL' 
                            ? 'bg-orange-500/20 border-orange-500 text-orange-300 shadow-glow-sm' 
                            : 'bg-black/20 border-white/5 text-gray-400 hover:bg-white/5 hover:border-white/20'}`}
                    >
                        <span>⚡ 全局平仓 (默认)</span>
                        <span className="opacity-50">当前总仓 {activeTrade?.quantity} 张</span>
                    </button>
                    
                    {activeBatches.map((batch, idx) => (
                        <button
                            key={batch.id}
                            type="button"
                            onClick={() => setSelectedBatchId(batch.id)}
                            className={`w-full text-left px-3 py-3 rounded-xl border text-xs transition-all duration-200 flex justify-between items-center
                                ${selectedBatchId === batch.id 
                                ? 'bg-blue-500/20 border-blue-500 text-blue-300 shadow-glow-sm' 
                                : 'bg-black/20 border-white/5 text-gray-400 hover:bg-white/5 hover:border-white/20'}`}
                        >
                            <div className="flex flex-col">
                                <span className="font-bold">{batch.type === 'OPEN' ? '初始建仓' : `加仓 #${idx}`}</span>
                                <span className="font-mono text-[10px] opacity-70">@ ${batch.price}</span>
                            </div>
                            <span className="font-mono bg-black/40 px-2 py-1 rounded-lg text-white">
                                剩 {batch.remainingQuantity} 张
                            </span>
                        </button>
                    ))}
                </div>
            </div>
          )}

          <div>
            <label className="block text-sm text-gray-400 mb-2">
               {mode === 'ADD' ? '加仓价格 ($)' : mode === 'CLOSE' ? '平仓/减仓价格 ($)' : '开仓价格 ($)'}
            </label>
            <div className="relative">
              <input 
                type="number" 
                step="0.01"
                value={mode === 'CLOSE' ? exitPrice : entryPrice}
                onChange={(e) => mode === 'CLOSE' ? setExitPrice(Number(e.target.value)) : setEntryPrice(Number(e.target.value))}
                onFocus={handleZeroSelect}
                className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-3 pr-12 text-white font-mono focus:border-crypto-accent focus:ring-1 focus:ring-crypto-accent/50 outline-none text-lg transition-all"
                placeholder="0.00"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex flex-col gap-1 sm:hidden">
                <button
                  type="button"
                  onClick={() => mode === 'CLOSE' ? setExitPrice(adjustNumber(exitPrice, 0.01, 0, undefined, 2)) : setEntryPrice(adjustNumber(entryPrice, 0.01, 0, undefined, 2))}
                  className="w-6 h-5 rounded-md bg-white/5 text-gray-300 text-xs leading-none active:scale-95"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => mode === 'CLOSE' ? setExitPrice(adjustNumber(exitPrice, -0.01, 0, undefined, 2)) : setEntryPrice(adjustNumber(entryPrice, -0.01, 0, undefined, 2))}
                  className="w-6 h-5 rounded-md bg-white/5 text-gray-300 text-xs leading-none active:scale-95"
                >
                  -
                </button>
              </div>
            </div>
            {mode === 'ADD' && (
                <div className="text-xs text-blue-400 mt-1.5 flex items-center gap-1">
                    <Scale size={11}/> 
                    <span>加仓后总均价预览: </span>
                    <span className="font-mono font-bold text-white">${newAvgPrice.toFixed(2)}</span>
                </div>
            )}
          </div>

          <div className="glass p-4 rounded-xl border border-white/5">
            <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 text-crypto-accent">
                   <Layers size={14} />
                   <span className="text-xs font-bold">
                       {mode === 'ADD' ? '加仓张数' : mode === 'CLOSE' ? '减仓张数' : '仓位大小'}
                   </span>
                </div>
                {mode === 'CLOSE' && activeTrade && quantity < (selectedBatchId === 'ALL' ? activeTrade.quantity : (activeBatches.find(b=>b.id===selectedBatchId)?.remainingQuantity || 0)) && (
                    <span className="text-[10px] text-orange-400 border border-orange-400/30 px-1.5 py-0.5 rounded">
                        {selectedBatchId === 'ALL' ? '保留' : '批次剩余'}: {(selectedBatchId === 'ALL' ? activeTrade.quantity : (activeBatches.find(b=>b.id===selectedBatchId)?.remainingQuantity || 0)) - quantity} 张
                    </span>
                )}
            </div>
            <div className="grid grid-cols-2 gap-4 mb-3">
              <div>
                <label className="block text-[10px] text-gray-500 mb-1">张数 (Conts)</label>
                <div className="relative">
                  <input 
                    type="number" 
                    min="1"
                    max={mode === 'CLOSE' && activeTrade ? (selectedBatchId === 'ALL' ? activeTrade.quantity : activeBatches.find(b=>b.id===selectedBatchId)?.remainingQuantity) : undefined}
                    value={quantity}
                    onChange={(e) => {
                      const inputValue = Number(e.target.value);
                      if (mode === 'CLOSE' && activeTrade) {
                        const maxQty = selectedBatchId === 'ALL' 
                          ? activeTrade.quantity 
                          : activeBatches.find(b=>b.id===selectedBatchId)?.remainingQuantity || 0;
                        setQuantity(Math.min(inputValue, maxQty));
                      } else {
                        setQuantity(inputValue);
                      }
                    }}
                    onFocus={handleZeroSelect}
                    className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-3 pr-12 text-white font-mono focus:border-crypto-accent focus:ring-1 focus:ring-crypto-accent/50 outline-none transition-all"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex flex-col gap-1 sm:hidden">
                    <button
                      type="button"
                      onClick={() => {
                        const maxQty = mode === 'CLOSE' && activeTrade
                          ? selectedBatchId === 'ALL'
                            ? activeTrade.quantity
                            : activeBatches.find(b=>b.id===selectedBatchId)?.remainingQuantity || 0
                          : undefined;
                        setQuantity(adjustNumber(quantity, 1, 1, maxQty));
                      }}
                      className="w-6 h-5 rounded-md bg-white/5 text-gray-300 text-xs leading-none active:scale-95"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const maxQty = mode === 'CLOSE' && activeTrade
                          ? selectedBatchId === 'ALL'
                            ? activeTrade.quantity
                            : activeBatches.find(b=>b.id===selectedBatchId)?.remainingQuantity || 0
                          : undefined;
                        setQuantity(adjustNumber(quantity, -1, 1, maxQty));
                      }}
                      className="w-6 h-5 rounded-md bg-white/5 text-gray-300 text-xs leading-none active:scale-95"
                    >
                      -
                    </button>
                  </div>
                </div>
                {mode === 'CLOSE' && activeTrade && (
                  <div className="text-[10px] text-gray-500 mt-1">
                    最多可平: <span className="font-mono text-crypto-green">
                      {selectedBatchId === 'ALL' ? activeTrade.quantity : activeBatches.find(b=>b.id===selectedBatchId)?.remainingQuantity || 0}张
                    </span>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-[10px] text-gray-500 mb-1">每张面值 ({pair.split('/')[0]})</label>
                <div className="relative">
                  <input 
                    type="number" 
                    step="0.0001"
                    disabled={mode !== 'NEW'}
                    value={contractSize}
                    onChange={(e) => setContractSize(Number(e.target.value))}
                    onFocus={handleZeroSelect}
                    className={`w-full bg-black/20 border border-white/10 rounded-xl px-4 py-3 pr-12 text-white font-mono outline-none transition-all ${mode !== 'NEW' ? 'opacity-50' : 'focus:border-crypto-accent focus:ring-1 focus:ring-crypto-accent/50'}`}
                  />
                  {mode === 'NEW' && (
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex flex-col gap-1 sm:hidden">
                      <button
                        type="button"
                        onClick={() => setContractSize(adjustNumber(contractSize, 0.0001, 0, undefined, 4))}
                        className="w-6 h-5 rounded-md bg-white/5 text-gray-300 text-xs leading-none active:scale-95"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => setContractSize(adjustNumber(contractSize, -0.0001, 0, undefined, 4))}
                        className="w-6 h-5 rounded-md bg-white/5 text-gray-300 text-xs leading-none active:scale-95"
                      >
                        -
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="flex justify-between items-center text-xs bg-black/20 p-3 rounded-xl border border-white/5">
              <span className="text-gray-400">
                  {mode === 'CLOSE' ? '释放保证金 (Est.)' : '新增保证金 (Est.)'}
              </span>
              <span className="font-mono text-white font-bold text-sm">${calculatedMargin.toFixed(2)}</span>
            </div>
          </div>

          <div className="glass p-3 rounded-xl border border-white/5">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs text-gray-400">手续费 ({mode === 'CLOSE' ? '平仓' : '开/加仓'})</span>
              <span className="text-xs font-mono text-gray-300">预估: ${estimatedFee.toFixed(2)}</span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFeeType('maker')}
                className={`flex-1 py-2 text-xs rounded-lg border transition-all duration-300 ${feeType === 'maker' ? 'bg-blue-500/20 border-blue-500 text-blue-400 shadow-glow-sm' : 'border-transparent bg-black/20 text-gray-500 hover:bg-white/5'}`}
              >
                挂单 (0.02%)
              </button>
              <button
                type="button"
                onClick={() => setFeeType('taker')}
                className={`flex-1 py-2 text-xs rounded-lg border transition-all duration-300 ${feeType === 'taker' ? 'bg-purple-500/20 border-purple-500 text-purple-400 shadow-glow-sm' : 'border-transparent bg-black/20 text-gray-500 hover:bg-white/5'}`}
              >
                吃单 (0.05%)
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-gray-400 mb-1">
                {mode === 'CLOSE' ? '操作笔记' : '操作笔记'}
            </label>
            <textarea 
              value={mode === 'CLOSE' ? exitNotes : notes}
              onChange={(e) => mode === 'CLOSE' ? setExitNotes(e.target.value) : setNotes(e.target.value)}
              className="w-full bg-black/20 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:border-crypto-accent focus:ring-1 focus:ring-crypto-accent/50 outline-none h-24 resize-none placeholder-gray-700 transition-all"
              placeholder={mode === 'ADD' ? '为什么要加仓？' : mode === 'CLOSE' ? '为什么平仓/减仓？' : '开仓理由...'}
            />
          </div>

          </form>
        </div>
        
        {/* 固定底部按钮 - 完全独立于滚动区域 */}
        <div className="flex-shrink-0 p-5 bg-black/40 backdrop-blur-md border-t border-white/10 rounded-b-2xl" style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
          <button 
            type="button"
            onPointerUp={(e) => {
              e.preventDefault();
              e.stopPropagation();
              console.log('Button pointer up - calling handleSubmit');
              handleSubmit();
            }}
            className={`w-full py-4 rounded-xl font-bold text-white text-center shadow-lg active:scale-[0.98] transition-all duration-300 hover:shadow-glow ${
              mode === 'CLOSE' 
              ? 'bg-gradient-to-r from-orange-600 to-red-600 hover:from-orange-500 hover:to-red-500' 
              : mode === 'ADD'
              ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500'
              : 'bg-gradient-to-r from-crypto-green to-emerald-600 hover:from-crypto-green/80 hover:to-emerald-500 text-black'
            }`}
          >
            {mode === 'CLOSE' ? (quantity < (activeTrade?.quantity || 0) ? (selectedBatchId !== 'ALL' ? '确认特定减仓' : '确认普通减仓') : '确认全部平仓') : mode === 'ADD' ? '确认加仓' : '确认建仓'}
          </button>
        </div>
      </div>
    </div>
  );
};
