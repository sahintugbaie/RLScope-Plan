import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend
} from 'recharts';

const DUMMY_DATA = Array.from({ length: 50 }, (_, i) => {
  const step = i * 20000;
  // Generate learning curves
  // ppo-run-1: learns steadily
  const ppo1 = Math.min(100, (i / 40) * 100 + (Math.random() * 10 - 5));
  // sac-run-2: learns faster, plateaus higher
  const sac2 = Math.min(120, (Math.log(i + 1) / Math.log(50)) * 120 + (Math.random() * 8 - 4));
  // td3-run-3: fails to learn well, drops
  const td3 = i < 20 ? (i / 20) * 40 : 40 - ((i - 20) / 30) * 20 + (Math.random() * 15 - 7);

  return {
    step,
    'ppo-run-1': Math.round(ppo1 * 10) / 10,
    'sac-run-2': Math.round(sac2 * 10) / 10,
    'td3-run-3': Math.round(td3 * 10) / 10,
  };
});

const formatStep = (val: number) => {
  if (val === 0) return '0';
  return `${(val / 1000)}k`;
};

export function RewardChart() {
  return (
    <div className="w-full h-full min-h-[350px] p-4 pt-6" data-testid="reward-chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={DUMMY_DATA} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
          <XAxis 
            dataKey="step" 
            tickFormatter={formatStep}
            stroke="hsl(var(--muted-foreground))" 
            fontSize={12}
            tickLine={false}
            axisLine={false}
            dy={10}
          />
          <YAxis 
            stroke="hsl(var(--muted-foreground))" 
            fontSize={12}
            tickLine={false}
            axisLine={false}
            dx={-10}
          />
          <Tooltip
            contentStyle={{ 
              backgroundColor: 'hsl(var(--popover))',
              border: '1px solid hsl(var(--border))',
              borderRadius: '8px',
              color: 'hsl(var(--popover-foreground))',
              fontSize: '12px',
              fontFamily: 'var(--font-mono)'
            }}
            itemStyle={{ color: 'hsl(var(--foreground))' }}
            labelFormatter={(label) => `Step: ${formatStep(label as number)}`}
          />
          <Legend 
            wrapperStyle={{ paddingTop: '20px', fontSize: '12px' }}
            iconType="circle"
          />
          <Line 
            type="monotone" 
            dataKey="ppo-run-1" 
            stroke="hsl(var(--primary))" 
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, fill: 'hsl(var(--primary))', strokeWidth: 0 }}
          />
          <Line 
            type="monotone" 
            dataKey="sac-run-2" 
            stroke="hsl(var(--chart-2))" 
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, fill: 'hsl(var(--chart-2))', strokeWidth: 0 }}
          />
          <Line 
            type="monotone" 
            dataKey="td3-run-3" 
            stroke="hsl(var(--muted-foreground))" 
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            activeDot={{ r: 4, fill: 'hsl(var(--muted-foreground))', strokeWidth: 0 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
