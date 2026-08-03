/**
 * ExpressionBreakdown — renders a SQL expression with each clause
 * evaluated and highlighted (pass / fail / indeterminate).
 */
import React from "react";
import { CheckCircle2, XCircle, HelpCircle } from "lucide-react";
import type { ConditionResult, ExpressionEvalResult } from "@/lib/simulator/types";

// ──────────────────────────────────────────────────────────
// Value chip
// ──────────────────────────────────────────────────────────
function ValueChip({
  label,
  sub,
  kind,
}: {
  label: string;
  sub?: string;
  kind: "auth" | "column" | "literal" | "neutral";
}) {
  const colors = {
    auth: "bg-violet-500/15 border-violet-500/25 text-violet-300",
    column: "bg-sky-500/15 border-sky-500/25 text-sky-300",
    literal: "bg-amber-500/15 border-amber-500/25 text-amber-300",
    neutral: "bg-secondary/60 border-border text-muted-foreground",
  } as const;

  return (
    <div className="flex flex-col items-center gap-0.5">
      <span
        className={`inline-flex items-center px-2.5 py-1 rounded-md border text-xs font-mono font-medium leading-none ${colors[kind]}`}
      >
        {label}
      </span>
      {sub && (
        <span className="text-[10px] text-muted-foreground/70 font-sans text-center max-w-[10rem] truncate">
          {sub}
        </span>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// Single condition row
// ──────────────────────────────────────────────────────────
function ConditionRow({ cond, index, total, connective }: {
  cond: ConditionResult;
  index: number;
  total: number;
  connective: "AND" | "OR" | "NONE";
}) {
  const isPass = cond.result === true;
  const isFail = cond.result === false;
  const isIndet = cond.result === null;

  const resultBg = isPass
    ? "bg-emerald-500/8 border-emerald-500/20"
    : isFail
      ? "bg-red-500/8 border-red-500/20"
      : "bg-amber-500/8 border-amber-500/15";

  // Determine chip kinds
  function getKind(side: string): "auth" | "column" | "literal" | "neutral" {
    if (side.startsWith("auth.")) return "auth";
    if (side.startsWith("'") || /^(true|false|\d+)$/.test(side)) return "literal";
    if (side === "") return "neutral";
    return "column";
  }

  const lhsKind = getKind(cond.lhs);
  const rhsKind = getKind(cond.rhs);

  return (
    <>
      <div className={`rounded-lg border p-3 ${resultBg}`}>
        {/* Expression layout */}
        <div className="flex items-center gap-3 flex-wrap">
          {/* LHS */}
          <ValueChip
            label={cond.lhs}
            sub={cond.lhsValue !== null ? cond.lhsValue : undefined}
            kind={lhsKind}
          />

          {/* Operator */}
          {cond.operator && (
            <span className="text-xs font-mono text-muted-foreground font-bold px-1">
              {cond.operator}
            </span>
          )}

          {/* RHS */}
          {cond.rhs && (
            <ValueChip
              label={cond.rhs}
              sub={cond.rhsValue !== null ? cond.rhsValue : undefined}
              kind={rhsKind}
            />
          )}

          {/* Spacer + result badge */}
          <div className="ml-auto flex items-center gap-1.5 shrink-0">
            {isPass && (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">
                  TRUE
                </span>
              </>
            )}
            {isFail && (
              <>
                <XCircle className="w-3.5 h-3.5 text-red-400" />
                <span className="text-[10px] font-bold text-red-400 uppercase tracking-wider">
                  FALSE
                </span>
              </>
            )}
            {isIndet && (
              <>
                <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                  ?
                </span>
              </>
            )}
          </div>
        </div>

        {/* Explanation */}
        <p className="text-[11px] text-muted-foreground mt-2 leading-relaxed">
          {cond.explanation}
        </p>
      </div>

      {/* Connective between clauses */}
      {index < total - 1 && (
        <div className="flex items-center gap-2 px-1">
          <div className="flex-1 h-px bg-border/40" />
          <span
            className={`text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded border ${
              connective === "AND"
                ? "text-blue-400 border-blue-500/20 bg-blue-500/10"
                : "text-purple-400 border-purple-500/20 bg-purple-500/10"
            }`}
          >
            {connective}
          </span>
          <div className="flex-1 h-px bg-border/40" />
        </div>
      )}
    </>
  );
}

// ──────────────────────────────────────────────────────────
// Main component
// ──────────────────────────────────────────────────────────
interface Props {
  label: string; // "USING" | "WITH CHECK"
  exprResult: ExpressionEvalResult;
}

export function ExpressionBreakdown({ label, exprResult }: Props) {
  const { conditions, connective, result, raw, explanation } = exprResult;

  const resultColor =
    result === true
      ? "text-emerald-400"
      : result === false
        ? "text-red-400"
        : "text-amber-400";

  return (
    <div className="space-y-2">
      {/* Header row */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
            {label}
          </span>
          {raw && (
            <code className="text-[11px] text-foreground/70 font-mono bg-secondary/50 px-2 py-0.5 rounded border border-border/50 max-w-[28rem] truncate">
              {raw}
            </code>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {result === true && (
            <CheckCircle2 className={`w-4 h-4 ${resultColor}`} />
          )}
          {result === false && (
            <XCircle className={`w-4 h-4 ${resultColor}`} />
          )}
          {result === null && (
            <HelpCircle className={`w-4 h-4 ${resultColor}`} />
          )}
          <span className={`text-[11px] font-bold ${resultColor}`}>
            {result === true ? "PASS" : result === false ? "FAIL" : "INDET."}
          </span>
        </div>
      </div>

      {/* Conditions */}
      {conditions.length === 0 ? (
        <div className="text-xs text-muted-foreground italic px-1">
          No expression — applies unconditionally
        </div>
      ) : (
        <div className="space-y-2">
          {conditions.map((cond, idx) => (
            <ConditionRow
              key={idx}
              cond={cond}
              index={idx}
              total={conditions.length}
              connective={connective}
            />
          ))}
        </div>
      )}

      {/* Overall explanation for compound */}
      {connective !== "NONE" && (
        <p className="text-[11px] text-muted-foreground/80 italic pl-1">
          {explanation}
        </p>
      )}
    </div>
  );
}
