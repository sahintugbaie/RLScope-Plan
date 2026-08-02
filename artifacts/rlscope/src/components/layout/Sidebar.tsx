import React from 'react';
import { Link, useLocation } from 'wouter';
import { 
  Activity, 
  LayoutDashboard, 
  TestTube2, 
  Binary, 
  Network, 
  GitCompare, 
  Users, 
  Settings,
  Search,
  Plus,
  ShieldCheck,
  FlaskConical
} from 'lucide-react';

const NAV_ITEMS = [
  { label: 'Overview', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Experiments', href: '/experiments', icon: TestTube2 },
  { label: 'Runs', href: '/runs', icon: Binary },
  { label: 'Models', href: '/models', icon: Network },
  { label: 'Comparisons', href: '/comparisons', icon: GitCompare },
  { label: 'Policies', href: '/policies', icon: ShieldCheck },
  { label: 'Simulator', href: '/simulator', icon: FlaskConical },
];

const SECONDARY_ITEMS = [
  { label: 'Team', href: '/team', icon: Users },
  { label: 'Settings', href: '/settings', icon: Settings },
];

export function Sidebar() {
  const [location] = useLocation();

  return (
    <aside className="w-64 border-r border-border bg-card flex flex-col h-[100dvh] fixed left-0 top-0">
      <div className="h-16 flex items-center px-6 border-b border-border/50 shrink-0">
        <Link href="/" className="flex items-center gap-2 group w-full" data-testid="link-sidebar-home">
          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
            <Activity className="w-5 h-5 text-primary" />
          </div>
          <span className="font-bold text-lg tracking-tight">RLScope</span>
        </Link>
      </div>

      <div className="px-4 py-4 shrink-0">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input 
            type="text" 
            placeholder="Search runs, params..." 
            className="w-full bg-background border border-border rounded-md pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary transition-all placeholder:text-muted-foreground"
            data-testid="input-sidebar-search"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-2 px-3 space-y-1">
        <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 px-3 mt-4">
          Core
        </div>
        {NAV_ITEMS.map((item) => {
          const isActive = location === item.href;
          const Icon = item.icon;
          return (
            <Link 
              key={item.href} 
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                isActive 
                  ? 'bg-primary/10 text-primary font-medium' 
                  : 'text-muted-foreground hover:bg-secondary/50 hover:text-foreground'
              }`}
              data-testid={`sidebar-link-${item.label.toLowerCase()}`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-primary' : ''}`} />
              {item.label}
            </Link>
          );
        })}

        <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 px-3 mt-8">
          Workspace
        </div>
        {SECONDARY_ITEMS.map((item) => {
          const isActive = location === item.href;
          const Icon = item.icon;
          return (
            <Link 
              key={item.href} 
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                isActive 
                  ? 'bg-primary/10 text-primary font-medium' 
                  : 'text-muted-foreground hover:bg-secondary/50 hover:text-foreground'
              }`}
              data-testid={`sidebar-link-${item.label.toLowerCase()}`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-primary' : ''}`} />
              {item.label}
            </Link>
          );
        })}
      </div>

      <div className="p-4 border-t border-border/50 shrink-0">
        <button className="w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground py-2 rounded-md hover:bg-primary/90 transition-colors text-sm font-medium shadow-lg shadow-primary/20" data-testid="btn-new-experiment">
          <Plus className="w-4 h-4" />
          New Experiment
        </button>
      </div>
    </aside>
  );
}
