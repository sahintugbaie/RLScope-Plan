import React from 'react';
import { Activity, CheckCircle2, XCircle, Timer, Calendar, BarChart3 } from 'lucide-react';

type RunStatus = 'running' | 'completed' | 'failed';

interface Run {
  id: string;
  experiment: string;
  status: RunStatus;
  reward: string;
  steps: string;
  duration: string;
  started: string;
}

const DUMMY_RUNS: Run[] = [
  { id: 'run-9f3a2', experiment: 'ppo-lunar-lander-v2', status: 'running', reward: '142.50', steps: '1.2M', duration: '2h 15m', started: '2 hours ago' },
  { id: 'run-8c1b4', experiment: 'sac-humanoid-v4', status: 'completed', reward: '6483.21', steps: '10M', duration: '14h 30m', started: 'Yesterday' },
  { id: 'run-7d4e5', experiment: 'dqn-atari-pong', status: 'completed', reward: '21.00', steps: '5M', duration: '6h 45m', started: 'Yesterday' },
  { id: 'run-6a2f1', experiment: 'ppo-bipedal-walker', status: 'failed', reward: '-120.4', steps: '450K', duration: '45m', started: '2 days ago' },
  { id: 'run-5e9b3', experiment: 'ddpg-pendulum-v1', status: 'completed', reward: '-145.2', steps: '2M', duration: '1h 20m', started: '2 days ago' },
  { id: 'run-4c8d2', experiment: 'td3-halfcheetah-v4', status: 'completed', reward: '9845.1', steps: '8M', duration: '11h 10m', started: '3 days ago' },
];

function StatusBadge({ status }: { status: RunStatus }) {
  switch (status) {
    case 'running':
      return (
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-primary/10 text-primary border border-primary/20 w-max">
          <Activity className="w-3 h-3 animate-pulse" />
          <span className="text-xs font-medium">Running</span>
        </div>
      );
    case 'completed':
      return (
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 w-max">
          <CheckCircle2 className="w-3 h-3" />
          <span className="text-xs font-medium">Completed</span>
        </div>
      );
    case 'failed':
      return (
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-destructive/10 text-destructive border border-destructive/20 w-max">
          <XCircle className="w-3 h-3" />
          <span className="text-xs font-medium">Failed</span>
        </div>
      );
  }
}

export function RecentRunsTable() {
  return (
    <div className="w-full overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm text-left">
        <thead className="text-xs text-muted-foreground uppercase bg-secondary/50 border-b border-border">
          <tr>
            <th className="px-4 py-3 font-medium">Run ID</th>
            <th className="px-4 py-3 font-medium">Experiment</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">Reward</th>
            <th className="px-4 py-3 font-medium">Steps</th>
            <th className="px-4 py-3 font-medium">Duration</th>
            <th className="px-4 py-3 font-medium">Started</th>
          </tr>
        </thead>
        <tbody>
          {DUMMY_RUNS.map((run, i) => (
            <tr 
              key={run.id} 
              className={`border-b border-border/50 hover:bg-secondary/30 transition-colors ${i === DUMMY_RUNS.length - 1 ? 'border-b-0' : ''}`}
              data-testid={`run-row-${run.id}`}
            >
              <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                <a href={`/runs/${run.id}`} className="hover:text-primary transition-colors">{run.id}</a>
              </td>
              <td className="px-4 py-3 font-medium text-foreground">{run.experiment}</td>
              <td className="px-4 py-3">
                <StatusBadge status={run.status} />
              </td>
              <td className="px-4 py-3 font-mono text-sm">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-3.5 h-3.5 text-muted-foreground" />
                  <span className={run.reward.startsWith('-') ? 'text-destructive/80' : 'text-emerald-400/90'}>
                    {run.reward}
                  </span>
                </div>
              </td>
              <td className="px-4 py-3 font-mono text-sm text-muted-foreground">{run.steps}</td>
              <td className="px-4 py-3 text-muted-foreground">
                <div className="flex items-center gap-1.5">
                  <Timer className="w-3.5 h-3.5 opacity-70" />
                  {run.duration}
                </div>
              </td>
              <td className="px-4 py-3 text-muted-foreground">
                <div className="flex items-center gap-1.5 text-xs">
                  <Calendar className="w-3.5 h-3.5 opacity-70" />
                  {run.started}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
