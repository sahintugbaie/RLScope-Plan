import React, { useState, useEffect, useCallback, useRef } from "react";
import { Link, useSearch } from "wouter";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import {
  FlaskConical,
  Play,
  RotateCcw,
  Cpu,
  Database,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  History,
  Loader2,
  AlertTriangle,
  Info,
  Plus,
  Trash2,
  User,
  Zap,
  Globe,
  Lightbulb,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PolicyChain } from "@/components/simulator/PolicyChain";
import { SqlTrace } from "@/components/simulator/SqlTrace";
import { RowPreview } from "@/components/simulator/RowPreview";
import { ExplainPane } from "@/components/simulator/ExplainPane";
import { DEMO_TABLES, DEMO_POLICIES, getDemoPoliciesForTable } from "@/lib/simulator/demoData";
import { runSimulation } from "@/lib/simulator/engine";
import type {
  RlsPolicy,
  SimulationResult,
  SqlCommand,
  HistoryEntry,
  TableMeta,
} from "@/lib/simulator/types";
import { useAuth } from "@/contexts/AuthContext";
import { useProject } from "@/contexts/ProjectContext";
import { apiFetch } from "@/lib/apiClient";

// ──────────────────────────────────────────────────────────
// Role definitions
// ──────────────────────────────────────────────────────────
const ROLES = [
  {
    id: "authenticated",
    label: "authenticated",
    description: "Logged-in users",
    icon: User,
    color: "text-blue-400 bg-blue-500/10 border-blue-500/20",
  },
  {
    id: "anon",
    label: "anon",
    description: "Anonymous / public",
    icon: Globe,
    color: "text-amber-400 bg-amber-500/10 border-amber-500/20",
  },
  {
    id: "service_role",
    label: "service_role",
    description: "Admin / RLS bypass",
    icon: Zap,
    color: "text-violet-400 bg-violet-500/10 border-violet-500/20",
  },
];

// ──────────────────────────────────────────────────────────
// Sample UUIDs
// ──────────────────────────────────────────────────────────
const SAMPLE_UIDS = [
  "usr_a1b2c3d4",
  "usr_xyz987654",
  "e3b0c442-98fc-1c14-b39f-a1c2d3e4f5",
  "00000000-0000-0000-0000-000000000000",
];

function randomUid(): string {
  const hex = () =>
    Math.floor(Math.random() * 0xffff)
      .toString(16)
      .padStart(4, "0");
  return `${hex()}${hex()}-${hex()}-${hex()}-${hex()}-${hex()}${hex()}${hex()}`;
}

// ──────────────────────────────────────────────────────────
// Verdict banner
// ──────────────────────────────────────────────────────────
function VerdictBanner({ result }: { result: SimulationResult }) {
  const { verdict, request, stats } = result;

  const config = {
    allowed: {
      bg: "from-emerald-500/10 via-emerald-500/5 to-transparent border-emerald-500/20",
      text: "text-emerald-400",
      glow: "shadow-emerald-500/20",
      label: "ACCESS GRANTED",
      dot: "bg-emerald-400 shadow-emerald-500/70",
    },
    denied: {
      bg: "from-red-500/10 via-red-500/5 to-transparent border-red-500/20",
      text: "text-red-400",
      glow: "shadow-red-500/20",
      label: "ACCESS DENIED",
      dot: "bg-red-400 shadow-red-500/70",
    },
    bypass: {
      bg: "from-violet-500/10 via-violet-500/5 to-transparent border-violet-500/20",
      text: "text-violet-400",
      glow: "shadow-violet-500/20",
      label: "RLS BYPASSED",
      dot: "bg-violet-400 shadow-violet-500/70",
    },
  }[verdict];

  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      className={`border bg-gradient-to-b ${config.bg} rounded-2xl p-6 text-center shadow-lg ${config.glow}`}
    >
      {/* Verdict label */}
      <div
        className={`inline-flex items-center gap-2.5 mb-3`}
      >
        <div
          className={`w-2.5 h-2.5 rounded-full ${config.dot} shadow-[0_0_12px_currentColor] animate-pulse`}
        />
        <span className={`text-3xl font-bold tracking-tight ${config.text}`}>
          {config.label}
        </span>
      </div>

      {/* Context line */}
      <p className="text-sm text-muted-foreground">
        as{" "}
        <span className="font-mono text-foreground font-semibold">
          {request.role}
        </span>
        {request.userId && request.role !== "anon" && (
          <>
            {" "}(uid:{" "}
            <span className="font-mono text-foreground/70 text-xs">
              {request.userId.length > 16
                ? `${request.userId.slice(0, 16)}…`
                : request.userId}
            </span>
            )
          </>
        )}{" "}
        on{" "}
        <span className="font-mono text-foreground font-semibold">
          {request.tableName}
        </span>
        <span className="font-mono text-muted-foreground">
          .{request.command}
        </span>
      </p>

      {/* Stats strip */}
      {verdict !== "bypass" && (
        <div className="flex items-center justify-center gap-5 mt-4 pt-4 border-t border-border/30 text-xs text-muted-foreground">
          <span>
            <span className="text-foreground font-semibold">{stats.total}</span>{" "}
            policies
          </span>
          <span className="w-px h-3 bg-border/50" />
          <span>
            <span className="text-emerald-400 font-semibold">{stats.passed}</span>{" "}
            passed
          </span>
          <span className="w-px h-3 bg-border/50" />
          <span>
            <span className="text-red-400 font-semibold">{stats.failed}</span>{" "}
            failed
          </span>
          <span className="w-px h-3 bg-border/50" />
          <span>
            <span className="text-muted-foreground font-semibold">{stats.skipped}</span>{" "}
            skipped
          </span>
        </div>
      )}
    </motion.div>
  );
}

// ──────────────────────────────────────────────────────────
// History mini-chip
// ──────────────────────────────────────────────────────────
function HistoryChip({
  entry,
  onClick,
}: {
  entry: HistoryEntry;
  onClick: () => void;
}) {
  const color =
    entry.result.verdict === "allowed"
      ? "border-emerald-500/20 text-emerald-400"
      : entry.result.verdict === "bypass"
        ? "border-violet-500/20 text-violet-400"
        : "border-red-500/20 text-red-400";

  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${color} bg-card/50 text-[11px] font-mono hover:bg-secondary/30 transition-colors whitespace-nowrap`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          entry.result.verdict === "allowed"
            ? "bg-emerald-400"
            : entry.result.verdict === "bypass"
              ? "bg-violet-400"
              : "bg-red-400"
        }`}
      />
      {entry.label}
    </button>
  );
}

// ──────────────────────────────────────────────────────────
// Main component
// ──────────────────────────────────────────────────────────
const DEFAULT_TABLE = "documents";
const DEFAULT_ACTION: SqlCommand = "SELECT";

export default function SimulatorPage() {
  // ── URL pre-population (from "Test in Simulator" links) ──
  const search = useSearch();

  // ── Auth + Project context ───────────────────────────────
  const { accessToken } = useAuth();
  const { activeProjectId } = useProject();

  // ── Config state (initialised from URL params if present) ─
  const VALID_COMMANDS: SqlCommand[] = ["SELECT", "INSERT", "UPDATE", "DELETE"];
  const [role, setRole] = useState(() => {
    const r = new URLSearchParams(search).get("role");
    return r ?? "authenticated";
  });
  const [userId, setUserId] = useState(SAMPLE_UIDS[0]);
  const [table, setTable] = useState(() => {
    const t = new URLSearchParams(search).get("table");
    return t ?? DEFAULT_TABLE;
  });
  const [action, setAction] = useState<SqlCommand>(() => {
    const c = new URLSearchParams(search).get("command");
    return c && (VALID_COMMANDS as string[]).includes(c) ? (c as SqlCommand) : DEFAULT_ACTION;
  });
  const [payloadText, setPayloadText] = useState(
    JSON.stringify(DEMO_TABLES[0].samplePayload, null, 2),
  );
  const [payloadError, setPayloadError] = useState<string | null>(null);
  const [showJwtClaims, setShowJwtClaims] = useState(false);
  const [jwtClaimsText, setJwtClaimsText] = useState("{}");
  const [jwtMode, setJwtMode] = useState<"form" | "raw">("form");
  // Form-mode fields (kept in sync with jwtClaimsText)
  const [jwtEmail, setJwtEmail] = useState("");
  const [jwtAppRole, setJwtAppRole] = useState("");
  const [jwtCustomClaims, setJwtCustomClaims] = useState<{ key: string; value: string }[]>([]);

  /** Rebuild jwtClaimsText from form fields. */
  const syncFormToJson = (
    email: string,
    appRole: string,
    custom: { key: string; value: string }[],
  ) => {
    const obj: Record<string, unknown> = {};
    if (email) obj["email"] = email;
    if (appRole) {
      obj["app_metadata"] = { role: appRole };
    }
    for (const { key, value } of custom) {
      if (key) {
        // Try to parse as JSON value, fall back to string
        try {
          obj[key] = JSON.parse(value);
        } catch {
          obj[key] = value;
        }
      }
    }
    setJwtClaimsText(JSON.stringify(obj, null, 2));
  };

  // ── Policy data ─────────────────────────────────────────
  const [policies, setPolicies] = useState<RlsPolicy[]>(DEMO_POLICIES);
  const [tables, setTables] = useState<TableMeta[]>(DEMO_TABLES);
  const [dataSource, setDataSource] = useState<"demo" | "api">("demo");
  const [loadingPolicies, setLoadingPolicies] = useState(false);
  const [policyError, setPolicyError] = useState<string | null>(null);

  // ── Simulation state ─────────────────────────────────────
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [activeTab, setActiveTab] = useState("chain");
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const payloadRef = useRef<HTMLTextAreaElement>(null);

  // ── Keyboard shortcut: Cmd/Ctrl + Enter ─────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        handleRunSimulation();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  // ── Sync payload when table or live policies change ──────
  //
  // Key insight: userId is intentionally excluded from the reset key so that
  // typing in the User ID field doesn't wipe out a payload the user has edited.
  // The payload IS rebuilt when the table changes or when live policies first
  // load for the selected table (dataSource + policy count for this table).
  const lastPayloadKeyRef = useRef('');

  useEffect(() => {
    const tablePoliciesForKey = policies.filter((p) => p.tableName === table);
    // Build a key that changes only when the table or its policy data changes,
    // NOT when just userId changes.
    const key = `${table}::${dataSource}::${tablePoliciesForKey.length}`;
    if (key === lastPayloadKeyRef.current) return;
    lastPayloadKeyRef.current = key;

    const meta =
      tables.find((t) => t.tableName === table) ??
      DEMO_TABLES.find((t) => t.tableName === table);
    if (!meta) return;

    // Start with the table's default sample payload
    const base: Record<string, unknown> = { ...meta.samplePayload };

    // For live mode: scan this table's policies for auth.uid() = col patterns
    // and pre-populate those columns with the current userId so the simulation
    // works correctly without requiring the user to manually edit the payload.
    if (dataSource === 'api') {
      for (const p of tablePoliciesForKey) {
        for (const exprStr of [p.usingExpression, p.checkExpression]) {
          if (!exprStr) continue;
          // auth.uid() = column
          const m1 = /auth\.uid\(\)\s*=\s*(\w+)/i.exec(exprStr);
          if (m1 && !(m1[1] in base)) base[m1[1]] = userId || '';
          // column = auth.uid()
          const m2 = /(\w+)\s*=\s*auth\.uid\(\)/i.exec(exprStr);
          if (m2 && !(m2[1] in base)) base[m2[1]] = userId || '';
        }
      }
    }

    setPayloadText(JSON.stringify(base, null, 2));
    setPayloadError(null);
  }, [table, tables, policies, dataSource, userId]);

  // ── Disable userId when anon / service_role ──────────────
  useEffect(() => {
    if (role === "anon") setUserId("");
    else if (role === "service_role") setUserId("");
    else if (!userId) setUserId(SAMPLE_UIDS[0]);
  }, [role]);

  // ── Policy fetching ─────────────────────────────────────
  const fetchPoliciesFromApi = useCallback(
    async (projectId: string) => {
      setLoadingPolicies(true);
      setPolicyError(null);
      try {
        const [policiesRes, tablesRes] = await Promise.all([
          apiFetch(`/api/projects/${projectId}/policies`),
          apiFetch(`/api/projects/${projectId}/tables`),
        ]);

        if (!policiesRes.ok) throw new Error(`HTTP ${policiesRes.status}`);

        const policiesData: Array<{
          schema: string;
          tableName: string;
          policyName: string;
          policyType: "PERMISSIVE" | "RESTRICTIVE";
          command: string;
          role: string;
          expression: string | null;
          checkExpression: string | null;
        }> = await policiesRes.json();

        const mapped: RlsPolicy[] = policiesData.map((p, idx) => ({
          id: `api_${idx}`,
          schemaName: p.schema ?? "public",
          tableName: p.tableName,
          policyName: p.policyName,
          policyType: p.policyType,
          command: p.command as RlsPolicy["command"],
          role: p.role ?? "public",
          usingExpression: p.expression ?? null,
          checkExpression: p.checkExpression ?? null,
        }));

        setPolicies(mapped);
        setDataSource("api");

        // Tables
        if (tablesRes.ok) {
          const tablesData: Array<{
            schema: string;
            name: string;
            estimatedRowCount: number | null;
            hasRls: boolean;
            rlsEnabled: boolean;
            policyCount: number;
          }> = await tablesRes.json();

          const mappedTables: TableMeta[] = tablesData.map((t) => ({
            schemaName: t.schema,
            tableName: t.name,
            hasRls: t.hasRls,
            rlsForced: false,
            policyCount: t.policyCount,
            samplePayload: { id: "example-id" },
          }));
          setTables(mappedTables.length > 0 ? mappedTables : DEMO_TABLES);
          if (
            mappedTables.length > 0 &&
            !mappedTables.find((t) => t.tableName === table)
          ) {
            setTable(mappedTables[0].tableName);
          }
        }
      } catch (err) {
        setPolicyError(
          err instanceof Error ? err.message : "Failed to load policies",
        );
        // Fall back to demo data
        setPolicies(DEMO_POLICIES);
        setTables(DEMO_TABLES);
        setDataSource("demo");
      } finally {
        setLoadingPolicies(false);
      }
    },
    [table],
  );

  // ── Auto-fetch when active project changes ───────────────
  useEffect(() => {
    if (activeProjectId && accessToken) {
      fetchPoliciesFromApi(activeProjectId);
    } else {
      // Revert to demo when no project is connected
      setPolicies(DEMO_POLICIES);
      setTables(DEMO_TABLES);
      setDataSource("demo");
      setPolicyError(null);
    }
  }, [activeProjectId, accessToken]);

  // ── Simulation ──────────────────────────────────────────
  const handleRunSimulation = useCallback(() => {
    if (isRunning) return;

    // Validate payload
    let payload: Record<string, unknown> = {};
    try {
      const raw = JSON.parse(payloadText);
      if (typeof raw !== "object" || Array.isArray(raw)) {
        throw new Error("Payload must be a JSON object");
      }
      payload = raw;
      setPayloadError(null);
    } catch (e) {
      setPayloadError(e instanceof Error ? e.message : "Invalid JSON");
      return;
    }

    let jwtClaims: Record<string, unknown> = {};
    try {
      jwtClaims = JSON.parse(jwtClaimsText) ?? {};
    } catch {
      jwtClaims = {};
    }

    setIsRunning(true);

    // Micro-delay for animation effect
    setTimeout(() => {
      const tablePolicies =
        dataSource === "demo"
          ? getDemoPoliciesForTable(table)
          : policies.filter((p) => p.tableName === table);

      const sim = runSimulation({
        policies: tablePolicies,
        command: action,
        tableName: table,
        role,
        userId,
        payload,
        jwtClaims,
        source: dataSource,
      });

      setResult(sim);
      setActiveTab("explain");

      // Add to history
      const label = `${role.slice(0, 4)}·${table.slice(0, 6)}·${action}`;
      setHistory((prev) => [
        { result: sim, label },
        ...prev.slice(0, 7),
      ]);

      setIsRunning(false);
    }, 300);
  }, [
    isRunning,
    payloadText,
    jwtClaimsText,
    role,
    userId,
    table,
    action,
    policies,
    dataSource,
  ]);

  const handleReset = () => {
    setResult(null);
    setPayloadError(null);
  };

  const handleHistoryReplay = (entry: HistoryEntry) => {
    setResult(entry.result);
    setRole(entry.result.request.role);
    setUserId(entry.result.request.userId);
    setTable(entry.result.request.tableName);
    setAction(entry.result.request.command);
    setPayloadText(
      JSON.stringify(entry.result.request.payload, null, 2),
    );
    setActiveTab("chain");
  };

  const tableOptions = tables.length > 0 ? tables : DEMO_TABLES;

  return (
    <DashboardLayout>
      {/* ── Page header ─────────────────────────────────── */}
      <header className="h-14 border-b border-border bg-card/50 px-6 flex items-center justify-between sticky top-0 z-30 backdrop-blur-xl shrink-0">
        <div className="flex items-center gap-2.5">
          <FlaskConical className="w-5 h-5 text-primary" />
          <h1 className="text-base font-bold tracking-tight">
            Policy Simulator
          </h1>
          {/* Mode badge */}
          <span
            className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
              dataSource === "api"
                ? "bg-primary/10 text-primary border-primary/20"
                : "bg-secondary/60 text-muted-foreground border-border/50"
            }`}
          >
            {dataSource === "api" ? "Live" : "Demo"}
          </span>
          {loadingPolicies && (
            <Loader2 className="w-4 h-4 text-muted-foreground animate-spin" />
          )}
        </div>

        <div className="flex items-center gap-2">
          {dataSource === "demo" && (
            <Link href="/projects">
              <a className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-3 py-1.5 rounded-md hover:bg-secondary/50 transition-colors border border-border/50">
                <Plus className="w-3.5 h-3.5" />
                Connect project for live data
              </a>
            </Link>
          )}
          {result && (
            <button
              onClick={handleReset}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-3 py-1.5 rounded-md hover:bg-secondary/50 transition-colors"
              data-testid="btn-reset-simulation"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}
        </div>
      </header>

      {/* ── Main layout ─────────────────────────────────── */}
      <div className="flex h-[calc(100dvh-3.5rem)] overflow-hidden">
        {/* ════════════════════════════════════════════════
            LEFT PANEL — Request Builder
        ════════════════════════════════════════════════ */}
        <div className="w-[38%] min-w-[300px] max-w-[440px] border-r border-border bg-card flex flex-col h-full overflow-y-auto shrink-0">
          <div className="p-5 space-y-5">
            {/* Policy source error */}
            {policyError && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-500/8 border border-amber-500/20 text-xs text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">Could not load live policies</p>
                  <p className="text-amber-300/70 mt-0.5">{policyError} — using demo data</p>
                </div>
              </div>
            )}

            {/* ── Section: Role ──────────────────────────── */}
            <div className="space-y-2.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Role
              </label>
              <div className="space-y-1.5">
                {ROLES.map((r) => {
                  const Icon = r.icon;
                  const isActive = role === r.id;
                  return (
                    <button
                      key={r.id}
                      onClick={() => setRole(r.id)}
                      data-testid={`btn-role-${r.id}`}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg border text-left transition-all ${
                        isActive
                          ? `${r.color} border-current/30 shadow-sm`
                          : "bg-background/50 border-border/50 hover:border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? "" : "text-muted-foreground"}`} />
                      <div className="flex-1 min-w-0">
                        <div className={`text-xs font-mono font-semibold ${isActive ? "" : "text-foreground/80"}`}>
                          {r.label}
                        </div>
                        <div className="text-[10px] text-muted-foreground/70 mt-0.5">
                          {r.description}
                        </div>
                      </div>
                      {isActive && (
                        <div className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
                      )}
                    </button>
                  );
                })}

                {/* Custom role input */}
                {!ROLES.find((r) => r.id === role) && (
                  <div className="px-3.5 py-2.5 rounded-lg border border-primary/30 bg-primary/5 text-xs font-mono text-primary">
                    custom: {role}
                  </div>
                )}
              </div>
            </div>

            {/* ── Section: User ID ───────────────────────── */}
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                User ID{" "}
                <span className="normal-case font-normal text-muted-foreground/60">
                  (auth.uid())
                </span>
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="e.g. usr_a1b2c3d4"
                  disabled={role === "anon" || role === "service_role"}
                  className="flex-1 bg-background border border-border rounded-md px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary font-mono disabled:opacity-40 transition-opacity"
                  data-testid="input-sim-userid"
                />
                <button
                  onClick={() => setUserId(randomUid())}
                  disabled={role === "anon" || role === "service_role"}
                  className="px-3 py-2 bg-secondary border border-border rounded-md text-xs font-medium hover:bg-secondary/70 disabled:opacity-40 transition-colors whitespace-nowrap"
                  data-testid="btn-sim-generate-uuid"
                >
                  Random
                </button>
              </div>

              {/* Quick-pick sample UIDs */}
              {role === "authenticated" && (
                <div className="flex gap-1.5 flex-wrap">
                  {SAMPLE_UIDS.slice(0, 2).map((uid) => (
                    <button
                      key={uid}
                      onClick={() => setUserId(uid)}
                      className={`text-[10px] px-2 py-0.5 rounded border font-mono transition-colors ${
                        userId === uid
                          ? "border-primary/30 bg-primary/10 text-primary"
                          : "border-border/50 text-muted-foreground hover:text-foreground hover:border-border"
                      }`}
                    >
                      {uid}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* ── Section: Target ────────────────────────── */}
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Table
              </label>
              <select
                value={table}
                onChange={(e) => setTable(e.target.value)}
                className="w-full bg-background border border-border rounded-md px-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                data-testid="select-sim-table"
              >
                {tableOptions.map((t) => (
                  <option key={t.tableName} value={t.tableName}>
                    {t.schemaName !== "public" ? `${t.schemaName}.` : ""}
                    {t.tableName}
                    {t.policyCount > 0 ? ` (${t.policyCount})` : ""}
                  </option>
                ))}
              </select>

              {/* Policy count for selected table */}
              {(() => {
                const tablePolicies =
                  dataSource === "demo"
                    ? getDemoPoliciesForTable(table)
                    : policies.filter((p) => p.tableName === table);
                return (
                  <p className="text-[11px] text-muted-foreground/70">
                    {tablePolicies.length} polic
                    {tablePolicies.length === 1 ? "y" : "ies"} loaded for this
                    table
                    {dataSource === "demo" && (
                      <span className="ml-1 text-amber-400/70">(demo)</span>
                    )}
                  </p>
                );
              })()}
            </div>

            {/* ── Section: Action ────────────────────────── */}
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Operation
              </label>
              <div className="grid grid-cols-4 gap-1 p-1 bg-background border border-border rounded-lg">
                {(["SELECT", "INSERT", "UPDATE", "DELETE"] as SqlCommand[]).map(
                  (act) => (
                    <button
                      key={act}
                      onClick={() => setAction(act)}
                      className={`py-1.5 text-[11px] font-bold rounded-md transition-all ${
                        action === act
                          ? act === "DELETE"
                            ? "bg-red-500/15 border border-red-500/20 text-red-400 shadow-sm"
                            : act === "INSERT"
                              ? "bg-emerald-500/15 border border-emerald-500/20 text-emerald-400 shadow-sm"
                              : act === "UPDATE"
                                ? "bg-amber-500/15 border border-amber-500/20 text-amber-400 shadow-sm"
                                : "bg-primary/15 border border-primary/20 text-primary shadow-sm"
                          : "text-muted-foreground hover:text-foreground hover:bg-secondary/50"
                      }`}
                      data-testid={`btn-sim-action-${act.toLowerCase()}`}
                    >
                      {act}
                    </button>
                  ),
                )}
              </div>
            </div>

            {/* ── Section: Payload ───────────────────────── */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {action === "INSERT" ? "New Row" : action === "UPDATE" ? "Updated Row" : "Row Data"}
                  <span className="normal-case font-normal ml-1 text-muted-foreground/60">
                    (JSON)
                  </span>
                </label>
                <button
                  onClick={() => {
                    const meta =
                      tables.find((t) => t.tableName === table) ??
                      DEMO_TABLES.find((t) => t.tableName === table);
                    if (meta) {
                      setPayloadText(JSON.stringify(meta.samplePayload, null, 2));
                      setPayloadError(null);
                    }
                  }}
                  className="text-[10px] text-primary hover:underline"
                  data-testid="btn-sim-load-example"
                >
                  Load example
                </button>
              </div>
              <div className="relative">
                <textarea
                  ref={payloadRef}
                  value={payloadText}
                  onChange={(e) => {
                    setPayloadText(e.target.value);
                    try {
                      JSON.parse(e.target.value);
                      setPayloadError(null);
                    } catch {
                      // don't show error while typing
                    }
                  }}
                  onBlur={() => {
                    try {
                      JSON.parse(payloadText);
                      setPayloadError(null);
                    } catch (e) {
                      setPayloadError(
                        e instanceof Error ? e.message : "Invalid JSON",
                      );
                    }
                  }}
                  className={`w-full h-44 bg-background border rounded-md p-3.5 text-xs font-mono focus:outline-none focus:ring-1 resize-none leading-relaxed ${
                    payloadError
                      ? "border-red-500/50 focus:ring-red-500/50"
                      : "border-border focus:ring-primary"
                  }`}
                  data-testid="textarea-sim-payload"
                  spellCheck={false}
                />
              </div>
              {payloadError && (
                <p className="text-[11px] text-red-400 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  {payloadError}
                </p>
              )}
            </div>

            {/* ── Section: JWT Claims ────────────────────── */}
            <div className="space-y-2">
              <button
                onClick={() => setShowJwtClaims((v) => !v)}
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                data-testid="btn-sim-toggle-jwt"
              >
                {showJwtClaims ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
                JWT Claims
                <span className="text-muted-foreground/50 font-normal">
                  — auth.jwt() / auth.role()
                </span>
                {jwtClaimsText !== "{}" && jwtClaimsText !== "" && (
                  <span className="ml-1 w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                )}
              </button>
              <AnimatePresence>
                {showJwtClaims && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="space-y-3 pt-1">
                      {/* Presets */}
                      <div className="space-y-1.5">
                        <p className="text-[10px] text-muted-foreground/60 uppercase tracking-wider font-semibold">
                          Quick Presets
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            { label: "Standard User", claims: {} },
                            {
                              label: "Admin",
                              claims: { app_metadata: { role: "admin" } },
                            },
                            {
                              label: "Org Member",
                              claims: {
                                app_metadata: { org_id: "org_123", role: "member" },
                              },
                            },
                          ].map(({ label, claims }) => {
                            const json = JSON.stringify(claims, null, 2);
                            const isActive = jwtClaimsText === json ||
                              (label === "Standard User" && (jwtClaimsText === "{}" || jwtClaimsText === ""));
                            return (
                              <button
                                key={label}
                                onClick={() => {
                                  setJwtClaimsText(json);
                                  setJwtMode("raw");
                                }}
                                className={`text-[10px] px-2.5 py-1 rounded-md border font-medium transition-colors ${
                                  isActive
                                    ? "border-primary/30 bg-primary/10 text-primary"
                                    : "border-border/50 text-muted-foreground hover:text-foreground hover:border-border"
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Mode toggle */}
                      <div className="flex items-center gap-1 p-0.5 bg-background border border-border rounded-lg w-fit">
                        {(["form", "raw"] as const).map((m) => (
                          <button
                            key={m}
                            onClick={() => setJwtMode(m)}
                            className={`text-[10px] px-2.5 py-1 rounded-md transition-colors font-medium capitalize ${
                              jwtMode === m
                                ? "bg-secondary text-foreground"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {m === "form" ? "Fields" : "Raw JSON"}
                          </button>
                        ))}
                      </div>

                      {/* Form mode */}
                      {jwtMode === "form" && (
                        <div className="space-y-2.5">
                          {/* email */}
                          <div className="space-y-1">
                            <label className="text-[10px] text-muted-foreground/70 font-mono">
                              email
                            </label>
                            <input
                              type="text"
                              value={jwtEmail}
                              placeholder="alice@example.com"
                              onChange={(e) => {
                                setJwtEmail(e.target.value);
                                syncFormToJson(e.target.value, jwtAppRole, jwtCustomClaims);
                              }}
                              className="w-full bg-background border border-border rounded-md px-3 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                          </div>

                          {/* app_metadata.role */}
                          <div className="space-y-1">
                            <label className="text-[10px] text-muted-foreground/70 font-mono">
                              app_metadata.role
                            </label>
                            <input
                              type="text"
                              value={jwtAppRole}
                              placeholder="admin, member, viewer…"
                              onChange={(e) => {
                                setJwtAppRole(e.target.value);
                                syncFormToJson(jwtEmail, e.target.value, jwtCustomClaims);
                              }}
                              className="w-full bg-background border border-border rounded-md px-3 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                            <p className="text-[10px] text-muted-foreground/50">
                              Resolves{" "}
                              <code className="font-mono">
                                (auth.jwt()-&gt;'app_metadata')&gt;&gt;'role'
                              </code>
                            </p>
                          </div>

                          {/* Custom key-value pairs */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] text-muted-foreground/70 uppercase tracking-wider font-semibold">
                                Custom Claims
                              </label>
                              <button
                                onClick={() => {
                                  const next = [...jwtCustomClaims, { key: "", value: "" }];
                                  setJwtCustomClaims(next);
                                  syncFormToJson(jwtEmail, jwtAppRole, next);
                                }}
                                className="text-[10px] text-primary hover:underline flex items-center gap-0.5"
                              >
                                <Plus className="w-3 h-3" /> Add
                              </button>
                            </div>
                            {jwtCustomClaims.map((claim, idx) => (
                              <div key={idx} className="flex gap-1.5">
                                <input
                                  type="text"
                                  value={claim.key}
                                  placeholder="key"
                                  onChange={(e) => {
                                    const next = jwtCustomClaims.map((c, i) =>
                                      i === idx ? { ...c, key: e.target.value } : c,
                                    );
                                    setJwtCustomClaims(next);
                                    syncFormToJson(jwtEmail, jwtAppRole, next);
                                  }}
                                  className="flex-1 min-w-0 bg-background border border-border rounded-md px-2 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                                />
                                <input
                                  type="text"
                                  value={claim.value}
                                  placeholder="value"
                                  onChange={(e) => {
                                    const next = jwtCustomClaims.map((c, i) =>
                                      i === idx ? { ...c, value: e.target.value } : c,
                                    );
                                    setJwtCustomClaims(next);
                                    syncFormToJson(jwtEmail, jwtAppRole, next);
                                  }}
                                  className="flex-1 min-w-0 bg-background border border-border rounded-md px-2 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                                />
                                <button
                                  onClick={() => {
                                    const next = jwtCustomClaims.filter(
                                      (_, i) => i !== idx,
                                    );
                                    setJwtCustomClaims(next);
                                    syncFormToJson(jwtEmail, jwtAppRole, next);
                                  }}
                                  className="p-1.5 text-muted-foreground hover:text-red-400 transition-colors shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Raw JSON mode */}
                      {jwtMode === "raw" && (
                        <div className="space-y-1">
                          <textarea
                            value={jwtClaimsText}
                            onChange={(e) => setJwtClaimsText(e.target.value)}
                            className="w-full h-28 bg-background border border-border rounded-md p-3 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                            data-testid="textarea-sim-jwt-claims"
                            spellCheck={false}
                          />
                          <p className="text-[10px] text-muted-foreground/60">
                            Injected into{" "}
                            <code className="font-mono">auth.jwt()</code> and{" "}
                            <code className="font-mono">auth.role()</code> expressions
                          </p>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* ── Run button (sticky bottom) ─────────────────── */}
          <div className="sticky bottom-0 p-4 border-t border-border/50 bg-card/90 backdrop-blur-md space-y-2.5 mt-auto">
            <button
              onClick={handleRunSimulation}
              disabled={isRunning || !!payloadError}
              className="w-full flex items-center justify-center gap-2.5 bg-primary text-primary-foreground py-2.5 rounded-lg hover:bg-primary/90 active:scale-[0.99] transition-all font-semibold text-sm shadow-lg shadow-primary/25 disabled:opacity-60"
              data-testid="btn-run-simulation"
            >
              {isRunning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              Run Simulation
              <kbd className="ml-auto text-[10px] font-mono opacity-60 bg-white/10 px-1.5 py-0.5 rounded">
                ⌘↵
              </kbd>
            </button>

            {/* History chips */}
            {history.length > 0 && (
              <div>
                <div className="flex items-center gap-1 mb-1.5">
                  <History className="w-3 h-3 text-muted-foreground/60" />
                  <span className="text-[10px] text-muted-foreground/60 uppercase tracking-wider">
                    History
                  </span>
                </div>
                <div className="flex gap-1.5 flex-wrap">
                  {history.map((entry, idx) => (
                    <HistoryChip
                      key={`${entry.result.id}-${idx}`}
                      entry={entry}
                      onClick={() => handleHistoryReplay(entry)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ════════════════════════════════════════════════
            RIGHT PANEL — Results
        ════════════════════════════════════════════════ */}
        <div className="flex-1 flex flex-col h-full overflow-hidden bg-background">
          <AnimatePresence mode="wait">
            {!result ? (
              /* ── Empty state ──────────────────────────── */
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex-1 flex flex-col items-center justify-center p-8 text-center"
              >
                <div className="w-20 h-20 rounded-3xl bg-secondary/60 flex items-center justify-center mb-5 border border-border/50">
                  <FlaskConical className="w-10 h-10 text-muted-foreground/50" />
                </div>
                <h3 className="text-lg font-semibold text-foreground mb-2">
                  Ready to simulate
                </h3>
                <p className="text-sm text-muted-foreground max-w-sm leading-relaxed mb-6">
                  Configure your request on the left, then click{" "}
                  <strong className="text-foreground">Run Simulation</strong> to
                  see a step-by-step evaluation of your RLS policies.
                </p>
                <div className="space-y-2 text-xs text-muted-foreground/70 text-left bg-secondary/30 border border-border/30 rounded-xl p-4 max-w-xs w-full">
                  <div className="flex items-center gap-2">
                    <Cpu className="w-3.5 h-3.5 text-primary/70" />
                    <span>Evaluates all matching policies</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Database className="w-3.5 h-3.5 text-primary/70" />
                    <span>Resolves expression values from your row data</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Info className="w-3.5 h-3.5 text-primary/70" />
                    <span>Explains exactly which policy allowed or denied</span>
                  </div>
                </div>
              </motion.div>
            ) : (
              /* ── Results ──────────────────────────────── */
              <motion.div
                key={result.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex-1 overflow-y-auto"
              >
                <div className="p-6 space-y-5 max-w-3xl mx-auto">
                  {/* Verdict banner */}
                  <VerdictBanner result={result} />

                  {/* Tabs */}
                  <Tabs
                    value={activeTab}
                    onValueChange={setActiveTab}
                    className="w-full"
                  >
                    <TabsList className="bg-card border border-border mb-4">
                      <TabsTrigger
                        value="explain"
                        className="flex items-center gap-1.5 text-xs"
                        data-testid="tab-sim-explain"
                      >
                        <Lightbulb className="w-3.5 h-3.5" />
                        Explain
                      </TabsTrigger>
                      <TabsTrigger
                        value="chain"
                        className="flex items-center gap-1.5 text-xs"
                        data-testid="tab-sim-chain"
                      >
                        <Cpu className="w-3.5 h-3.5" />
                        Policy Chain
                      </TabsTrigger>
                      <TabsTrigger
                        value="sql"
                        className="flex items-center gap-1.5 text-xs"
                        data-testid="tab-sim-sql"
                      >
                        <Database className="w-3.5 h-3.5" />
                        SQL Trace
                      </TabsTrigger>
                      <TabsTrigger
                        value="rows"
                        className="flex items-center gap-1.5 text-xs"
                        data-testid="tab-sim-rows"
                      >
                        <FlaskConical className="w-3.5 h-3.5" />
                        Row Data
                      </TabsTrigger>
                    </TabsList>

                    {/* Explain Mode */}
                    <TabsContent value="explain" className="outline-none mt-0">
                      <ExplainPane result={result} />
                    </TabsContent>

                    {/* Policy Chain */}
                    <TabsContent value="chain" className="outline-none mt-0">
                      <PolicyChain result={result} />
                    </TabsContent>

                    {/* SQL Trace */}
                    <TabsContent value="sql" className="outline-none mt-0">
                      <div className="space-y-3">
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          This is the effective SQL that PostgreSQL would execute
                          to enforce Row Level Security for this request. The
                          USING/WITH CHECK clauses from matching PERMISSIVE
                          policies are combined with OR; RESTRICTIVE policies use
                          AND.
                        </p>
                        <SqlTrace trace={result.sqlTrace} />
                      </div>
                    </TabsContent>

                    {/* Row Data */}
                    <TabsContent value="rows" className="outline-none mt-0">
                      <RowPreview result={result} />
                    </TabsContent>
                  </Tabs>

                  {/* Demo mode info */}
                  {result.source === "demo" && (
                    <div className="flex items-start gap-3 p-3.5 rounded-xl bg-secondary/30 border border-border/40 text-xs text-muted-foreground">
                      <Info className="w-4 h-4 shrink-0 mt-0.5 text-primary/60" />
                      <div>
                        <p className="font-medium text-foreground/70 mb-0.5">
                          Running in demo mode
                        </p>
                        <p className="leading-relaxed">
                          These are built-in demonstration policies that
                          represent common Supabase RLS patterns.{" "}
                          <Link href="/projects">
                            <a className="text-primary hover:underline">
                              Connect your Supabase project
                            </a>
                          </Link>{" "}
                          to simulate your real policies.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </DashboardLayout>
  );
}
