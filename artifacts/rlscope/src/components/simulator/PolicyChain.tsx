/**
 * PolicyChain — vertical timeline of all policy evaluations,
 * ending in a final decision card.
 */
import React from "react";
import { CheckCircle2, XCircle, ShieldOff, Zap, Shield } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { SimulationResult } from "@/lib/simulator/types";
import { PolicyEvaluationCard } from "./PolicyEvaluationCard";

interface Props {
  result: SimulationResult;
}

export function PolicyChain({ result }: Props) {
  const { policyResults, verdict, verdictReason, stats } = result;

  // "bypass" (service_role) — special case
  if (verdict === "bypass") {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center">
          <Zap className="w-8 h-8 text-violet-400" />
        </div>
        <div>
          <h3 className="text-lg font-semibold text-violet-300 mb-2">
            RLS Bypassed
          </h3>
          <p className="text-sm text-muted-foreground max-w-sm leading-relaxed">
            {verdictReason}
          </p>
        </div>
        <div className="bg-violet-500/10 border border-violet-500/20 rounded-xl p-4 text-sm font-mono text-violet-300/80 text-left w-full max-w-sm">
          {`SET LOCAL ROLE ${result.request.role};`}
          <br />
          <span className="text-violet-400">
            {"-- All RLS policies are skipped for this role"}
          </span>
        </div>
      </div>
    );
  }

  if (policyResults.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-4 text-center">
        <div className="w-16 h-16 rounded-2xl bg-secondary flex items-center justify-center">
          <Shield className="w-8 h-8 text-muted-foreground" />
        </div>
        <p className="text-sm text-muted-foreground max-w-xs">
          No policies found for this table.
        </p>
      </div>
    );
  }

  const finalBg =
    verdict === "allowed"
      ? "bg-emerald-500/8 border-emerald-500/20"
      : "bg-red-500/8 border-red-500/20";
  const finalText = verdict === "allowed" ? "text-emerald-400" : "text-red-400";
  const FinalIcon = verdict === "allowed" ? CheckCircle2 : XCircle;

  return (
    <div className="space-y-3">
      {/* Stats bar */}
      <div className="flex items-center gap-3 pb-1 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{stats.total} policies</span>
        <span className="w-px h-4 bg-border/50" />
        <span className="text-emerald-400">{stats.passed} passed</span>
        <span className="w-px h-4 bg-border/50" />
        <span className="text-red-400">{stats.failed} failed</span>
        <span className="w-px h-4 bg-border/50" />
        <span>{stats.skipped} skipped</span>
      </div>

      {/* Policy cards */}
      <AnimatePresence initial={false}>
        {policyResults.map((r, idx) => (
          <motion.div
            key={r.policy.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05, duration: 0.2 }}
          >
            <PolicyEvaluationCard result={r} index={idx} />
          </motion.div>
        ))}
      </AnimatePresence>

      {/* Final decision card */}
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: policyResults.length * 0.05 + 0.1, duration: 0.25 }}
      >
        <div className="relative">
          {/* Terminal dot on timeline */}
          <div className="absolute left-[21px] top-0 w-px h-6 bg-border/40" />
          <div
            className={`ml-0 mt-6 border ${finalBg} rounded-xl p-4 flex items-start gap-3`}
          >
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                verdict === "allowed"
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "bg-red-500/15 text-red-400"
              }`}
            >
              <FinalIcon className="w-4 h-4" />
            </div>
            <div>
              <p
                className={`font-bold text-sm uppercase tracking-wider ${finalText}`}
              >
                Final decision: {verdict === "allowed" ? "ACCESS GRANTED" : "ACCESS DENIED"}
              </p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                {verdictReason}
              </p>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
