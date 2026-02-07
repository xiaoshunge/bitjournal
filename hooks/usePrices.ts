import { useState, useEffect, useCallback, useRef } from 'react';
import { PriceData } from '../types';

// 动态获取 API 地址
const getApiBase = () => {
  const host = window.location.hostname;
  if (import.meta.env.PROD) {
    return '/api';
  }
  if (host === 'localhost' || host === '127.0.0.1') {
    return 'http://localhost:4000/api';
  }
  return `http://${host}:4000/api`;
};

// 价格缓存 - 避免重复请求
const priceCache: Record<string, { data: PriceData; timestamp: number }> = {};
const CACHE_TTL = 10000; // 10秒缓存有效期

interface UsePricesOptions {
  symbols: string[];
  refreshInterval?: number; // default 60000ms (1分钟)
  enabled?: boolean;
}

interface UsePricesResult {
  prices: Record<string, PriceData>;
  isLoading: boolean;
  error: Error | null;
  refetch: () => void;
  nextRefreshIn: number; // 距离下次刷新的秒数
}

export function usePrices({
  symbols,
  refreshInterval = 60000, // 默认1分钟刷新一次，减少API调用
  enabled = true
}: UsePricesOptions): UsePricesResult {
  const [prices, setPrices] = useState<Record<string, PriceData>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [nextRefreshIn, setNextRefreshIn] = useState(0); // 倒计时秒数
  const intervalRef = useRef<number | null>(null);
  const countdownRef = useRef<number | null>(null);
  const lastFetchRef = useRef<number>(0);
  const hasLoadedOnce = useRef(false); // 追踪是否已经加载过一次

  const fetchPrices = useCallback(async (force = false) => {
    if (!enabled || symbols.length === 0) {
      return;
    }

    // 防抖：如果距离上次请求不到5秒，跳过（除非强制刷新）
    const now = Date.now();
    if (!force && now - lastFetchRef.current < 5000) {
      return;
    }

    // 检查缓存 - 如果所有符号都有有效缓存，直接使用
    const cachedPrices: Record<string, PriceData> = {};
    const symbolsToFetch: string[] = [];
    
    symbols.forEach(symbol => {
      const cached = priceCache[symbol];
      if (cached && now - cached.timestamp < CACHE_TTL) {
        cachedPrices[symbol] = cached.data;
      } else {
        symbolsToFetch.push(symbol);
      }
    });

    // 如果所有符号都有缓存，直接返回
    if (symbolsToFetch.length === 0) {
      setPrices(cachedPrices);
      hasLoadedOnce.current = true;
      return;
    }

    // 只在首次加载时显示loading状态，后台刷新不显示
    if (!hasLoadedOnce.current) {
      setIsLoading(true);
    }
    setError(null);
    lastFetchRef.current = now;

    try {
      const API_BASE = getApiBase();
      // 使用 + 分隔多个符号
      const response = await fetch(
        `${API_BASE}/prices?symbols=${symbolsToFetch.join('+')}`
      );

      if (!response.ok) {
        throw new Error(`Failed to fetch prices: ${response.status}`);
      }

      const data = await response.json();
      
      // 更新缓存
      Object.entries(data).forEach(([symbol, priceData]) => {
        if (priceData && typeof priceData === 'object' && 'price' in priceData) {
          priceCache[symbol] = {
            data: priceData as PriceData,
            timestamp: now
          };
        }
      });

      // 合并缓存和新数据
      setPrices({ ...cachedPrices, ...data });
      hasLoadedOnce.current = true;
    } catch (err) {
      console.error('Price fetch error:', err);
      setError(err instanceof Error ? err : new Error('Unknown error'));
      // 出错时仍然使用缓存数据
      if (Object.keys(cachedPrices).length > 0) {
        setPrices(cachedPrices);
      }
    } finally {
      setIsLoading(false);
    }
  }, [symbols, enabled]);

  // Initial fetch and setup interval
  useEffect(() => {
    if (!enabled || symbols.length === 0) {
      setNextRefreshIn(0);
      return;
    }

    // Initial fetch
    fetchPrices(true);
    
    // 初始化倒计时
    setNextRefreshIn(Math.floor(refreshInterval / 1000));

    // Setup refresh interval
    intervalRef.current = window.setInterval(() => {
      fetchPrices(false);
      setNextRefreshIn(Math.floor(refreshInterval / 1000)); // 重置倒计时
    }, refreshInterval);

    // Setup countdown timer (每秒更新)
    countdownRef.current = window.setInterval(() => {
      setNextRefreshIn(prev => Math.max(0, prev - 1));
    }, 1000);

    // Cleanup on unmount or when dependencies change
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (countdownRef.current) {
        clearInterval(countdownRef.current);
        countdownRef.current = null;
      }
    };
  }, [fetchPrices, refreshInterval, enabled, symbols.length]);

  return {
    prices,
    isLoading,
    error,
    refetch: () => {
      fetchPrices(true);
      setNextRefreshIn(Math.floor(refreshInterval / 1000)); // 手动刷新后重置倒计时
    },
    nextRefreshIn
  };
}

/**
 * Extract unique symbols from trades for price fetching
 */
export function extractSymbolsFromTrades(
  trades: { pair: string; status: string }[]
): string[] {
  const symbols = new Set<string>();
  trades.forEach(trade => {
    if (trade.status === 'OPEN') {
      // Extract base symbol from pair (e.g., "BTCUSDT" -> "BTC", "ETH/USDT" -> "ETH")
      const symbol = trade.pair
        .replace(/\/.*$/, '')           // Remove everything after / (e.g., ETH/USDT -> ETH)
        .replace(/USDT$|USD$|BUSD$/i, '') // Remove common quote currencies
        .trim()
        .toUpperCase();
      if (symbol) {
        symbols.add(symbol);
      }
    }
  });
  return Array.from(symbols);
}
