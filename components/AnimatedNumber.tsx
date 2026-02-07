import React, { useEffect, useRef, useState } from 'react';

interface AnimatedNumberProps {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  duration?: number;
  className?: string;
  showSign?: boolean;
}

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  prefix = '',
  suffix = '',
  decimals = 2,
  duration = 800, // 改为800ms，更慢更平滑
  className = '',
  showSign = false
}) => {
  const [displayValue, setDisplayValue] = useState(value);
  const previousValue = useRef(value);
  const animationRef = useRef<number | null>(null);

  useEffect(() => {
    const startValue = previousValue.current;
    const endValue = value;
    const startTime = performance.now();

    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      
      // Easing function (ease-out)
      const easeOut = 1 - Math.pow(1 - progress, 3);
      
      const currentValue = startValue + (endValue - startValue) * easeOut;
      setDisplayValue(currentValue);

      if (progress < 1) {
        animationRef.current = requestAnimationFrame(animate);
      } else {
        setDisplayValue(endValue);
        previousValue.current = endValue;
      }
    };

    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
    }
    
    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [value, duration]);

  const formattedValue = displayValue.toFixed(decimals);
  const sign = showSign && displayValue > 0 ? '+' : '';

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}{sign}{formattedValue}{suffix}
    </span>
  );
};

// 价格专用组件 - 带闪烁效果
interface AnimatedPriceProps {
  value: number;
  className?: string;
}

export const AnimatedPrice: React.FC<AnimatedPriceProps> = ({
  value,
  className = ''
}) => {
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);
  const prevRef = useRef(value);

  useEffect(() => {
    if (prevRef.current !== value) {
      const direction = value > prevRef.current ? 'up' : 'down';
      setFlash(direction);
      prevRef.current = value;
      
      const timer = setTimeout(() => setFlash(null), 300);
      return () => clearTimeout(timer);
    }
  }, [value]);

  const flashClass = flash === 'up' 
    ? 'text-crypto-green animate-pulse' 
    : flash === 'down' 
    ? 'text-crypto-red animate-pulse' 
    : '';

  // 只显示整数部分，不显示小数
  const integerValue = Math.floor(value);

  return (
    <span className={`tabular-nums transition-colors duration-300 ${flashClass} ${className}`}>
      ${integerValue.toLocaleString()}
    </span>
  );
};
