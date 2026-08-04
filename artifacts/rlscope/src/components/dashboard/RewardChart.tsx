import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Cell,
} from 'recharts';

export interface PolicyCommandChartData {
  command: string;
  permissive: number;
  restrictive: number;
}

interface Props {
  data: PolicyCommandChartData[];
}

const COMMAND_COLORS: Record<string, string> = {
  SELECT: 'hsl(var(--primary))',
  INSERT: '#34d399', // emerald-400
  UPDATE: '#fbbf24', // amber-400
  DELETE: '#f87171', // red-400
  ALL: '#a78bfa',   // violet-400
};

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-popover border border-border rounded-lg p-3 text-xs shadow-lg font-mono">
      <p className="font-semibold text-foreground mb-1.5">{label}</p>
      {payload.map((entry: any) => (
        <div key={entry.name} className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full" style={{ background: entry.fill }} />
          <span className="text-muted-foreground capitalize">{entry.name}:</span>
          <span className="text-foreground font-bold">{entry.value}</span>
        </div>
      ))}
    </div>
  );
};

export function PolicyCommandChart({ data }: Props) {
  if (!data.length) {
    return (
      <div className="w-full h-full min-h-[280px] flex items-center justify-center text-sm text-muted-foreground">
        No policy data available
      </div>
    );
  }

  return (
    <div className="w-full h-full min-h-[280px] p-4 pt-6" data-testid="policy-command-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 5, right: 20, bottom: 5, left: 0 }} barSize={28}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
          <XAxis
            dataKey="command"
            stroke="hsl(var(--muted-foreground))"
            fontSize={12}
            tickLine={false}
            axisLine={false}
            dy={10}
          />
          <YAxis
            allowDecimals={false}
            stroke="hsl(var(--muted-foreground))"
            fontSize={12}
            tickLine={false}
            axisLine={false}
            dx={-10}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: 'hsl(var(--secondary))', radius: 4 }} />
          <Legend
            wrapperStyle={{ paddingTop: '16px', fontSize: '12px' }}
            iconType="circle"
            iconSize={8}
          />
          <Bar dataKey="permissive" name="Permissive" stackId="a" radius={[0, 0, 0, 0]}>
            {data.map((entry) => (
              <Cell
                key={entry.command}
                fill={COMMAND_COLORS[entry.command] ?? 'hsl(var(--primary))'}
                fillOpacity={0.85}
              />
            ))}
          </Bar>
          <Bar dataKey="restrictive" name="Restrictive" stackId="a" radius={[4, 4, 0, 0]}>
            {data.map((entry) => (
              <Cell
                key={entry.command}
                fill={COMMAND_COLORS[entry.command] ?? 'hsl(var(--primary))'}
                fillOpacity={0.4}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// Keep old export name so no import changes are needed in DashboardPage
export { PolicyCommandChart as RewardChart };
