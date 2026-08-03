/**
 * SqlTrace — syntax-highlighted display of the generated SQL trace.
 */
import React, { useState } from "react";
import { Copy, Check } from "lucide-react";

interface Props {
  trace: string;
}

function highlight(line: string): React.ReactNode {
  // Comment lines
  if (line.trimStart().startsWith("--")) {
    const isPass = line.includes("ALLOWED") || line.includes("PASS ✓");
    const isFail = line.includes("DENIED") || line.includes("FAIL ✗");
    const isSkip = line.includes("SKIP");
    const color = isPass
      ? "text-emerald-400/70"
      : isFail
        ? "text-red-400/70"
        : isSkip
          ? "text-muted-foreground/60"
          : "text-muted-foreground/60";
    return <span className={`italic ${color}`}>{line}</span>;
  }

  // Keywords
  const parts = line.split(
    /\b(SELECT|INSERT|INTO|UPDATE|DELETE|FROM|WHERE|SET|LOCAL|ROLE|OR|AND|VALUES|TRUE|FALSE|NULL|NOT|IS|WITH CHECK|USING)\b/g,
  );

  return (
    <>
      {parts.map((part, i) => {
        const kw = [
          "SELECT", "INSERT", "INTO", "UPDATE", "DELETE",
          "FROM", "WHERE", "SET", "LOCAL", "ROLE",
          "OR", "AND", "VALUES", "WITH CHECK", "USING",
          "TRUE", "FALSE", "NULL", "NOT", "IS",
        ];
        if (kw.includes(part.toUpperCase())) {
          return (
            <span key={i} className="text-blue-400 font-semibold">
              {part}
            </span>
          );
        }
        // Strings
        if (part.startsWith("'") && part.endsWith("'")) {
          return (
            <span key={i} className="text-amber-300">
              {part}
            </span>
          );
        }
        // Function calls (auth.uid() etc.)
        const funcMatch = /\b(auth\.\w+\(\))/g;
        if (funcMatch.test(part)) {
          return (
            <span key={i}>
              {part.split(/(\bauth\.\w+\(\))/g).map((seg, j) =>
                /\bauth\.\w+\(\)/.test(seg) ? (
                  <span key={j} className="text-violet-300">
                    {seg}
                  </span>
                ) : (
                  <span key={j} className="text-foreground/80">
                    {seg}
                  </span>
                ),
              )}
            </span>
          );
        }
        return (
          <span key={i} className="text-foreground/80">
            {part}
          </span>
        );
      })}
    </>
  );
}

export function SqlTrace({ trace }: Props) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(trace);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const lines = trace.split("\n");

  return (
    <div className="rounded-xl border border-border overflow-hidden bg-card/50">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-border/50 bg-secondary/30">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-red-500/60" />
          <div className="w-2.5 h-2.5 rounded-full bg-amber-500/60" />
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/60" />
          <span className="text-xs text-muted-foreground ml-2 font-mono">
            postgres://[user]@[project].supabase.co
          </span>
        </div>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      {/* Code */}
      <pre className="p-5 text-xs font-mono leading-relaxed overflow-x-auto">
        {lines.map((line, idx) => (
          <div key={idx} className="flex gap-4">
            <span className="select-none text-muted-foreground/30 w-6 text-right shrink-0">
              {idx + 1}
            </span>
            <span className="flex-1">{highlight(line)}</span>
          </div>
        ))}
      </pre>
    </div>
  );
}
