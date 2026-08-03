/**
 * PolicyEvaluationCard — shows one policy's full evaluation result.
 */
import React, { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Minus,
} from "lucide-react";
import type { PolicyEvalResult, EvalStatus } from "@/lib/simulator/types";
import { ExpressionBreakdown } from "./ExpressionBreakdown";
import { PolicyTypeBadge } from "@/components/policies/PolicyTypeBadge";
import { CommandBadge } from "@/components/policies/CommandBadge";

function VerdictChip({ verdict }: { verdict: EvalStatus }) {
  if (verdict === "pass")
    return (
      <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
        <CheckCircle2 className="w-3 h-3" /> PASS
      </span>
    );
  if (verdict === "fail")
    return (
      <span className="flex items-center gap-1 text-[10px] font-bold text-red-400 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded-full">
        <XCircle className="w-3 h-3" /> FAIL
      </span>
    );
  if (verdict === "skip")
    return (
      <span className="flex items-center gap-1 text-[10px] font-bold text-muted-foreground bg-secondary/50 border border-border/50 px-2 py-0.5 rounded-full">
        <Minus className="w-3 h-3" /> SKIP
      </span>
    );
  return (
    <span className="flex items-center gap-1 text-[10px] font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">
      <HelpCircle className="w-3 h-3" /> ?
    </span>
  );
}

interface Props {
  result: PolicyEvalResult;
  index: number;
}

export function PolicyEvaluationCard({ result, index }: Props) {
  const [expanded, setExpanded] = useState(
    result.applicable && result.verdict !== "skip",
  );
  const { policy, applicable, verdict, verdictReason } = result;

  // Dim skipped/inapplicable cards
  const opacity = !applicable ? "opacity-40" : "";
  const border =
    verdict === "pass"
      ? "border-emerald-500/20"
      : verdict === "fail"
        ? "border-red-500/20"
        : "border-border/50";
  const leftBar =
    verdict === "pass"
      ? "bg-emerald-400"
      : verdict === "fail"
        ? "bg-red-400"
        : verdict === "bypass"
          ? "bg-violet-400"
          : "bg-border";

  return (
    <div className={`relative ${opacity}`}>
      {/* Timeline connector line */}
      <div className="absolute left-[21px] top-12 bottom-0 w-px bg-border/40 z-0" />

      <div className={`relative border ${border} rounded-xl overflow-hidden bg-card/50 backdrop-blur-sm z-10`}>
        {/* Left accent bar */}
        <div className={`absolute left-0 top-0 bottom-0 w-0.5 ${leftBar} rounded-l-xl`} />

        {/* Header (always visible) */}
        <button
          onClick={() => setExpanded((e) => !e)}
          disabled={!applicable}
          className="w-full text-left px-4 py-3.5 flex items-center gap-3 hover:bg-secondary/20 transition-colors"
        >
          {/* Step number / icon */}
          <div
            className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-mono font-bold shrink-0 border ${
              verdict === "pass"
                ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                : verdict === "fail"
                  ? "bg-red-500/10 border-red-500/20 text-red-400"
                  : "bg-secondary/50 border-border text-muted-foreground"
            }`}
          >
            {index + 1}
          </div>

          {/* Policy name + meta */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-medium text-sm font-mono text-foreground truncate">
                {policy.policyName}
              </span>
            </div>
            <div className="flex items-center gap-2 mt-1">
              <PolicyTypeBadge type={policy.policyType} />
              <CommandBadge command={policy.command} />
              {policy.role !== "public" && (
                <span className="text-[10px] bg-secondary/60 border border-border/50 px-1.5 py-0.5 rounded font-mono text-muted-foreground">
                  {policy.role}
                </span>
              )}
            </div>
          </div>

          {/* Verdict + expand */}
          <div className="flex items-center gap-2 shrink-0">
            <VerdictChip verdict={verdict} />
            {applicable &&
              (expanded ? (
                <ChevronDown className="w-4 h-4 text-muted-foreground" />
              ) : (
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
              ))}
          </div>
        </button>

        {/* Expanded content */}
        {expanded && applicable && (
          <div className="px-4 pb-4 pt-1 space-y-4 border-t border-border/30">
            {/* Reason */}
            <p className="text-xs text-muted-foreground leading-relaxed pt-1">
              {verdictReason}
            </p>

            {/* Expression breakdowns */}
            {result.usingResult && (
              <ExpressionBreakdown
                label="USING"
                exprResult={result.usingResult}
              />
            )}
            {result.checkResult && (
              <ExpressionBreakdown
                label="WITH CHECK"
                exprResult={result.checkResult}
              />
            )}
          </div>
        )}

        {/* Inapplicable reason */}
        {!applicable && (
          <div className="px-4 pb-3 text-xs text-muted-foreground italic">
            {result.inapplicableReason}
          </div>
        )}
      </div>
    </div>
  );
}
