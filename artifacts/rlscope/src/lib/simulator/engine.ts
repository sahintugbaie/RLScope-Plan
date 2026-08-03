/**
 * Simulation Engine
 * Orchestrates evaluation of all policies and produces a SimulationResult.
 */

import { evaluateExpression } from "./expressions";
import type {
  EvalContext,
  EvalStatus,
  PolicyEvalResult,
  RlsPolicy,
  SimulationResult,
  SqlCommand,
} from "./types";

let _nextId = 1;
function nextId(): string {
  return `sim_${Date.now()}_${_nextId++}`;
}

// ──────────────────────────────────────────────────────────
// Policy applicability check
// ──────────────────────────────────────────────────────────

function isPolicyApplicable(
  policy: RlsPolicy,
  command: SqlCommand,
  role: string,
): { applicable: boolean; reason?: string } {
  // Command match
  if (policy.command !== "ALL" && policy.command !== command) {
    return {
      applicable: false,
      reason: `Policy targets ${policy.command} operations, not ${command}`,
    };
  }

  // Role match — "public" means all roles
  if (policy.role !== "public" && policy.role !== role) {
    return {
      applicable: false,
      reason: `Policy targets role "${policy.role}", but request role is "${role}"`,
    };
  }

  return { applicable: true };
}

// ──────────────────────────────────────────────────────────
// Single policy evaluation
// ──────────────────────────────────────────────────────────

function evaluatePolicy(
  policy: RlsPolicy,
  command: SqlCommand,
  ctx: EvalContext,
): PolicyEvalResult {
  const { applicable, reason } = isPolicyApplicable(policy, command, ctx.role);

  if (!applicable) {
    return {
      policy,
      applicable: false,
      inapplicableReason: reason,
      usingResult: null,
      checkResult: null,
      verdict: "skip",
      verdictReason: reason ?? "Not applicable",
    };
  }

  // Evaluate USING expression (applies to SELECT / UPDATE / DELETE)
  let usingResult =
    command === "SELECT" || command === "UPDATE" || command === "DELETE"
      ? evaluateExpression(policy.usingExpression, ctx)
      : null;

  // For INSERT with no USING, skip USING
  if (command === "INSERT" && !policy.usingExpression) {
    usingResult = null;
  }

  // Evaluate WITH CHECK expression (applies to INSERT / UPDATE)
  let checkResult =
    command === "INSERT" || command === "UPDATE"
      ? evaluateExpression(policy.checkExpression, ctx)
      : null;

  // Derive verdict
  const usingPass = usingResult === null || usingResult.result !== false;
  const checkPass = checkResult === null || checkResult.result !== false;

  let verdict: EvalStatus;
  let verdictReason: string;

  if (!usingPass || !checkPass) {
    // At least one expression failed
    verdict = "fail";
    if (!usingPass && !checkPass) {
      verdictReason = "USING expression and WITH CHECK both failed for this row";
    } else if (!usingPass) {
      verdictReason = `USING expression failed: ${usingResult?.explanation}`;
    } else {
      verdictReason = `WITH CHECK expression failed: ${checkResult?.explanation}`;
    }
  } else if (
    (usingResult?.result === null && command !== "INSERT") ||
    (checkResult?.result === null && (command === "INSERT" || command === "UPDATE"))
  ) {
    verdict = "indeterminate";
    verdictReason = "Expression contains subqueries — cannot evaluate without database access";
  } else {
    verdict = "pass";
    verdictReason =
      policy.policyType === "PERMISSIVE"
        ? "All expressions passed — policy GRANTS access"
        : "All expressions passed — RESTRICTIVE policy allows this row";
  }

  return {
    policy,
    applicable: true,
    usingResult,
    checkResult,
    verdict,
    verdictReason,
  };
}

// ──────────────────────────────────────────────────────────
// SQL trace generator
// ──────────────────────────────────────────────────────────

function buildSqlTrace(
  policies: RlsPolicy[],
  command: SqlCommand,
  ctx: EvalContext,
  results: PolicyEvalResult[],
  allowed: boolean,
): string {
  const lines: string[] = [];

  lines.push("-- Session context setup");
  lines.push(`SET LOCAL ROLE ${ctx.role};`);
  lines.push(
    `SET LOCAL "request.jwt.claims" = '${JSON.stringify({
      sub: ctx.userId,
      role: ctx.role,
      ...ctx.jwtClaims,
    })}';`,
  );
  lines.push("");
  lines.push(`-- Effective SQL for ${command} on ${ctx.userId ? `authenticated user ${ctx.userId}` : "anonymous user"}`);

  // Show the WHERE clause built from applicable PERMISSIVE policies
  const applicable = results.filter((r) => r.applicable);
  if (applicable.length === 0) {
    lines.push(`-- No applicable policies → access DENIED`);
    lines.push(`SELECT * FROM ${ctx.role} -- blocked`);
  } else {
    const perms = applicable.filter((r) => r.policy.policyType === "PERMISSIVE");
    const rests = applicable.filter((r) => r.policy.policyType === "RESTRICTIVE");

    const permClauses = perms
      .map((r) => r.policy.usingExpression ?? "true")
      .join("\n   OR ");
    const restClauses = rests
      .map((r) => `(${r.policy.usingExpression ?? "true"})`)
      .join("\n   AND ");

    if (command === "SELECT") {
      lines.push(`SELECT * FROM ${results[0]?.policy.tableName ?? "table"}`);
      lines.push(`WHERE`);
      if (permClauses) {
        lines.push(`  -- PERMISSIVE: at least one must pass`);
        lines.push(`  (${permClauses})`);
      }
      if (restClauses) {
        lines.push(`  -- RESTRICTIVE: all must pass`);
        lines.push(`  AND (${restClauses})`);
      }
      lines.push(`;`);
    } else if (command === "INSERT") {
      const checkClauses = perms
        .map((r) => r.policy.checkExpression ?? "true")
        .join("\n   OR ");
      lines.push(`INSERT INTO ${results[0]?.policy.tableName ?? "table"} (...)`);
      lines.push(`VALUES (...)`);
      lines.push(`-- WITH CHECK: (${checkClauses})`);
      lines.push(`;`);
    } else if (command === "UPDATE") {
      lines.push(`UPDATE ${results[0]?.policy.tableName ?? "table"}`);
      lines.push(`SET ... WHERE`);
      if (permClauses) lines.push(`  (${permClauses})`);
      if (restClauses) lines.push(`  AND (${restClauses})`);
      lines.push(`;`);
    } else if (command === "DELETE") {
      lines.push(`DELETE FROM ${results[0]?.policy.tableName ?? "table"}`);
      lines.push(`WHERE`);
      if (permClauses) lines.push(`  (${permClauses})`);
      if (restClauses) lines.push(`  AND (${restClauses})`);
      lines.push(`;`);
    }

    lines.push("");
    lines.push(`-- Evaluation result: ${allowed ? "ALLOWED ✓" : "DENIED ✗"}`);
    for (const r of results) {
      if (!r.applicable) {
        lines.push(
          `-- [SKIP] ${r.policy.policyName}: ${r.inapplicableReason}`,
        );
      } else {
        const v = r.verdict === "pass" ? "PASS ✓" : r.verdict === "fail" ? "FAIL ✗" : "INDET.";
        const using = r.usingResult?.result;
        const check = r.checkResult?.result;
        const parts: string[] = [];
        if (r.usingResult !== null) parts.push(`USING=${using === null ? "?" : using ? "T" : "F"}`);
        if (r.checkResult !== null) parts.push(`CHECK=${check === null ? "?" : check ? "T" : "F"}`);
        lines.push(`-- [${v}] ${r.policy.policyName} (${r.policy.policyType}) ${parts.join(", ")}`);
      }
    }
  }

  return lines.join("\n");
}

// ──────────────────────────────────────────────────────────
// Public: run simulation
// ──────────────────────────────────────────────────────────

export function runSimulation({
  policies,
  command,
  tableName,
  role,
  userId,
  payload,
  jwtClaims = {},
  source = "demo",
}: {
  policies: RlsPolicy[];
  command: SqlCommand;
  tableName: string;
  role: string;
  userId: string;
  payload: Record<string, unknown>;
  jwtClaims?: Record<string, unknown>;
  source?: "api" | "demo";
}): SimulationResult {
  const ctx: EvalContext = { userId, role, payload, jwtClaims };

  // service_role bypasses RLS entirely
  if (role === "service_role" || role === "postgres") {
    const sqlTrace = `SET LOCAL ROLE ${role};\n-- ${role} bypasses ALL RLS policies\n${command} ... -- ALLOWED`;
    return {
      id: nextId(),
      timestamp: new Date().toISOString(),
      request: { role, userId, tableName, command, payload, jwtClaims },
      allowed: true,
      verdict: "bypass",
      verdictReason: `${role} has superuser-equivalent privileges and bypasses all Row Level Security policies.`,
      policyResults: [],
      stats: { total: 0, applicable: 0, passed: 0, failed: 0, skipped: 0 },
      sqlTrace,
      visibleRows: null,
      source,
    };
  }

  const tablePolicies = policies.filter(
    (p) => p.tableName === tableName || p.tableName === "*",
  );

  const policyResults = tablePolicies.map((p) =>
    evaluatePolicy(p, command, ctx),
  );

  const applicable = policyResults.filter((r) => r.applicable);
  const passed = applicable.filter((r) => r.verdict === "pass");
  const failed = applicable.filter((r) => r.verdict === "fail");
  const skipped = policyResults.filter((r) => !r.applicable);

  // RLS decision logic:
  // - At least one PERMISSIVE policy must PASS
  // - ALL RESTRICTIVE policies must PASS (for applicable ones)
  const permissivePassed = applicable.some(
    (r) => r.policy.policyType === "PERMISSIVE" && r.verdict === "pass",
  );
  const restrictiveBlocked = applicable.some(
    (r) => r.policy.policyType === "RESTRICTIVE" && r.verdict === "fail",
  );

  let allowed: boolean;
  let verdict: SimulationResult["verdict"];
  let verdictReason: string;

  if (applicable.length === 0) {
    allowed = false;
    verdict = "denied";
    verdictReason = `No applicable policies found for ${command} on "${tableName}" as "${role}". Access is denied by default.`;
  } else if (!permissivePassed) {
    allowed = false;
    verdict = "denied";
    verdictReason = `No PERMISSIVE policy matched this request. ${failed.length} polic${failed.length === 1 ? "y" : "ies"} evaluated to FALSE.`;
  } else if (restrictiveBlocked) {
    allowed = false;
    verdict = "denied";
    verdictReason = `A PERMISSIVE policy matched, but a RESTRICTIVE policy blocked access.`;
  } else {
    allowed = true;
    verdict = "allowed";
    const matchedPolicies = passed
      .filter((r) => r.policy.policyType === "PERMISSIVE")
      .map((r) => r.policy.policyName)
      .join(", ");
    verdictReason = `Access granted via ${matchedPolicies}.`;
  }

  const sqlTrace = buildSqlTrace(tablePolicies, command, ctx, policyResults, allowed);

  const visibleRows =
    allowed && (command === "SELECT" || command === "UPDATE") ? [payload] : null;

  return {
    id: nextId(),
    timestamp: new Date().toISOString(),
    request: { role, userId, tableName, command, payload, jwtClaims },
    allowed,
    verdict,
    verdictReason,
    policyResults,
    stats: {
      total: tablePolicies.length,
      applicable: applicable.length,
      passed: passed.length,
      failed: failed.length,
      skipped: skipped.length,
    },
    sqlTrace,
    visibleRows,
    source,
  };
}
