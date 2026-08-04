import React from 'react';
import { Link, useLocation } from 'wouter';
import {
  Activity,
  LayoutDashboard,
  ShieldCheck,
  FlaskConical,
  Database,
  Settings,
  LogOut,
  ChevronRight,
  ScanSearch,
} from 'lucide-react';
import { useProject } from '@/contexts/ProjectContext';
import { useAuth } from '@/contexts/AuthContext';

const NAV_ITEMS = [
  { label: 'Overview', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Policies', href: '/policies', icon: ShieldCheck },
  { label: 'Simulator', href: '/simulator', icon: FlaskConical },
  { label: 'Risk Scanner', href: '/scanner', icon: ScanSearch },
  { label: 'Connect Project', href: '/projects', icon: Database },
];

export function Sidebar() {
  const [location] = useLocation();
  const { activeProjectId } = useProject();
  const { user, signOut } = useAuth();

  return (
    <aside className="w-64 border-r border-border bg-card flex flex-col h-[100dvh] fixed left-0 top-0">
      {/* Logo */}
      <div className="h-16 flex items-center px-6 border-b border-border/50 shrink-0">
        <Link href="/" className="flex items-center gap-2 group w-full" data-testid="link-sidebar-home">
          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
            <Activity className="w-5 h-5 text-primary" />
          </div>
          <span className="font-bold text-lg tracking-tight">RLScope</span>
        </Link>
      </div>

      {/* Active project indicator */}
      <div className="px-4 py-3 border-b border-border/30 shrink-0">
        {activeProjectId ? (
          <Link href="/projects">
            <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-primary/5 border border-primary/20 cursor-pointer hover:bg-primary/10 transition-colors group">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0 animate-pulse" />
              <span className="text-xs text-primary font-medium truncate flex-1">Project connected</span>
              <ChevronRight className="w-3 h-3 text-primary/50 group-hover:text-primary transition-colors shrink-0" />
            </div>
          </Link>
        ) : (
          <Link href="/projects">
            <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-secondary/50 border border-border/50 cursor-pointer hover:bg-secondary transition-colors group">
              <span className="w-2 h-2 rounded-full bg-muted-foreground/40 shrink-0" />
              <span className="text-xs text-muted-foreground truncate flex-1">No project connected</span>
              <ChevronRight className="w-3 h-3 text-muted-foreground/40 group-hover:text-muted-foreground transition-colors shrink-0" />
            </div>
          </Link>
        )}
      </div>

      {/* Nav */}
      <div className="flex-1 overflow-y-auto py-3 px-3 space-y-0.5">
        <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 px-3 mt-2">
          Navigation
        </div>
        {NAV_ITEMS.map((item) => {
          const isActive = location === item.href;
          const Icon = item.icon;
          const isConnect = item.href === '/projects';
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                isActive
                  ? 'bg-primary/10 text-primary font-medium'
                  : 'text-muted-foreground hover:bg-secondary/50 hover:text-foreground'
              }`}
              data-testid={`sidebar-link-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-primary' : ''}`} />
              <span className="flex-1">{item.label}</span>
              {isConnect && activeProjectId && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
              )}
            </Link>
          );
        })}
      </div>

      {/* Bottom: user + sign out */}
      <div className="p-4 border-t border-border/50 shrink-0 space-y-2">
        {user && (
          <div className="flex items-center gap-2.5 px-2">
            <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-primary to-accent border border-border shrink-0 flex items-center justify-center text-xs font-bold text-primary-foreground">
              {(user.email?.[0] ?? '?').toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium truncate text-foreground">{user.email}</p>
            </div>
          </div>
        )}
        <div className="flex gap-1">
          <Link href="/settings" className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-md text-xs text-muted-foreground hover:bg-secondary/50 hover:text-foreground transition-colors">
            <Settings className="w-3.5 h-3.5" />
            Settings
          </Link>
          {user && (
            <button
              onClick={signOut}
              className="flex items-center gap-2 px-3 py-1.5 rounded-md text-xs text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
              data-testid="btn-sign-out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
