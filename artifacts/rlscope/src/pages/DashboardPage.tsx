import React, { useEffect } from 'react';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { StatCard } from '../components/dashboard/StatCard';
import { RecentRunsTable } from '../components/dashboard/RecentRunsTable';
import { RewardChart } from '../components/dashboard/RewardChart';
import { 
  ChevronDown, 
  Layers, 
  Activity, 
  Target, 
  Cpu, 
  Bell,
  Settings2,
  FileBox,
  MoreVertical
} from 'lucide-react';
import { motion } from 'framer-motion';

export default function DashboardPage() {
  // Ensure dark mode on mount
  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  return (
    <DashboardLayout>
      {/* Header */}
      <header className="h-16 border-b border-border bg-card/50 px-6 flex items-center justify-between sticky top-0 z-30 backdrop-blur-xl">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-secondary/50 border border-border cursor-pointer hover:bg-secondary transition-colors" data-testid="dropdown-workspace">
            <div className="w-5 h-5 rounded bg-primary/20 flex items-center justify-center text-primary font-bold text-xs">ND</div>
            <span className="text-sm font-medium">Neural Dynamics</span>
            <ChevronDown className="w-4 h-4 text-muted-foreground ml-2" />
          </div>
          <div className="h-6 w-px bg-border hidden sm:block" />
          <h1 className="text-sm font-medium hidden sm:block">Good morning, Alex</h1>
        </div>
        <div className="flex items-center gap-3">
          <button className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors relative" data-testid="btn-notifications">
            <Bell className="w-4 h-4" />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-primary rounded-full border border-card"></span>
          </button>
          <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-primary to-accent border border-border cursor-pointer shadow-inner" data-testid="user-avatar" />
        </div>
      </header>

      <div className="p-6 max-w-[1600px] mx-auto space-y-6">
        {/* Quick Actions / Page Title */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Overview</h2>
            <p className="text-sm text-muted-foreground">Monitor your active reinforcement learning experiments.</p>
          </div>
          <div className="flex items-center gap-2">
            <button className="flex items-center gap-2 px-4 py-2 bg-secondary text-foreground rounded-md text-sm font-medium hover:bg-secondary/70 transition-colors border border-border" data-testid="btn-view-reports">
              <FileBox className="w-4 h-4 text-muted-foreground" />
              Reports
            </button>
            <button className="flex items-center gap-2 px-4 py-2 bg-secondary text-foreground rounded-md text-sm font-medium hover:bg-secondary/70 transition-colors border border-border" data-testid="btn-compare">
              <Layers className="w-4 h-4 text-muted-foreground" />
              Compare
            </button>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard 
            title="Active Runs" 
            value="12" 
            change="+3" 
            isPositive={true} 
            icon={Activity} 
            delay={0}
          />
          <StatCard 
            title="Total Experiments" 
            value="148" 
            change="+12 this week" 
            isPositive={true} 
            icon={Layers} 
            delay={0.1}
          />
          <StatCard 
            title="Best Reward Score" 
            value="9,845" 
            change="+14.2%" 
            isPositive={true} 
            icon={Target} 
            delay={0.2}
          />
          <StatCard 
            title="GPU Hours (MTD)" 
            value="1,430" 
            change="-5.4%" 
            isPositive={false} 
            icon={Cpu} 
            delay={0.3}
          />
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Chart Section */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.4 }}
            className="lg:col-span-2 bg-card border border-border rounded-xl shadow-sm flex flex-col"
          >
            <div className="p-5 border-b border-border/50 flex justify-between items-center">
              <div>
                <h3 className="font-medium">Reward vs Steps</h3>
                <p className="text-xs text-muted-foreground mt-1">Comparing top 3 active runs across environments</p>
              </div>
              <button className="p-1.5 text-muted-foreground hover:bg-secondary rounded-md transition-colors" data-testid="btn-chart-options">
                <Settings2 className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1">
              <RewardChart />
            </div>
          </motion.div>

          {/* Quick Info Sidebar */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.5 }}
            className="bg-card border border-border rounded-xl shadow-sm p-5 space-y-6"
          >
            <div>
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-medium">Cluster Status</h3>
                <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-400 bg-emerald-400/10 px-2 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Healthy
                </span>
              </div>
              
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-muted-foreground">GPU Utilization</span>
                    <span className="font-mono">84%</span>
                  </div>
                  <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                    <div className="h-full bg-primary rounded-full w-[84%]" />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-muted-foreground">Memory Usage</span>
                    <span className="font-mono">62%</span>
                  </div>
                  <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                    <div className="h-full bg-chart-2 rounded-full w-[62%]" />
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-6 border-t border-border/50">
              <h3 className="font-medium mb-4">Recent Alerts</h3>
              <div className="space-y-3">
                {[
                  { title: "Gradient explosion detected", run: "ppo-bipedal-walker", time: "45m ago", type: "error" },
                  { title: "Checkpoint saved successfully", run: "sac-humanoid-v4", time: "2h ago", type: "success" },
                  { title: "Run completed", run: "ddpg-pendulum-v1", time: "3h ago", type: "info" }
                ].map((alert, i) => (
                  <div key={i} className="flex gap-3 text-sm">
                    <div className="mt-0.5 shrink-0">
                      {alert.type === 'error' && <div className="w-2 h-2 rounded-full bg-destructive" />}
                      {alert.type === 'success' && <div className="w-2 h-2 rounded-full bg-emerald-400" />}
                      {alert.type === 'info' && <div className="w-2 h-2 rounded-full bg-primary" />}
                    </div>
                    <div>
                      <div className="font-medium text-foreground">{alert.title}</div>
                      <div className="text-xs text-muted-foreground mt-0.5 font-mono">{alert.run} • {alert.time}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </div>

        {/* Runs Table Section */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.6 }}
          className="space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold">Recent Runs</h3>
            <button className="text-sm font-medium text-primary hover:underline" data-testid="link-view-all-runs">
              View all
            </button>
          </div>
          <RecentRunsTable />
        </motion.div>

      </div>
    </DashboardLayout>
  );
}
