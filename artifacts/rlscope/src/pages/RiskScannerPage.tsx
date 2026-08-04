/**
 * RiskScannerPage — analyzes every imported policy and reports security issues.
 *
 * Data flow:
 *   1. Fetches policies from /api/projects/:id/policies when a project is
 *      connected, otherwise falls back to DEMO_POLICIES + SCANNER_DEMO_POLICIES.
 *   2. Maps the API/demo shape to ScanPolicy (same fields, different names).
 *   3. Calls scanPolicies() — pure TS, no side effects.
 *   4. Renders findings grouped by severity with description + fix.
 *
 * No new components are created; everything is rendered inline to keep the
 * page self-contained and easy to navigate.
 */
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "wouter";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import {
  ScanSearch,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  Loader2,
  Info,
  CheckCircle2,
  Plus,
  FlaskConical,
  ChevronRight,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import { useProject } from "@/contexts/ProjectContext";
import { apiFetch } from "@/lib/apiClient";
import { DEMO_POLICIES, SCANNER_DEMO_POLICIES } from "@/lib/simulator/demoData";
import {
  scanPolicies,
  type ScanPolicy,
  type ScanResult,
  type RiskFinding,
  type RiskLevel,
} from "@/lib/riskScanner";

// ──────────────────────────────────────────────────────────
// Demo data mapping
// ──────────────────────────────────────────────────────────

const DEMO_SCAN_POLICIES: ScanPolicy[] = [
  ...DEMO_POLICIES,
  ...SCANNER_DEMO_POLICIES,
].map((p) => ({
  id: p.id,
  name: p.policyName,
  schema: p.schemaName,
  table: p.tableName,
  role: p.role,
  command: p.command as ScanPolicy["command"],
  type: p.policyType,
  expression: p.usingExpression,
  checkExpression: p.checkExpression,
}));

// ──────────────────────────────────────────────────────────
// Severity palette
// ──────────────────────────────────────────────────────────

const LEVEL_CONFIG: Record<
  RiskLevel,
  {
    label: string;
    bar: string;
    badge: string;
    card: string;
    count: string;
    icon: React.ReactNode;
  }
> = {
  critical: {
    label: "Critical",
    bar: "bg-red-500",
    badge: "bg-red-500/15 border-red-500/30 text-red-400",
    card: "border-red-500/20 bg-red-500/5",
    count: "text-red-400",
    icon: <ShieldAlert className="w-3.5 h-3.5" />,
  },
  high: {
    label: "High",
    bar: "bg-orange-500",
    badge: "bg-orange-500/15 border-orange-500/30 text-orange-400",
    card: "border-orange-500/20 bg-orange-500/5",
    count: "text-orange-400",
    icon: <AlertTriangle className="w-3.5 h-3.5" />,
  },
  medium: {
    label: "Medium",
    bar: "bg-amber-500",
    badge: "bg-amber-500/15 border-amber-500/30 text-amber-400",
    card: "border-amber-500/20 bg-amber-500/5",
    count: "text-amber-400",
    icon: <AlertTriangle className="w-3.5 h-3.5" />,
  },
  low: {
    label: "Low",
    bar: "bg-blue-500",
    badge: "bg-blue-500/15 border-blue-500/30 text-blue-400",
    card: "border-blue-500/20 bg-blue-500/5",
    count: "text-blue-400",
    icon: <Info className="w-3.5 h-3.5" />,
  },
};

// ──────────────────────────────────────────────────────────
// Summary stat chip
// ──────────────────────────────────────────────────────────

function SeverityChip({
  level,
  count,
  active,
  onClick,
}: {
  level: RiskLevel;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  const cfg = LEVEL_CONFIG[level];
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border transition-all text-left ${
        active
          ? `${cfg.card} ${cfg.badge} ring-1 ring-current/20`
          : "bg-card/50 border-border/50 text-muted-foreground hover:border-border hover:bg-card"
      }`}
    >
      <span
        className={`text-2xl font-bold tabular-nums ${active ? cfg.count : "text-foreground"}`}
      >
        {count}
      </span>
      <div>
        <div
          className={`text-xs font-bold uppercase tracking-wide ${active ? "" : "text-foreground/80"}`}
        >
          {cfg.label}
        </div>
        <div className="text-[10px] text-muted-foreground/60 mt-0.5">
          {count === 1 ? "issue" : "issues"}
        </div>
      </div>
    </button>
  );
}

// ──────────────────────────────────────────────────────────
// Single finding card
// ──────────────────────────────────────────────────────────

function FindingCard({ finding }: { finding: RiskFinding }) {
  const cfg = LEVEL_CONFIG[finding.level];
  const { policy } = finding;

  const simulatorHref = `/simulator?table=${encodeURIComponent(policy.table)}&command=${encodeURIComponent(policy.command === "ALL" ? "SELECT" : policy.command)}&role=${encodeURIComponent(policy.role)}`;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className={`relative border ${cfg.card} rounded-xl overflow-hidden`}
    >
      {/* Left severity bar */}
      <div className={`absolute left-0 top-0 bottom-0 w-0.5 ${cfg.bar}`} />

      <div className="pl-4 pr-4 pt-4 pb-3 space-y-3">
        {/* Header row */}
        <div className="flex items-start gap-3">
          {/* Severity badge */}
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md border shrink-0 mt-0.5 ${cfg.badge}`}
          >
            {cfg.icon}
            {cfg.label}
          </span>

          {/* Policy identity */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-mono font-semibold text-foreground">
                {policy.name}
              </span>
            </div>
            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
              <span className="text-[10px] font-mono text-muted-foreground/70 bg-secondary/50 border border-border/40 px-1.5 py-0.5 rounded">
                {policy.schema}.{policy.table}
              </span>
              <span
                className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                  policy.command === "DELETE"
                    ? "text-red-400 border-red-500/20 bg-red-500/8"
                    : policy.command === "INSERT"
                      ? "text-emerald-400 border-emerald-500/20 bg-emerald-500/8"
                      : policy.command === "UPDATE"
                        ? "text-amber-400 border-amber-500/20 bg-amber-500/8"
                        : "text-primary border-primary/20 bg-primary/8"
                }`}
              >
                {policy.command}
              </span>
              <span className="text-[10px] font-mono text-muted-foreground/60 bg-secondary/40 border border-border/30 px-1.5 py-0.5 rounded">
                {policy.role}
              </span>
              <span
                className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                  policy.type === "PERMISSIVE"
                    ? "text-blue-400 border-blue-500/20 bg-blue-500/8"
                    : "text-orange-400 border-orange-500/20 bg-orange-500/8"
                }`}
              >
                {policy.type}
              </span>
            </div>
          </div>

          {/* Test in Simulator link */}
          <Link href={simulatorHref}>
            <a className="shrink-0 flex items-center gap-1 text-[10px] text-muted-foreground hover:text-primary px-2 py-1.5 rounded-md hover:bg-primary/8 border border-transparent hover:border-primary/20 transition-all">
              <FlaskConical className="w-3 h-3" />
              Test
            </a>
          </Link>
        </div>

        {/* Finding title + description */}
        <div>
          <p className="text-sm font-semibold text-foreground mb-1.5">
            {finding.title}
          </p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {finding.description}
          </p>
        </div>

        {/* Affected expressions (when present) */}
        {(policy.expression || policy.checkExpression) && (
          <div className="flex flex-col gap-1">
            {policy.expression && (
              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-muted-foreground/50 font-mono w-24 shrink-0">
                  USING
                </span>
                <code className="font-mono text-foreground/70 bg-secondary/50 border border-border/30 px-2 py-0.5 rounded text-[10px] truncate max-w-full">
                  {policy.expression}
                </code>
              </div>
            )}
            {policy.checkExpression && (
              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-muted-foreground/50 font-mono w-24 shrink-0">
                  WITH CHECK
                </span>
                <code className="font-mono text-foreground/70 bg-secondary/50 border border-border/30 px-2 py-0.5 rounded text-[10px] truncate max-w-full">
                  {policy.checkExpression}
                </code>
              </div>
            )}
          </div>
        )}

        {/* Related policies (duplicate rule) */}
        {finding.relatedPolicies && finding.relatedPolicies.length > 0 && (
          <div className="text-[11px] text-muted-foreground/60">
            Also:{" "}
            {finding.relatedPolicies.map((rp) => (
              <span
                key={rp.id}
                className="font-mono text-foreground/50 mr-1.5"
              >
                {rp.name}
              </span>
            ))}
          </div>
        )}

        {/* Recommended Fix */}
        <div className="rounded-lg bg-secondary/30 border border-border/30 px-3.5 py-3">
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/60 mb-1.5 flex items-center gap-1.5">
            <ChevronRight className="w-3 h-3" />
            Recommended Fix
          </p>
          <p className="text-xs text-muted-foreground/90 leading-relaxed">
            {finding.fix}
          </p>
        </div>
      </div>
    </motion.div>
  );
}

// ──────────────────────────────────────────────────────────
// Main page
// ──────────────────────────────────────────────────────────

export default function RiskScannerPage() {
  const { accessToken } = useAuth();
  const { activeProjectId } = useProject();

  const [policies, setPolicies] = useState<ScanPolicy[]>(DEMO_SCAN_POLICIES);
  const [dataSource, setDataSource] = useState<"demo" | "api">("demo");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<RiskLevel | "all">("all");

  // Run the scanner whenever policies change — pure computation, no async
  const scanResult: ScanResult = useMemo(
    () => scanPolicies(policies),
    [policies],
  );

  // ── Policy fetching ──────────────────────────────────────
  const fetchPolicies = useCallback(
    async (projectId: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch(`/api/projects/${projectId}/policies`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const data: Array<{
          schema: string;
          tableName: string;
          policyName: string;
          policyType: "PERMISSIVE" | "RESTRICTIVE";
          command: string;
          role: string;
          expression: string | null;
          checkExpression: string | null;
        }> = await res.json();

        const mapped: ScanPolicy[] = data.map((p, i) => ({
          id: `api_${i}`,
          name: p.policyName,
          schema: p.schema ?? "public",
          table: p.tableName,
          role: p.role ?? "public",
          command: p.command as ScanPolicy["command"],
          type: p.policyType,
          expression: p.expression ?? null,
          checkExpression: p.checkExpression ?? null,
        }));

        setPolicies(mapped);
        setDataSource("api");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load policies");
        setPolicies(DEMO_SCAN_POLICIES);
        setDataSource("demo");
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (activeProjectId && accessToken) {
      fetchPolicies(activeProjectId);
    } else {
      setPolicies(DEMO_SCAN_POLICIES);
      setDataSource("demo");
    }
  }, [activeProjectId, accessToken]);

  // ── Filtered findings ────────────────────────────────────
  const visibleFindings =
    activeFilter === "all"
      ? scanResult.findings
      : scanResult.findings.filter((f) => f.level === activeFilter);

  const { summary } = scanResult;
  const hasFindings = summary.total > 0;

  // Reset filter if it produces no results after a rescan
  useEffect(() => {
    if (
      activeFilter !== "all" &&
      visibleFindings.length === 0 &&
      hasFindings
    ) {
      setActiveFilter("all");
    }
  }, [scanResult]);

  return (
    <DashboardLayout>
      {/* ── Sticky header ─────────────────────────────── */}
      <header className="h-14 border-b border-border bg-card/50 px-6 flex items-center justify-between sticky top-0 z-30 backdrop-blur-xl shrink-0">
        <div className="flex items-center gap-2.5">
          <ScanSearch className="w-5 h-5 text-primary" />
          <h1 className="text-base font-bold tracking-tight">Risk Scanner</h1>
          <span
            className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
              dataSource === "api"
                ? "bg-primary/10 text-primary border-primary/20"
                : "bg-secondary/60 text-muted-foreground border-border/50"
            }`}
          >
            {dataSource === "api" ? "Live" : "Demo"}
          </span>
          {loading && (
            <Loader2 className="w-4 h-4 text-muted-foreground animate-spin" />
          )}
        </div>

        <div className="flex items-center gap-2">
          {dataSource === "demo" && (
            <Link href="/projects">
              <a className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-3 py-1.5 rounded-md hover:bg-secondary/50 transition-colors border border-border/50">
                <Plus className="w-3.5 h-3.5" />
                Connect project for live scan
              </a>
            </Link>
          )}
          {activeProjectId && (
            <button
              onClick={() => fetchPolicies(activeProjectId)}
              disabled={loading}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-3 py-1.5 rounded-md hover:bg-secondary/50 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Re-scan
            </button>
          )}
        </div>
      </header>

      {/* ── Page body ─────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto">
        <div className="p-6 max-w-4xl mx-auto space-y-6">
          {/* Policy source error */}
          {error && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-500/8 border border-amber-500/20 text-xs text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">Could not load live policies</p>
                <p className="text-amber-300/70 mt-0.5">
                  {error} — using demo data
                </p>
              </div>
            </div>
          )}

          {/* ── Summary chips ──────────────────────────── */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="text-xs text-muted-foreground">
                Scanned{" "}
                <span className="text-foreground font-semibold">
                  {summary.scannedPolicies}
                </span>{" "}
                polic{summary.scannedPolicies === 1 ? "y" : "ies"} ·{" "}
                <span className="text-foreground font-semibold">
                  {summary.total}
                </span>{" "}
                finding{summary.total === 1 ? "" : "s"}
              </div>
              {activeFilter !== "all" && (
                <button
                  onClick={() => setActiveFilter("all")}
                  className="text-[11px] text-primary hover:underline"
                >
                  Show all
                </button>
              )}
            </div>

            <div className="grid grid-cols-4 gap-3">
              {(["critical", "high", "medium", "low"] as RiskLevel[]).map(
                (level) => (
                  <SeverityChip
                    key={level}
                    level={level}
                    count={summary[level]}
                    active={activeFilter === level}
                    onClick={() =>
                      setActiveFilter(activeFilter === level ? "all" : level)
                    }
                  />
                ),
              )}
            </div>
          </div>

          {/* ── Findings / empty state ─────────────────── */}
          <AnimatePresence mode="wait">
            {loading ? (
              <motion.div
                key="loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex flex-col items-center justify-center py-20 gap-4"
              >
                <Loader2 className="w-8 h-8 text-primary animate-spin" />
                <p className="text-sm text-muted-foreground">
                  Scanning policies…
                </p>
              </motion.div>
            ) : !hasFindings ? (
              /* ── All-clear state ── */
              <motion.div
                key="clear"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-col items-center justify-center py-20 gap-5 text-center"
              >
                <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                  <ShieldCheck className="w-8 h-8 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-emerald-400 mb-2">
                    No Issues Found
                  </h3>
                  <p className="text-sm text-muted-foreground max-w-sm leading-relaxed">
                    All {summary.scannedPolicies} scanned polic
                    {summary.scannedPolicies === 1 ? "y" : "ies"} passed the
                    risk checks. Keep your policies specific and always pair
                    USING with WITH CHECK on write operations.
                  </p>
                </div>
              </motion.div>
            ) : visibleFindings.length === 0 ? (
              /* ── Filter-empty state ── */
              <motion.div
                key="filter-empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-col items-center justify-center py-16 gap-3 text-center"
              >
                <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                <p className="text-sm text-muted-foreground">
                  No{" "}
                  {activeFilter !== "all"
                    ? LEVEL_CONFIG[activeFilter].label.toLowerCase()
                    : ""}{" "}
                  issues found.
                </p>
                <button
                  onClick={() => setActiveFilter("all")}
                  className="text-xs text-primary hover:underline"
                >
                  Show all findings
                </button>
              </motion.div>
            ) : (
              /* ── Finding cards ── */
              <motion.div
                key={`findings-${activeFilter}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="space-y-3"
              >
                {/* Section labels between severity changes */}
                {renderFindingsWithHeaders(visibleFindings, activeFilter)}
              </motion.div>
            )}
          </AnimatePresence>

          {/* ── Demo mode notice ───────────────────────── */}
          {dataSource === "demo" && (
            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-secondary/30 border border-border/40 text-xs text-muted-foreground">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-primary/60" />
              <div>
                <p className="font-medium text-foreground/70 mb-0.5">
                  Running in demo mode
                </p>
                <p className="leading-relaxed">
                  These findings are based on demonstration policies that
                  include intentional security issues to showcase the scanner.{" "}
                  <Link href="/projects">
                    <a className="text-primary hover:underline">
                      Connect your Supabase project
                    </a>
                  </Link>{" "}
                  to scan your real policies.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

// ──────────────────────────────────────────────────────────
// Helper: insert section headers when showing all severities
// ──────────────────────────────────────────────────────────

function renderFindingsWithHeaders(
  findings: RiskFinding[],
  activeFilter: RiskLevel | "all",
): React.ReactNode[] {
  if (activeFilter !== "all") {
    return findings.map((f) => <FindingCard key={f.id} finding={f} />);
  }

  const nodes: React.ReactNode[] = [];
  let lastLevel: RiskLevel | null = null;

  for (const finding of findings) {
    if (finding.level !== lastLevel) {
      const cfg = LEVEL_CONFIG[finding.level];
      nodes.push(
        <div
          key={`header-${finding.level}`}
          className="flex items-center gap-2 pt-2 first:pt-0"
        >
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded border ${cfg.badge}`}
          >
            {cfg.icon}
            {cfg.label}
          </span>
          <div className="flex-1 h-px bg-border/30" />
        </div>,
      );
      lastLevel = finding.level;
    }
    nodes.push(<FindingCard key={finding.id} finding={finding} />);
  }

  return nodes;
}
