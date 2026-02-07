import React from 'react';

interface StatsCardProps {
  title: string;
  value: string | number;
  icon: React.ReactNode;
  trend?: 'up' | 'down' | 'neutral';
  subValue?: string;
}

export const StatsCard: React.FC<StatsCardProps> = ({ title, value, icon, trend, subValue }) => {
  const trendColor = trend === 'up' ? 'text-crypto-green' : trend === 'down' ? 'text-crypto-red' : 'text-gray-400';
  
  return (
    <div 
      className="glass rounded-xl shadow-lg transition-all duration-300 hover:shadow-glow hover:border-white/10 group relative overflow-hidden p-3 sm:p-3.5"
    >
      <div className="absolute -right-8 -top-8 w-20 h-20 bg-white/5 rounded-full blur-2xl group-hover:bg-white/10 transition-colors duration-500"></div>

      <div className="flex justify-between items-start mb-2 relative z-10">
        <span className="text-gray-400 text-[11px] font-medium leading-tight uppercase tracking-wider">{title}</span>
        <div className="p-1 bg-white/5 rounded-lg text-crypto-accent group-hover:scale-110 transition-transform duration-300 group-hover:bg-crypto-accent/10 group-hover:text-white">
          {icon}
        </div>
      </div>
      
      <div className="relative z-10">
        <div className="flex flex-col gap-0.5">
          <h3 className={`text-lg sm:text-xl font-bold font-mono tracking-tight ${trend ? trendColor : 'text-white'}`}>
            {value}
          </h3>
          {subValue && (
            <span className="text-[11px] text-gray-500 font-medium">{subValue}</span>
          )}
        </div>
      </div>
    </div>
  );
};
