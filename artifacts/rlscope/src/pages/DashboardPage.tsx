import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'wouter';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { StatCard } from '../components/dashboard/StatCard';
import { PolicyCommandChart, type PolicyCommandChartData } from '../components/dashboard/RewardChart';
import { PolicyTableSummary, type PolicyTableRow } from '../components/dashboard/RecentRunsTable';
import {
  ShieldCheck,
  ShieldOff,
  LayoutGrid,
  Layers,
  RefreshCw,
  Database,
  AlertTriangle,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuth } from '@/contexts/AuthContext';
import { useProject } from '@/contexts/ProjectContext';
import { authHeaders } from '@/lib/apiClient';
import { DEMO_POLICIES, DEMO_TABLES } from '@/lib/simulator/demoData';

// ─── API types ────────────────────────────────────────────
interface ApiPolicy {
  schema: string;
  tableName: string;
  policyName: string;
  policyType: 'PERMISSIVE' | 'RESTRICTIVE';
  command: 'ALL' | 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';
  role: string;
  expression: string | null;
  checkExpression: string | null;
}

interface ApiTable {
  schema: string;
  name: string;
  estimatedRowCount: number | null;
  hasRls: boolean;
  rlsEnabled: boolean;
  policyCount: number;
}

interface ProjectMeta {
  id: string;
  name: string;
  supabaseUrl: string;
  hasServiceRoleKey: boolean;
}

// ─── Derived stats ────────────────────────────────────────
interface DashboardStats {
  totalPolicies: number;
  protectedTables: number;
  permissivePolicies: number;
  restrictivePolicies: number;
  chartData: PolicyCommandChartData[];
  tableRows: PolicyTableRow[];
}

function computeStats(policies: ApiPolicy[], tables: ApiTable[]): DashboardStats {
  const commands = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'ALL'] as const;

  const chartData: PolicyCommandChartData[] = commands
    .map((cmd) => ({
      command: cmd,
      permissive: policies.filter((p) => (p.command === cmd || p.command === 'ALL') && p.policyType === 'PERMISSIVE').length,
      restrictive: policies.filter((p) => (p.command === cmd || p.command === 'ALL') && p.policyType === 'RESTRICTIVE').length,
    }))
    .filter((d) => d.permissive + d.restrictive > 0);

  // Build table rows from API tables, or fall back to deriving from policies
  const tableRows: PolicyTableRow[] =
    tables.length > 0
      ? tables.map((t) => {
          const tPolicies = policies.filter((p) => p.tableName === t.name);
          return {
            name: t.name,
            schema: t.schema,
            hasRls: t.hasRls,
            rlsEnabled: t.rlsEnabled,
            policyCount: t.policyCount,
            permissive: tPolicies.filter((p) => p.policyType === 'PERMISSIVE').length,
            restrictive: tPolicies.filter((p) => p.policyType === 'RESTRICTIVE').length,
          };
        })
      : Array.from(new Set(policies.map((p) => p.tableName))).map((name) => {
          const tPolicies = policies.filter((p) => p.tableName === name);
          return {
            name,
            schema: tPolicies[0]?.schema ?? 'public',
            hasRls: true,
            rlsEnabled: true,
            policyCount: tPolicies.length,
            permissive: tPolicies.filter((p) => p.policyType === 'PERMISSIVE').length,
            restrictive: tPolicies.filter((p) => p.policyType === 'RESTRICTIVE').length,
          };
        });

  const protectedTables = tableRows.filter((t) => t.rlsEnabled && t.policyCount > 0).length;

  return {
    totalPolicies: policies.length,
    protectedTables,
    permissivePolicies: policies.filter((p) => p.policyType === 'PERMISSIVE').length,
    restrictivePolicies: policies.filter((p) => p.policyType === 'RESTRICTIVE').length,
    chartData,
    tableRows,
  };
}

// ─── Demo fallback data ───────────────────────────────────
function buildDemoStats(): DashboardStats {
  const policies: ApiPolicy[] = DEMO_POLICIES.map((p) => ({
    schema: p.schemaName,
    tableName: p.tableName,
    policyName: p.policyName,
    policyType: p.policyType,
    command: p.command,
    role: p.role,
    expression: p.usingExpression,
    checkExpression: p.checkExpression,
  }));

  const tables: ApiTable[] = DEMO_TABLES.map((t) => ({
    schema: t.schemaName,
    name: t.tableName,
    estimatedRowCount: null,
    hasRls: t.hasRls,
    rlsEnabled: t.hasRls,
    policyCount: t.policyCount,
  }));

  return computeStats(policies, tables);
}

// ─── Page component ───────────────────────────────────────
export default function DashboardPage() {
  const { accessToken, user } = useAuth();
  const { activeProjectId } = useProject();

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [project, setProject] = useState<ProjectMeta | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDemo, setIsDemo] = useState(false);

  const fetchData = useCallback(async () => {
    if (!activeProjectId || !accessToken) {
      setStats(buildDemoStats());
      setIsDemo(true);
      setProject(null);
      return;
    }

    setLoading(true);
    setError(null);
    setIsDemo(false);

    try {
      const headers = authHeaders(accessToken);
      const [projectRes, policiesRes, tablesRes] = await Promise.all([
        fetch(`/api/projects/${activeProjectId}`, { headers }),
        fetch(`/api/projects/${activeProjectId}/policies`, { headers }),
        fetch(`/api/projects/${activeProjectId}/tables`, { headers }),
      ]);

      if (!projectRes.ok) throw new Error(`Failed to load project (${projectRes.status})`);
      if (!policiesRes.ok) throw new Error(`Failed to load policies (${policiesRes.status})`);

      const projectData: ProjectMeta = await projectRes.json();
      const policiesData: ApiPolicy[] = await policiesRes.json();
      const tablesData: ApiTable[] = tablesRes.ok ? await tablesRes.json() : [];

      setProject(projectData);
      setStats(computeStats(policiesData, tablesData));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load project data');
      // Fall back to demo on error
      setStats(buildDemoStats());
      setIsDemo(true);
    } finally {
      setLoading(false);
    }
  }, [activeProjectId, accessToken]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const displayStats = stats ?? buildDemoStats();

  return (
    <DashboardLayout>
      {/* Header */}
      <header className="h-16 border-b border-border bg-card/50 px-6 flex items-center justify-between sticky top-0 z-30 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <h1 className="text-sm font-semibold text-foreground">
            {project ? project.name : isDemo ? 'Demo Project' : 'Overview'}
          </h1>
          {project && (
            <a
              href={project.supabaseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
              <span className="font-mono truncate max-w-[200px]">{project.supabaseUrl.replace('https://', '')}</span>
            </a>
          )}
          {isDemo && !loading && (
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border bg-secondary/60 text-muted-foreground border-border/50">
              Demo
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {loading && <Loader2 className="w-4 h-4 text-muted-foreground animate-spin" />}
          <button
            onClick={fetchData}
            disabled={loading}
            className="flex items-center gap-2 px-3 py-1.5 bg-secondary text-foreground rounded-md text-sm font-medium hover:bg-secondary/70 transition-colors border border-border disabled:opacity-50"
            data-testid="btn-refresh-dashboard"
          >
            <RefreshCw className={`w-4 h-4 text-muted-foreground ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      <div className="p-6 max-w-[1600px] mx-auto space-y-6">

        {/* Error banner */}
        {error && (
          <div className="flex items-center gap-3 p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 text-sm text-destructive">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error} — showing demo data.</span>
          </div>
        )}

        {/* No project banner */}
        {!activeProjectId && !loading && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center justify-between gap-4 p-4 rounded-xl bg-primary/5 border border-primary/20"
          >
            <div className="flex items-center gap-3">
              <Database className="w-5 h-5 text-primary shrink-0" />
              <div>
                <p className="text-sm font-medium text-foreground">Connect a Supabase project to see live data</p>
                <p className="text-xs text-muted-foreground mt-0.5">Currently showing demo RLS policies</p>
              </div>
            </div>
            <Link href="/projects" className="flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline whitespace-nowrap">
              Connect project →
            </Link>
          </motion.div>
        )}

        {/* Page title */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">RLS Overview</h2>
            <p className="text-sm text-muted-foreground">
              {project
                ? `Row Level Security analysis for ${project.name}`
                : 'Row Level Security policy summary'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/policies" className="flex items-center gap-2 px-4 py-2 bg-secondary text-foreground rounded-md text-sm font-medium hover:bg-secondary/70 transition-colors border border-border" data-testid="btn-view-policies">
              <ShieldCheck className="w-4 h-4 text-muted-foreground" />
              Policies
            </Link>
            <Link href="/simulator" className="flex items-center gap-2 px-4 py-2 bg-secondary text-foreground rounded-md text-sm font-medium hover:bg-secondary/70 transition-colors border border-border" data-testid="btn-open-simulator">
              <Layers className="w-4 h-4 text-muted-foreground" />
              Simulator
            </Link>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Total Policies"
            value={loading ? '—' : String(displayStats.totalPolicies)}
            icon={ShieldCheck}
            delay={0}
          />
          <StatCard
            title="Protected Tables"
            value={loading ? '—' : String(displayStats.protectedTables)}
            icon={LayoutGrid}
            delay={0.1}
          />
          <StatCard
            title="Permissive"
            value={loading ? '—' : String(displayStats.permissivePolicies)}
            change={
              !loading && displayStats.totalPolicies > 0
                ? `${Math.round((displayStats.permissivePolicies / displayStats.totalPolicies) * 100)}%`
                : undefined
            }
            isPositive={true}
            icon={ShieldCheck}
            delay={0.2}
          />
          <StatCard
            title="Restrictive"
            value={loading ? '—' : String(displayStats.restrictivePolicies)}
            change={
              !loading && displayStats.restrictivePolicies > 0
                ? `${Math.round((displayStats.restrictivePolicies / displayStats.totalPolicies) * 100)}%`
                : undefined
            }
            isPositive={false}
            icon={ShieldOff}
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
                <h3 className="font-medium">Policies by Command</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  Breakdown of PERMISSIVE and RESTRICTIVE policies per SQL operation
                </p>
              </div>
            </div>
            <div className="flex-1 min-h-[280px]">
              {loading ? (
                <div className="flex items-center justify-center h-full min-h-[280px]">
                  <Loader2 className="w-6 h-6 text-muted-foreground animate-spin" />
                </div>
              ) : (
                <PolicyCommandChart data={displayStats.chartData} />
              )}
            </div>
          </motion.div>

          {/* Quick summary panel */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.5 }}
            className="bg-card border border-border rounded-xl shadow-sm p-5 space-y-5"
          >
            <div>
              <h3 className="font-medium mb-4">Coverage Summary</h3>
              <div className="space-y-3">
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-8 bg-secondary/60 rounded animate-pulse" />
                  ))
                ) : (
                  <>
                    {/* Permissive vs Restrictive bar */}
                    <div>
                      <div className="flex justify-between text-xs mb-1.5">
                        <span className="text-muted-foreground">Permissive</span>
                        <span className="font-mono text-emerald-400">{displayStats.permissivePolicies}</span>
                      </div>
                      <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 rounded-full transition-all duration-500"
                          style={{
                            width: displayStats.totalPolicies > 0
                              ? `${(displayStats.permissivePolicies / displayStats.totalPolicies) * 100}%`
                              : '0%',
                          }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-xs mb-1.5">
                        <span className="text-muted-foreground">Restrictive</span>
                        <span className="font-mono text-amber-400">{displayStats.restrictivePolicies}</span>
                      </div>
                      <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                        <div
                          className="h-full bg-amber-400 rounded-full transition-all duration-500"
                          style={{
                            width: displayStats.totalPolicies > 0
                              ? `${(displayStats.restrictivePolicies / displayStats.totalPolicies) * 100}%`
                              : '0%',
                          }}
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Tables breakdown */}
            <div className="pt-4 border-t border-border/50">
              <h3 className="font-medium mb-3">Tables at a Glance</h3>
              <div className="space-y-2">
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-6 bg-secondary/60 rounded animate-pulse" />
                  ))
                ) : (
                  displayStats.tableRows.slice(0, 6).map((t) => (
                    <div key={`${t.schema}.${t.name}`} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            t.rlsEnabled && t.policyCount > 0
                              ? 'bg-emerald-400'
                              : t.rlsEnabled
                              ? 'bg-amber-400'
                              : 'bg-destructive'
                          }`}
                        />
                        <span className="font-mono text-xs text-foreground/80 truncate">{t.name}</span>
                      </div>
                      <span className="text-xs font-mono text-muted-foreground shrink-0">
                        {t.policyCount} polic{t.policyCount === 1 ? 'y' : 'ies'}
                      </span>
                    </div>
                  ))
                )}
                {!loading && displayStats.tableRows.length > 6 && (
                  <Link href="/policies" className="text-xs text-primary hover:underline">
                    +{displayStats.tableRows.length - 6} more tables →
                  </Link>
                )}
              </div>
            </div>
          </motion.div>
        </div>

        {/* Tables Summary */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.6 }}
          className="space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold">Table Policy Coverage</h3>
            <Link href="/policies" className="text-sm font-medium text-primary hover:underline" data-testid="link-view-all-policies">
              View all policies
            </Link>
          </div>
          <PolicyTableSummary tables={displayStats.tableRows} loading={loading} />
        </motion.div>

      </div>
    </DashboardLayout>
  );
}
