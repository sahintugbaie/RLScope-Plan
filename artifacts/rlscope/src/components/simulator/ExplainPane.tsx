/**
 * ExplainPane — step-by-step plain-language explanation of a simulation result.
 *
 * Three numbered sections:
 *   ① Session Context   — auth.uid(), auth.role(), JWT claims, row payload
 *   ② Policy Evaluation — USING / WITH CHECK breakdown per policy, verdict reason
 *   ③ Final Decision    — overall verdict with the exact reason and responsible policy
 *
 * All data comes from SimulationResult; no engine changes are needed.
 * ExpressionBreakdown is reused for clause-level rendering (unchanged).
 */
import React from "react";
import {
  CheckCircle2,
  XCircle,
  HelpCircle,
  Minus,
  Zap,
  ChevronRight,
} from "lucide-react";
import type { PolicyEvalResult, SimulationResult } from "@/lib/simulator/types";
import { ExpressionBreakdown } from "./ExpressionBreakdown";

// ──────────────────────────────────────────────────────────
// Small helpers
// ──────────────────────────────────────────────────────────

function SectionHeader({ step, title }: { step: number; title: string }) {
  return (
    <div className="flex items-center gap-2.5 mb-3">
      <span className="w-5 h-5 rounded-full bg-primary/15 border border-primary/25 text-[10px] font-bold text-primary flex items-center justify-center shrink-0">
        {step}
      </span>
      <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
        {title}
      </h3>
    </div>
  );
}

/** A compact key → value row used in the context and JWT tables. */
function KVRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-baseline gap-3 py-1 border-b border-border/20 last:border-0">
      <span className="text-[11px] text-muted-foreground/70 w-36 shrink-0 font-mono truncate">
        {label}
      </span>
      <span className="text-[11px] text-foreground flex-1 min-w-0 font-mono break-all">
        {value}
      </span>
    </div>
  );
}

/** Flatten nested JWT object into dotted-path rows for display. */
function flattenJwt(
  claims: Record<string, unknown>,
  prefix = "",
): { path: string; value: string }[] {
  const out: { path: string; value: string }[] = [];
  for (const [k, v] of Object.entries(claims)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      out.push(...flattenJwt(v as Record<string, unknown>, path));
    } else {
      out.push({ path, value: JSON.stringify(v) });
    }
  }
  return out;
}

function verdictTextColor(verdict: PolicyEvalResult["verdict"]) {
  if (verdict === "pass") return "text-emerald-400";
  if (verdict === "fail") return "text-red-400";
  if (verdict === "bypass") return "text-violet-400";
  return "text-muted-foreground";
}

function VerdictIcon({ verdict }: { verdict: PolicyEvalResult["verdict"] }) {
  if (verdict === "pass")
    return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
  if (verdict === "fail")
    return <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />;
  if (verdict === "skip" || verdict === "bypass")
    return <Minus className="w-3.5 h-3.5 text-muted-foreground shrink-0" />;
  return <HelpCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
}

// ──────────────────────────────────────────────────────────
// Section 1 — Session Context
// ──────────────────────────────────────────────────────────

function ContextSection({ result }: { result: SimulationResult }) {
  const { request } = result;
  const jwtEntries = flattenJwt(request.jwtClaims);
  const payloadEntries = Object.entries(request.payload);

  return (
    <div className="rounded-xl border border-border/50 bg-card/50 p-4">
      <SectionHeader step={1} title="Session Context" />

      {/* Core identifiers */}
      <div className="rounded-lg bg-secondary/30 border border-border/30 px-3 py-1 mb-4">
        <KVRow
          label="auth.uid()"
          value={request.userId || "(empty — anonymous)"}
        />
        <KVRow label="auth.role()" value={request.role} />
        <KVRow
          label="operation"
          value={`${request.tableName} · ${request.command}`}
        />
      </div>

      {/* JWT claims — what auth.jwt() resolves to */}
      <div className="mb-4">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 mb-1.5">
          JWT Claims{" "}
          <span className="normal-case font-normal">— resolves auth.jwt()</span>
        </p>
        {jwtEntries.length === 0 ? (
          <p className="text-[11px] text-muted-foreground/50 italic px-1">
            No claims set — auth.jwt() expressions will not match
          </p>
        ) : (
          <div className="rounded-lg bg-violet-500/5 border border-violet-500/15 px-3 py-1">
            {jwtEntries.map(({ path, value }) => (
              <KVRow key={path} label={path} value={value} />
            ))}
          </div>
        )}
      </div>

      {/* Row payload — what NEW.* / OLD.* resolves to */}
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 mb-1.5">
          Row Values{" "}
          <span className="normal-case font-normal">— resolves column references</span>
        </p>
        {payloadEntries.length === 0 ? (
          <p className="text-[11px] text-muted-foreground/50 italic px-1">
            Empty payload — column comparisons will be indeterminate
          </p>
        ) : (
          <div className="rounded-lg bg-sky-500/5 border border-sky-500/15 px-3 py-1">
            {payloadEntries.map(([k, v]) => (
              <KVRow key={k} label={k} value={JSON.stringify(v)} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// Section 2 — Per-policy evaluation
// ──────────────────────────────────────────────────────────

function PolicyStep({
  evalResult,
  index,
}: {
  evalResult: PolicyEvalResult;
  index: number;
}) {
  const {
    policy,
    applicable,
    verdict,
    verdictReason,
    usingResult,
    checkResult,
    inapplicableReason,
  } = evalResult;

  const borderColor =
    verdict === "pass"
      ? "border-emerald-500/20"
      : verdict === "fail"
        ? "border-red-500/20"
        : "border-border/40";

  const stepBg =
    verdict === "pass"
      ? "bg-emerald-500/5"
      : verdict === "fail"
        ? "bg-red-500/5"
        : "";

  const stepNumCls =
    verdict === "pass"
      ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
      : verdict === "fail"
        ? "bg-red-500/10 border-red-500/20 text-red-400"
        : "bg-secondary border-border text-muted-foreground";

  /* Whether this command ever uses USING / CHECK */
  const cmd = policy.command;
  const couldUseUsing =
    cmd === "SELECT" || cmd === "UPDATE" || cmd === "DELETE" || cmd === "ALL";
  const couldUseCheck =
    cmd === "INSERT" || cmd === "UPDATE" || cmd === "ALL";

  return (
    <div
      className={`rounded-xl border ${borderColor} ${stepBg} overflow-hidden`}
    >
      {/* Header row */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border/20">
        <span
          className={`w-6 h-6 rounded-full border flex items-center justify-center text-[10px] font-bold shrink-0 ${stepNumCls}`}
        >
          {index + 1}
        </span>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-mono font-semibold text-foreground">
              {policy.policyName}
            </span>
            <span
              className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                policy.policyType === "PERMISSIVE"
                  ? "text-blue-400 border-blue-500/20 bg-blue-500/8"
                  : "text-orange-400 border-orange-500/20 bg-orange-500/8"
              }`}
            >
              {policy.policyType}
            </span>
            <span className="text-[9px] font-mono text-muted-foreground/60">
              {policy.command} · {policy.role}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <VerdictIcon verdict={verdict} />
          <span
            className={`text-[10px] font-bold uppercase ${verdictTextColor(verdict)}`}
          >
            {verdict === "skip"
              ? "SKIP"
              : verdict === "pass"
                ? "PASS"
                : verdict === "fail"
                  ? "FAIL"
                  : "INDET"}
          </span>
        </div>
      </div>

      {/* Inapplicable — single-line reason */}
      {!applicable && (
        <p className="px-4 py-2.5 text-[11px] text-muted-foreground/60 italic">
          {inapplicableReason}
        </p>
      )}

      {/* Applicable — full breakdown */}
      {applicable && (
        <div className="px-4 py-3.5 space-y-4">
          {/* ── USING expression ── */}
          {usingResult ? (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 mb-2">
                USING expression
                <span className="ml-1.5 font-normal normal-case text-muted-foreground/40">
                  — controls row visibility
                </span>
              </p>
              <ExpressionBreakdown label="USING" exprResult={usingResult} />
            </div>
          ) : (
            couldUseUsing && (
              <p className="text-[11px] text-muted-foreground/50 italic">
                No USING expression — policy applies to all rows unconditionally
              </p>
            )
          )}

          {/* ── WITH CHECK expression ── */}
          {checkResult ? (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 mb-2">
                WITH CHECK expression
                <span className="ml-1.5 font-normal normal-case text-muted-foreground/40">
                  — validates new row data
                </span>
              </p>
              <ExpressionBreakdown label="WITH CHECK" exprResult={checkResult} />
            </div>
          ) : (
            couldUseCheck && (
              <p className="text-[11px] text-muted-foreground/50 italic">
                No WITH CHECK expression — new row data is accepted unconditionally
              </p>
            )
          )}

          {/* ── Verdict reason ── */}
          <div
            className={`rounded-lg px-3 py-2.5 border text-[11px] leading-relaxed flex items-start gap-2 ${
              verdict === "pass"
                ? "bg-emerald-500/8 border-emerald-500/20 text-emerald-300/90"
                : verdict === "fail"
                  ? "bg-red-500/8 border-red-500/20 text-red-300/90"
                  : "bg-secondary/50 border-border/30 text-muted-foreground"
            }`}
          >
            <ChevronRight className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-60" />
            <span>{verdictReason}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function PolicyEvalSection({ result }: { result: SimulationResult }) {
  const { policyResults, stats } = result;

  const sectionTitle =
    stats.total === 0
      ? "Policy Evaluation"
      : `Policy Evaluation — ${stats.applicable} applicable of ${stats.total}`;

  return (
    <div className="rounded-xl border border-border/50 bg-card/50 p-4">
      <SectionHeader step={2} title={sectionTitle} />

      {policyResults.length === 0 ? (
        <p className="text-[11px] text-muted-foreground/60 italic">
          No policies found for table "{result.request.tableName}". Access is
          denied by default when no policies exist.
        </p>
      ) : (
        <div className="space-y-3">
          {policyResults.map((r, idx) => (
            <PolicyStep key={r.policy.id} evalResult={r} index={idx} />
          ))}
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// Section 3 — Final Decision
// ──────────────────────────────────────────────────────────

function FinalDecision({ result }: { result: SimulationResult }) {
  const { verdict, verdictReason, policyResults } = result;
  const isAllowed = verdict === "allowed";

  const containerCls = isAllowed
    ? "border-emerald-500/25 bg-emerald-500/5"
    : "border-red-500/25 bg-red-500/5";
  const titleCls = isAllowed ? "text-emerald-400" : "text-red-400";
  const Icon = isAllowed ? CheckCircle2 : XCircle;

  /* Which PERMISSIVE policies granted access */
  const grantors = policyResults.filter(
    (r) =>
      r.applicable &&
      r.verdict === "pass" &&
      r.policy.policyType === "PERMISSIVE",
  );
  /* Which RESTRICTIVE policy blocked */
  const restrictiveBlocker = policyResults.find(
    (r) =>
      r.applicable &&
      r.verdict === "fail" &&
      r.policy.policyType === "RESTRICTIVE",
  );
  /* PERMISSIVE policies that failed (causing denial without a restrictive block) */
  const failedPermissive = policyResults.filter(
    (r) =>
      r.applicable &&
      r.verdict === "fail" &&
      r.policy.policyType === "PERMISSIVE",
  );

  return (
    <div className={`rounded-xl border ${containerCls} p-4`}>
      {/* Section header */}
      <div className="flex items-center gap-2.5 mb-3">
        <span
          className={`w-5 h-5 rounded-full border text-[10px] font-bold flex items-center justify-center shrink-0 ${
            isAllowed
              ? "bg-emerald-500/15 border-emerald-500/25 text-emerald-400"
              : "bg-red-500/15 border-red-500/25 text-red-400"
          }`}
        >
          3
        </span>
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
          Final Decision
        </h3>
      </div>

      {/* Verdict headline */}
      <div className="flex items-center gap-2.5 mb-2">
        <Icon className={`w-5 h-5 ${titleCls}`} />
        <span className={`text-base font-bold tracking-tight ${titleCls}`}>
          {isAllowed ? "ACCESS GRANTED" : "ACCESS DENIED"}
        </span>
      </div>

      {/* Reason prose */}
      <p className="text-[11px] text-muted-foreground leading-relaxed mb-4">
        {verdictReason}
      </p>

      {/* Contributing policies */}
      {isAllowed && grantors.length > 0 && (
        <div className="space-y-1 mb-4">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">
            Granted by
          </p>
          {grantors.map((r) => (
            <div
              key={r.policy.id}
              className="flex items-center gap-2 text-[11px] text-emerald-300/80"
            >
              <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
              <span className="font-mono">{r.policy.policyName}</span>
              <span className="text-muted-foreground/40">PERMISSIVE</span>
            </div>
          ))}
        </div>
      )}

      {!isAllowed && restrictiveBlocker && (
        <div className="space-y-1 mb-4">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">
            Blocked by
          </p>
          <div className="flex items-center gap-2 text-[11px] text-red-300/80">
            <XCircle className="w-3 h-3 text-red-400 shrink-0" />
            <span className="font-mono">{restrictiveBlocker.policy.policyName}</span>
            <span className="text-muted-foreground/40">RESTRICTIVE</span>
          </div>
        </div>
      )}

      {!isAllowed && failedPermissive.length > 0 && !restrictiveBlocker && (
        <div className="space-y-1 mb-4">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">
            Policies that evaluated to FALSE
          </p>
          {failedPermissive.map((r) => (
            <div
              key={r.policy.id}
              className="flex items-center gap-2 text-[11px] text-red-300/80"
            >
              <XCircle className="w-3 h-3 text-red-400 shrink-0" />
              <span className="font-mono">{r.policy.policyName}</span>
            </div>
          ))}
        </div>
      )}

      {/* RLS logic primer */}
      <div className="pt-3 border-t border-border/20 text-[10px] text-muted-foreground/50 leading-relaxed space-y-0.5">
        <p>
          <strong className="text-muted-foreground/70">PERMISSIVE:</strong>{" "}
          at least one must PASS for access to be granted.
        </p>
        <p>
          <strong className="text-muted-foreground/70">RESTRICTIVE:</strong>{" "}
          every applicable policy must PASS — one FAIL blocks access even if a
          PERMISSIVE policy passed.
        </p>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// Bypass variant (service_role / postgres — no RLS)
// ──────────────────────────────────────────────────────────

function BypassExplain({ result }: { result: SimulationResult }) {
  const { request, verdictReason } = result;
  const jwtEntries = flattenJwt(request.jwtClaims);
  const payloadEntries = Object.entries(request.payload);

  return (
    <div className="space-y-4">
      {/* Context */}
      <div className="rounded-xl border border-border/50 bg-card/50 p-4">
        <SectionHeader step={1} title="Session Context" />
        <div className="rounded-lg bg-secondary/30 border border-border/30 px-3 py-1 mb-3">
          <KVRow label="auth.uid()" value={request.userId || "(empty)"} />
          <KVRow label="auth.role()" value={request.role} />
          <KVRow
            label="operation"
            value={`${request.tableName} · ${request.command}`}
          />
        </div>

        {jwtEntries.length > 0 && (
          <div className="mb-3">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 mb-1.5">
              JWT Claims
            </p>
            <div className="rounded-lg bg-violet-500/5 border border-violet-500/15 px-3 py-1">
              {jwtEntries.map(({ path, value }) => (
                <KVRow key={path} label={path} value={value} />
              ))}
            </div>
          </div>
        )}

        {payloadEntries.length > 0 && (
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 mb-1.5">
              Row Values
            </p>
            <div className="rounded-lg bg-sky-500/5 border border-sky-500/15 px-3 py-1">
              {payloadEntries.map(([k, v]) => (
                <KVRow key={k} label={k} value={JSON.stringify(v)} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bypass notice */}
      <div className="rounded-xl border border-violet-500/25 bg-violet-500/5 p-4">
        <div className="flex items-center gap-2.5 mb-3">
          <span className="w-5 h-5 rounded-full bg-violet-500/15 border border-violet-500/25 text-[10px] font-bold text-violet-400 flex items-center justify-center">
            2
          </span>
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            RLS Bypass
          </h3>
        </div>

        <div className="flex items-center gap-2.5 mb-2">
          <Zap className="w-4 h-4 text-violet-400" />
          <span className="text-sm font-bold text-violet-300">
            RLS BYPASSED
          </span>
        </div>

        <p className="text-[11px] text-muted-foreground leading-relaxed mb-3">
          {verdictReason}
        </p>

        <div className="pt-3 border-t border-violet-500/15 text-[10px] text-muted-foreground/50 leading-relaxed">
          No RLS policies are evaluated for{" "}
          <code className="font-mono">{request.role}</code>. All row-level
          restrictions are skipped entirely — this role has superuser-equivalent
          access to every row.
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// Public export
// ──────────────────────────────────────────────────────────

interface Props {
  result: SimulationResult;
}

export function ExplainPane({ result }: Props) {
  if (result.verdict === "bypass") {
    return <BypassExplain result={result} />;
  }

  return (
    <div className="space-y-4">
      <ContextSection result={result} />
      <PolicyEvalSection result={result} />
      <FinalDecision result={result} />
    </div>
  );
}
