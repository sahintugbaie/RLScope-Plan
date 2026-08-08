import React, { useState, useEffect, useCallback } from 'react';
import { Link, useLocation } from 'wouter';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import {
  Search,
  RotateCcw,
  ShieldCheck,
  Loader2,
  AlertTriangle,
  Info,
  Database,
  FlaskConical,
  RefreshCw,
  Copy,
  CheckCheck,
  Terminal,
} from 'lucide-react';
import { PolicyTypeBadge } from '../components/policies/PolicyTypeBadge';
import { CommandBadge } from '../components/policies/CommandBadge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useAuth } from '@/contexts/AuthContext';
import { useProject } from '@/contexts/ProjectContext';
import { apiFetch } from '@/lib/apiClient';
import { DEMO_POLICIES } from '@/lib/simulator/demoData';

// ─── Types ────────────────────────────────────────────────
interface Policy {
  id: string;
  name: string;
  schema: string;
  table: string;
  role: string;
  command: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'ALL';
  type: 'PERMISSIVE' | 'RESTRICTIVE';
  expression: string | null;
  checkExpression: string | null;
}

// ─── Demo fallback ────────────────────────────────────────
const DEMO_MAPPED: Policy[] = DEMO_POLICIES.map((p) => ({
  id: p.id,
  name: p.policyName,
  schema: p.schemaName,
  table: p.tableName,
  role: p.role,
  command: p.command,
  type: p.policyType,
  expression: p.usingExpression,
  checkExpression: p.checkExpression,
}));

function formatSyncTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60_000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}h ago`;
  return d.toLocaleDateString();
}

export default function PoliciesPage() {
  const { user } = useAuth();
  const { activeProjectId } = useProject();
  const [, setLocation] = useLocation();

  const [policies, setPolicies] = useState<Policy[]>(DEMO_MAPPED);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDemo, setIsDemo] = useState(true);

  // Last-synced time from the project row (populated on load + after refresh)
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [setupSql, setSetupSql] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // ── Filter state ─────────────────────────────────────────
  const [search, setSearch] = useState('');
  const [filterTable, setFilterTable] = useState('ALL');
  const [filterCommand, setFilterCommand] = useState('ALL');
  const [filterRole, setFilterRole] = useState('ALL');
  const [filterType, setFilterType] = useState('ALL');

  // ── Fetch stored policies from the DB ────────────────────
  const fetchPolicies = useCallback(async () => {
    if (!activeProjectId || !user) {
      setPolicies(DEMO_MAPPED);
      setIsDemo(true);
      setLastSyncedAt(null);
      return;
    }

    setLoading(true);
    setError(null);
    setSyncError(null);

    try {
      const [policiesRes, projectRes] = await Promise.all([
        apiFetch(`/api/projects/${activeProjectId}/policies`),
        apiFetch(`/api/projects/${activeProjectId}`),
      ]);

      if (!policiesRes.ok) throw new Error(`HTTP ${policiesRes.status}`);

      const data: Array<{
        schema: string;
        tableName: string;
        policyName: string;
        policyType: 'PERMISSIVE' | 'RESTRICTIVE';
        command: 'ALL' | 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';
        role: string;
        expression: string | null;
        checkExpression: string | null;
      }> = await policiesRes.json();

      if (projectRes.ok) {
        const proj = await projectRes.json();
        setLastSyncedAt(proj.lastSyncedAt ?? null);
      }

      const mapped: Policy[] = data.map((p, i) => ({
        id: `live_${i}`,
        name: p.policyName,
        schema: p.schema,
        table: p.tableName,
        role: p.role,
        command: p.command,
        type: p.policyType,
        expression: p.expression,
        checkExpression: p.checkExpression,
      }));

      setPolicies(mapped);
      setIsDemo(false);
      setFilterTable('ALL');
      setFilterCommand('ALL');
      setFilterRole('ALL');
      setFilterType('ALL');
      setSearch('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load policies');
      setPolicies(DEMO_MAPPED);
      setIsDemo(true);
    } finally {
      setLoading(false);
    }
  }, [activeProjectId, user]);

  useEffect(() => {
    fetchPolicies();
  }, [fetchPolicies]);

  // ── Refresh (import) — calls the import endpoint then re-fetches ──────────
  const handleRefresh = useCallback(async () => {
    if (!activeProjectId) return;
    setSyncing(true);
    setSyncError(null);
    setSetupSql(null);
    setCopied(false);
    try {
      const res = await apiFetch(`/api/projects/${activeProjectId}/import`, {
        method: 'POST',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (res.status === 409 && body.code === 'SETUP_REQUIRED') {
          // The get_rlscope_policies() helper function doesn't exist yet.
          // Show the one-time setup SQL; the user runs it, then clicks Refresh again.
          setSetupSql(body.error ?? '');
          setSyncError(body.message ?? 'One-time database setup required — see SQL below.');
          return;
        }
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      // Re-fetch policies from DB now that they're updated
      const importBody = await res.json().catch(() => ({}));
      if (importBody.count === 0 && importBody.setupSql) {
        // Function exists but returned 0 rows — likely using the older pg_policies
        // view query which has visibility filtering. Surface the updated SQL so
        // the user can re-run CREATE OR REPLACE FUNCTION to fix it.
        setSetupSql(importBody.setupSql);
        setSyncError(
          'No policies were discovered. If you have RLS policies in your project, ' +
          'your helper function may be outdated. Re-run the SQL below in the Supabase SQL Editor, then click Refresh again.',
        );
      }
      await fetchPolicies();
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Refresh failed');
    } finally {
      setSyncing(false);
    }
  }, [activeProjectId, fetchPolicies]);

  const handleCopySetupSql = useCallback(() => {
    if (!setupSql) return;
    navigator.clipboard.writeText(setupSql).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [setupSql]);

  // ── Filtering ────────────────────────────────────────────
  const filteredPolicies = policies.filter((p) => {
    if (
      search &&
      !p.name.toLowerCase().includes(search.toLowerCase()) &&
      !p.table.toLowerCase().includes(search.toLowerCase())
    )
      return false;
    if (filterTable !== 'ALL' && p.table !== filterTable) return false;
    if (filterCommand !== 'ALL' && p.command !== filterCommand) return false;
    if (filterRole !== 'ALL' && p.role !== filterRole) return false;
    if (filterType !== 'ALL' && p.type !== filterType) return false;
    return true;
  });

  const uniqueTables = Array.from(new Set(policies.map((p) => p.table))).sort();
  const uniqueRoles = Array.from(new Set(policies.map((p) => p.role))).sort();

  const expressionText = (p: Policy) => {
    const parts: string[] = [];
    if (p.expression) parts.push(`USING: ${p.expression}`);
    if (p.checkExpression) parts.push(`WITH CHECK: ${p.checkExpression}`);
    return parts.join(' | ') || null;
  };

  const syncLabel = formatSyncTime(lastSyncedAt);

  return (
    <DashboardLayout>
      {/* Header */}
      <header className="h-16 border-b border-border bg-card/50 px-6 flex items-center justify-between sticky top-0 z-30 backdrop-blur-xl">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-primary" />
          <h1 className="text-lg font-bold tracking-tight">Policies</h1>
          {isDemo && (
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border bg-secondary/60 text-muted-foreground border-border/50">
              Demo
            </span>
          )}
          {!isDemo && !loading && (
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border bg-primary/10 text-primary border-primary/20">
              Live
            </span>
          )}
          {loading && <Loader2 className="w-4 h-4 text-muted-foreground animate-spin" />}
        </div>

        <div className="flex items-center gap-3">
          {/* Last-synced timestamp */}
          {!isDemo && syncLabel && (
            <span className="hidden sm:block text-[11px] text-muted-foreground/60">
              Synced {syncLabel}
            </span>
          )}

          {/* Refresh button — re-imports from Supabase */}
          {!isDemo && (
            <button
              onClick={handleRefresh}
              disabled={syncing || loading}
              className="flex items-center gap-2 px-3 py-1.5 bg-primary/10 text-primary border border-primary/20 rounded-md text-sm font-medium hover:bg-primary/20 transition-colors disabled:opacity-50"
              data-testid="btn-refresh-import"
              title="Re-import policies from your Supabase project"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}

          {/* Fallback reload-from-DB button shown in demo mode too */}
          <button
            onClick={fetchPolicies}
            disabled={loading}
            className="flex items-center gap-2 px-3 py-1.5 bg-secondary text-foreground rounded-md text-sm font-medium hover:bg-secondary/70 transition-colors border border-border disabled:opacity-50"
            data-testid="btn-reload"
          >
            <RotateCcw className={`w-4 h-4 text-muted-foreground ${loading ? 'animate-spin' : ''}`} />
            Reload
          </button>
        </div>
      </header>

      <div className="p-6 max-w-[1600px] mx-auto space-y-5">

        {/* No project / demo banner */}
        {isDemo && !loading && !error && (
          <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-primary/5 border border-primary/20">
            <div className="flex items-center gap-2.5">
              <Info className="w-4 h-4 text-primary shrink-0" />
              <p className="text-sm text-muted-foreground">
                Showing <strong className="text-foreground">demo policies</strong>.{' '}
                {activeProjectId
                  ? 'Could not reach the connected project.'
                  : 'Connect a Supabase project to see your real policies.'}
              </p>
            </div>
            {!activeProjectId && (
              <Link
                href="/projects"
                className="text-xs font-semibold text-primary hover:underline whitespace-nowrap flex items-center gap-1"
              >
                <Database className="w-3.5 h-3.5" />
                Connect project →
              </Link>
            )}
          </div>
        )}

        {/* Fetch error banner */}
        {error && (
          <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <p className="text-sm text-amber-300">{error} — showing demo data.</p>
          </div>
        )}

        {/* Sync error banner */}
        {syncError && (
          <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-destructive/10 border border-destructive/20">
            <AlertTriangle className="w-4 h-4 text-destructive shrink-0" />
            <p className="text-sm text-destructive">{syncError}</p>
          </div>
        )}

        {/* Setup-required panel: shown when get_rlscope_policies() is missing */}
        {setupSql && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-amber-500/20">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-sm font-semibold text-amber-300">One-time setup required</span>
              </div>
              <span className="text-xs text-muted-foreground">Run in Supabase SQL Editor → click Refresh again</span>
            </div>
            <div className="relative">
              <pre className="text-xs text-muted-foreground font-mono leading-relaxed p-4 overflow-x-auto whitespace-pre">
                {setupSql}
              </pre>
              <button
                onClick={handleCopySetupSql}
                className="absolute top-3 right-3 flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-card border border-border text-xs text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
                title="Copy SQL"
              >
                {copied
                  ? <><CheckCheck className="w-3.5 h-3.5 text-green-400" /><span className="text-green-400">Copied</span></>
                  : <><Copy className="w-3.5 h-3.5" />Copy</>
                }
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            {filteredPolicies.length} of {policies.length} polic
            {policies.length === 1 ? 'y' : 'ies'}
          </p>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search policies or tables..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-card border border-border rounded-md pl-9 pr-4 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary transition-all placeholder:text-muted-foreground"
              data-testid="input-search-policies"
            />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Select value={filterTable} onValueChange={setFilterTable}>
              <SelectTrigger className="w-[150px] bg-card border-border" data-testid="select-table-filter">
                <SelectValue placeholder="Table" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Tables</SelectItem>
                {uniqueTables.map((t) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filterCommand} onValueChange={setFilterCommand}>
              <SelectTrigger className="w-[130px] bg-card border-border" data-testid="select-command-filter">
                <SelectValue placeholder="Command" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Commands</SelectItem>
                {(['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'ALL'] as const).map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filterRole} onValueChange={setFilterRole}>
              <SelectTrigger className="w-[150px] bg-card border-border" data-testid="select-role-filter">
                <SelectValue placeholder="Role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Roles</SelectItem>
                {uniqueRoles.map((r) => (
                  <SelectItem key={r} value={r}>{r}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="w-[140px] bg-card border-border" data-testid="select-type-filter">
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Types</SelectItem>
                <SelectItem value="PERMISSIVE">Permissive</SelectItem>
                <SelectItem value="RESTRICTIVE">Restrictive</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Policies Table */}
        <div className="border border-border rounded-xl bg-card overflow-hidden shadow-sm">
          <Table>
            <TableHeader className="bg-secondary/30">
              <TableRow className="border-border/50 hover:bg-transparent">
                <TableHead className="font-medium">Policy Name</TableHead>
                <TableHead className="font-medium">Table</TableHead>
                <TableHead className="font-medium">Role</TableHead>
                <TableHead className="font-medium">Command</TableHead>
                <TableHead className="font-medium">Type</TableHead>
                <TableHead className="font-medium">Expression</TableHead>
                <TableHead className="w-20 font-medium">Test</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={i} className="border-border/50">
                    {[1, 2, 3, 4, 5, 6, 7].map((j) => (
                      <TableCell key={j}>
                        <div
                          className="h-4 bg-secondary/60 rounded animate-pulse"
                          style={{ width: `${50 + (j * 17) % 40}%` }}
                        />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : filteredPolicies.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-14">
                    {!isDemo && activeProjectId ? (
                      <div className="space-y-2">
                        <Database className="w-8 h-8 mx-auto text-muted-foreground/30" />
                        <p className="text-sm text-muted-foreground">
                          No policies found.{' '}
                          {search || filterTable !== 'ALL' || filterCommand !== 'ALL' || filterRole !== 'ALL' || filterType !== 'ALL'
                            ? 'Try clearing your filters.'
                            : (
                              <span>
                                Click{' '}
                                <button
                                  onClick={handleRefresh}
                                  className="text-primary hover:underline font-medium"
                                >
                                  Refresh
                                </button>{' '}
                                to sync policies from your Supabase project.
                              </span>
                            )}
                        </p>
                      </div>
                    ) : (
                      <p className="text-muted-foreground text-sm">
                        No policies found matching your filters.
                      </p>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                filteredPolicies.map((policy) => {
                  const expr = expressionText(policy);
                  const simulatorUrl = `/simulator?table=${encodeURIComponent(policy.table)}&command=${encodeURIComponent(policy.command)}&role=${encodeURIComponent(policy.role)}`;
                  return (
                    <TableRow key={policy.id} className="border-border/50 transition-colors">
                      <TableCell className="font-medium font-mono text-xs">
                        {policy.name}
                      </TableCell>
                      <TableCell>
                        <span className="font-mono text-xs px-2 py-1 bg-secondary rounded text-muted-foreground">
                          {policy.schema !== 'public' ? `${policy.schema}.` : ''}
                          {policy.table}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span
                          className={`text-xs font-medium ${
                            policy.role === 'authenticated'
                              ? 'text-primary'
                              : policy.role === 'anon'
                              ? 'text-muted-foreground'
                              : policy.role === 'public'
                              ? 'text-sky-400'
                              : 'text-violet-400'
                          }`}
                        >
                          {policy.role}
                        </span>
                      </TableCell>
                      <TableCell>
                        <CommandBadge command={policy.command} />
                      </TableCell>
                      <TableCell>
                        <PolicyTypeBadge type={policy.type} />
                      </TableCell>
                      <TableCell>
                        {expr ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className="font-mono text-xs text-muted-foreground truncate max-w-[240px] cursor-help">
                                {expr}
                              </div>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="max-w-[440px]">
                              <div className="font-mono text-xs space-y-1">
                                {policy.expression && (
                                  <p>
                                    <span className="text-muted-foreground">USING:</span>{' '}
                                    {policy.expression}
                                  </p>
                                )}
                                {policy.checkExpression && (
                                  <p>
                                    <span className="text-muted-foreground">WITH CHECK:</span>{' '}
                                    {policy.checkExpression}
                                  </p>
                                )}
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        ) : (
                          <span className="text-xs text-muted-foreground/50 font-mono">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <button
                          onClick={() => setLocation(simulatorUrl)}
                          className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 transition-colors whitespace-nowrap"
                          data-testid={`btn-test-policy-${policy.id}`}
                          title={`Test ${policy.name} in Simulator`}
                        >
                          <FlaskConical className="w-3 h-3" />
                          Test
                        </button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </DashboardLayout>
  );
}
