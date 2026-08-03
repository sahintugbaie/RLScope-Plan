/**
 * RowPreview — shows the input payload as a structured field table,
 * with fields that appear in policy expressions highlighted.
 */
import React from "react";
import { AlertTriangle, Eye, EyeOff } from "lucide-react";
import type { SimulationResult } from "@/lib/simulator/types";

/** Extract all column names referenced in policy expressions. */
function getReferencedColumns(result: SimulationResult): Set<string> {
  const cols = new Set<string>();
  const colPattern = /\b(?!auth\.|true|false|null|is|not|and|or|exists)([a-z_][a-z0-9_]*)\b/gi;

  for (const pr of result.policyResults) {
    const exprs = [
      pr.policy.usingExpression,
      pr.policy.checkExpression,
    ].filter(Boolean);

    for (const expr of exprs) {
      let m: RegExpExecArray | null;
      while ((m = colPattern.exec(expr!)) !== null) {
        // Skip known non-column tokens
        const token = m[1].toLowerCase();
        if (!["auth", "uid", "role", "jwt", "true", "false", "null", "is", "not", "and", "or", "exists", "select", "from", "where"].includes(token)) {
          cols.add(token);
        }
      }
    }
  }

  return cols;
}

interface Props {
  result: SimulationResult;
}

export function RowPreview({ result }: Props) {
  const { allowed, verdict, request } = result;
  const { payload, command } = request;
  const referencedCols = getReferencedColumns(result);

  const entries = Object.entries(payload);

  const isDenied = !allowed && verdict !== "bypass";

  return (
    <div className="space-y-4">
      {/* Banner */}
      {isDenied ? (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-red-500/8 border border-red-500/20">
          <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
          <div>
            <p className="text-sm font-medium text-red-300">
              No rows returned
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Access was denied — RLS policies filtered out all rows for this
              request.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-500/8 border border-emerald-500/20">
          <Eye className="w-5 h-5 text-emerald-400 shrink-0" />
          <div>
            <p className="text-sm font-medium text-emerald-300">
              Row visible
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              This row would be returned / affected by the {command} operation.
            </p>
          </div>
        </div>
      )}

      {/* Row data table */}
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-2.5 border-b border-border/50 bg-secondary/30 flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Row Data
          </span>
          <span className="text-xs text-muted-foreground">
            {entries.length} fields ·{" "}
            <span className="text-primary">{referencedCols.size} referenced in policies</span>
          </span>
        </div>

        <div className="divide-y divide-border/30">
          {entries.map(([key, value]) => {
            const isReferenced = referencedCols.has(key);
            const isOwnership = key === result.request.userId ||
              (typeof value === "string" && value === result.request.userId);

            return (
              <div
                key={key}
                className={`flex items-center px-4 py-2.5 gap-4 text-sm transition-colors ${
                  isReferenced
                    ? "bg-primary/5 hover:bg-primary/8"
                    : "hover:bg-secondary/20"
                }`}
              >
                {/* Field name */}
                <div className="w-40 shrink-0 flex items-center gap-2">
                  <span
                    className={`font-mono text-xs ${
                      isReferenced ? "text-foreground font-semibold" : "text-muted-foreground"
                    }`}
                  >
                    {key}
                  </span>
                  {isReferenced && (
                    <span className="text-[9px] bg-primary/15 text-primary border border-primary/20 px-1 rounded font-bold uppercase">
                      RLS
                    </span>
                  )}
                </div>

                {/* Value */}
                <div className="flex-1 font-mono text-xs overflow-hidden">
                  {value === null || value === undefined ? (
                    <span className="text-muted-foreground/50 italic">NULL</span>
                  ) : typeof value === "boolean" ? (
                    <span
                      className={value ? "text-emerald-400" : "text-red-400"}
                    >
                      {String(value)}
                    </span>
                  ) : typeof value === "string" && value === result.request.userId ? (
                    <span className="text-violet-300">
                      {value}
                      <span className="ml-1.5 text-[9px] text-violet-400/70 font-sans italic">
                        (auth.uid())
                      </span>
                    </span>
                  ) : (
                    <span className="text-foreground/80 truncate block">
                      {JSON.stringify(value)}
                    </span>
                  )}
                </div>

                {/* Type badge */}
                <span className="text-[10px] text-muted-foreground/50 shrink-0">
                  {typeof value}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {entries.length === 0 && (
        <div className="text-center py-8 text-sm text-muted-foreground">
          No payload data provided.
        </div>
      )}
    </div>
  );
}
