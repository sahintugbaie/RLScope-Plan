/**
 * RLS Expression Parser & Evaluator
 *
 * Handles all common Supabase RLS expression patterns:
 *   auth.uid() = column
 *   column = auth.uid()
 *   auth.uid() IS NOT NULL
 *   auth.role() = 'role'
 *   auth.jwt() ->> 'key' = 'value'
 *   column = true / false
 *   column IS NOT NULL
 *   true / false (literal)
 *   (expr1) AND (expr2)
 *   (expr1) OR (expr2)
 *   NOT (expr)
 */

import type {
  ConditionResult,
  EvalContext,
  ExpressionEvalResult,
} from "./types";

// ──────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────

function str(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  return String(v);
}

function isBalanced(s: string): boolean {
  let depth = 0;
  for (const ch of s) {
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (depth < 0) return false;
  }
  return depth === 0;
}

function stripOuterParens(s: string): string {
  s = s.trim();
  while (s.startsWith("(") && s.endsWith(")") && isBalanced(s.slice(1, -1))) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

/**
 * Split by top-level keyword (AND | OR), respecting parentheses.
 * Returns an array of parts (empty array if keyword not found at top level).
 */
function splitTopLevel(expr: string, keyword: "AND" | "OR"): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  const upper = expr.toUpperCase();
  const kw = keyword;
  const kwLen = kw.length;

  for (let i = 0; i < expr.length; i++) {
    if (expr[i] === "(") depth++;
    else if (expr[i] === ")") depth--;
    else if (
      depth === 0 &&
      upper.slice(i, i + kwLen) === kw &&
      // Ensure word boundaries
      (i === 0 || /\W/.test(expr[i - 1])) &&
      (i + kwLen >= expr.length || /\W/.test(expr[i + kwLen]))
    ) {
      parts.push(expr.slice(start, i).trim());
      start = i + kwLen;
      i = i + kwLen - 1;
    }
  }

  if (start < expr.length) {
    parts.push(expr.slice(start).trim());
  }

  return parts.length > 1 ? parts : [];
}

// ──────────────────────────────────────────────────────────
// Leaf expression patterns
// ──────────────────────────────────────────────────────────

function evalLeaf(raw: string, ctx: EvalContext): ConditionResult {
  const expr = raw.trim();
  const up = expr.toUpperCase();

  // ── Literal true / false ──────────────────────────────
  if (up === "TRUE") {
    return {
      raw,
      lhs: "true",
      lhsValue: null,
      operator: "",
      rhs: "",
      rhsValue: null,
      result: true,
      explanation: "Always TRUE",
    };
  }
  if (up === "FALSE") {
    return {
      raw,
      lhs: "false",
      lhsValue: null,
      operator: "",
      rhs: "",
      rhsValue: null,
      result: false,
      explanation: "Always FALSE",
    };
  }

  // ── auth.uid() IS NOT NULL ───────────────────────────
  if (/^auth\.uid\(\)\s+IS\s+NOT\s+NULL$/i.test(expr)) {
    const isAuth = ctx.userId !== "" && ctx.userId !== null;
    return {
      raw,
      lhs: "auth.uid()",
      lhsValue: ctx.userId || "(empty)",
      operator: "IS NOT NULL",
      rhs: "",
      rhsValue: null,
      result: isAuth,
      explanation: isAuth
        ? `User is authenticated (uid = "${ctx.userId}")`
        : "User is anonymous — auth.uid() is NULL",
    };
  }

  // ── auth.uid() IS NULL ───────────────────────────────
  if (/^auth\.uid\(\)\s+IS\s+NULL$/i.test(expr)) {
    const isAnon = ctx.userId === "" || ctx.userId === null;
    return {
      raw,
      lhs: "auth.uid()",
      lhsValue: ctx.userId || "(empty)",
      operator: "IS NULL",
      rhs: "",
      rhsValue: null,
      result: isAnon,
      explanation: isAnon ? "User is anonymous" : `User is authenticated (uid = "${ctx.userId}")`,
    };
  }

  // ── auth.uid() = column ──────────────────────────────
  const uidEqCol = /^auth\.uid\(\)\s*=\s*(\w+)$/i.exec(expr);
  if (uidEqCol) {
    const col = uidEqCol[1];
    const rowVal = ctx.payload[col];
    const match = rowVal === ctx.userId;
    return {
      raw,
      lhs: "auth.uid()",
      lhsValue: ctx.userId || "(empty)",
      operator: "=",
      rhs: col,
      rhsValue: str(rowVal),
      result: match,
      explanation: match
        ? `auth.uid() matches ${col} — both are "${ctx.userId}"`
        : `auth.uid() "${ctx.userId}" ≠ ${col} "${str(rowVal)}"`,
    };
  }

  // ── column = auth.uid() ──────────────────────────────
  const colEqUid = /^(\w+)\s*=\s*auth\.uid\(\)$/i.exec(expr);
  if (colEqUid) {
    const col = colEqUid[1];
    const rowVal = ctx.payload[col];
    const match = rowVal === ctx.userId;
    return {
      raw,
      lhs: col,
      lhsValue: str(rowVal),
      operator: "=",
      rhs: "auth.uid()",
      rhsValue: ctx.userId || "(empty)",
      result: match,
      explanation: match
        ? `${col} matches auth.uid() — both are "${ctx.userId}"`
        : `${col} "${str(rowVal)}" ≠ auth.uid() "${ctx.userId}"`,
    };
  }

  // ── auth.role() = 'role' ─────────────────────────────
  const roleEqLit = /^auth\.role\(\)\s*=\s*'([^']+)'$/i.exec(expr);
  if (roleEqLit) {
    const expected = roleEqLit[1];
    const match = ctx.role === expected;
    return {
      raw,
      lhs: "auth.role()",
      lhsValue: ctx.role,
      operator: "=",
      rhs: `'${expected}'`,
      rhsValue: null,
      result: match,
      explanation: match
        ? `Role matches: "${ctx.role}"`
        : `Role "${ctx.role}" ≠ "${expected}"`,
    };
  }

  // ── 'role' = auth.role() ─────────────────────────────
  const litEqRole = /^'([^']+)'\s*=\s*auth\.role\(\)$/i.exec(expr);
  if (litEqRole) {
    const expected = litEqRole[1];
    const match = ctx.role === expected;
    return {
      raw,
      lhs: `'${expected}'`,
      lhsValue: null,
      operator: "=",
      rhs: "auth.role()",
      rhsValue: ctx.role,
      result: match,
      explanation: match
        ? `Role matches: "${ctx.role}"`
        : `Role "${ctx.role}" ≠ "${expected}"`,
    };
  }

  // ── auth.jwt() ->> 'key' = 'value' ──────────────────
  const jwtClaim = /^auth\.jwt\(\)\s*->>\s*'([^']+)'\s*=\s*'([^']+)'$/i.exec(expr);
  if (jwtClaim) {
    const key = jwtClaim[1];
    const expected = jwtClaim[2];
    const actual = ctx.jwtClaims[key];
    const match = str(actual) === expected;
    return {
      raw,
      lhs: `auth.jwt() ->> '${key}'`,
      lhsValue: actual !== undefined ? str(actual) : "(missing)",
      operator: "=",
      rhs: `'${expected}'`,
      rhsValue: null,
      result: match,
      explanation: match
        ? `JWT claim "${key}" = "${expected}"`
        : `JWT claim "${key}" is "${str(actual)}" (expected "${expected}")`,
    };
  }

  // ── column = 'string literal' ────────────────────────
  const colEqStr = /^(\w+)\s*=\s*'([^']*)'$/i.exec(expr);
  if (colEqStr) {
    const col = colEqStr[1];
    const expected = colEqStr[2];
    const rowVal = ctx.payload[col];
    const match = str(rowVal) === expected;
    return {
      raw,
      lhs: col,
      lhsValue: str(rowVal),
      operator: "=",
      rhs: `'${expected}'`,
      rhsValue: null,
      result: match,
      explanation: match
        ? `${col} matches "${expected}"`
        : `${col} is "${str(rowVal)}" (expected "${expected}")`,
    };
  }

  // ── column = true / column = false ──────────────────
  const colEqBool = /^(\w+)\s*=\s*(true|false)$/i.exec(expr);
  if (colEqBool) {
    const col = colEqBool[1];
    const expected = colEqBool[2].toLowerCase() === "true";
    const rowVal = ctx.payload[col];
    const actual =
      rowVal === true ||
      rowVal === "true" ||
      rowVal === 1 ||
      rowVal === "1";
    const match = actual === expected;
    return {
      raw,
      lhs: col,
      lhsValue: str(rowVal),
      operator: "=",
      rhs: String(expected),
      rhsValue: null,
      result: match,
      explanation: match
        ? `${col} is ${expected}`
        : `${col} is ${str(rowVal)} (expected ${expected})`,
    };
  }

  // ── column IS TRUE / IS FALSE ────────────────────────
  const colIsBool = /^(\w+)\s+IS\s+(TRUE|FALSE)$/i.exec(expr);
  if (colIsBool) {
    const col = colIsBool[1];
    const expected = colIsBool[2].toUpperCase() === "TRUE";
    const rowVal = ctx.payload[col];
    const actual = rowVal === true || rowVal === "true";
    const match = actual === expected;
    return {
      raw,
      lhs: col,
      lhsValue: str(rowVal),
      operator: `IS ${expected ? "TRUE" : "FALSE"}`,
      rhs: "",
      rhsValue: null,
      result: match,
      explanation: match
        ? `${col} IS ${expected ? "TRUE" : "FALSE"}`
        : `${col} is ${str(rowVal)}, not ${expected ? "TRUE" : "FALSE"}`,
    };
  }

  // ── column IS NOT NULL ───────────────────────────────
  const colIsNotNull = /^(\w+)\s+IS\s+NOT\s+NULL$/i.exec(expr);
  if (colIsNotNull) {
    const col = colIsNotNull[1];
    const rowVal = ctx.payload[col];
    const notNull = rowVal !== null && rowVal !== undefined;
    return {
      raw,
      lhs: col,
      lhsValue: str(rowVal),
      operator: "IS NOT NULL",
      rhs: "",
      rhsValue: null,
      result: notNull,
      explanation: notNull ? `${col} has a value` : `${col} is NULL`,
    };
  }

  // ── column IS NULL ───────────────────────────────────
  const colIsNull = /^(\w+)\s+IS\s+NULL$/i.exec(expr);
  if (colIsNull) {
    const col = colIsNull[1];
    const rowVal = ctx.payload[col];
    const isNull = rowVal === null || rowVal === undefined;
    return {
      raw,
      lhs: col,
      lhsValue: str(rowVal),
      operator: "IS NULL",
      rhs: "",
      rhsValue: null,
      result: isNull,
      explanation: isNull ? `${col} is NULL` : `${col} is not NULL (value: ${str(rowVal)})`,
    };
  }

  // ── column = number literal ──────────────────────────
  const colEqNum = /^(\w+)\s*=\s*(\d+(?:\.\d+)?)$/i.exec(expr);
  if (colEqNum) {
    const col = colEqNum[1];
    const expected = Number(colEqNum[2]);
    const rowVal = ctx.payload[col];
    const match = Number(rowVal) === expected;
    return {
      raw,
      lhs: col,
      lhsValue: str(rowVal),
      operator: "=",
      rhs: String(expected),
      rhsValue: null,
      result: match,
      explanation: match
        ? `${col} equals ${expected}`
        : `${col} is ${str(rowVal)} (expected ${expected})`,
    };
  }

  // ── EXISTS (subquery) ────────────────────────────────
  if (/^EXISTS\s*\(/i.test(expr)) {
    return {
      raw,
      lhs: "EXISTS",
      lhsValue: null,
      operator: "",
      rhs: "(subquery)",
      rhsValue: null,
      result: null,
      explanation:
        "Subquery — cannot evaluate without database access. Treated as indeterminate.",
    };
  }

  // ── Fallthrough: unknown pattern ─────────────────────
  return {
    raw,
    lhs: expr,
    lhsValue: null,
    operator: "",
    rhs: "",
    rhsValue: null,
    result: null,
    explanation: "Pattern not recognized — treated as indeterminate",
  };
}

// ──────────────────────────────────────────────────────────
// Public: evaluate a full expression (handles compound)
// ──────────────────────────────────────────────────────────

export function evaluateExpression(
  rawExpr: string | null,
  ctx: EvalContext,
): ExpressionEvalResult {
  if (!rawExpr) {
    return {
      raw: "",
      result: true, // no USING = unconditionally allowed
      conditions: [],
      connective: "NONE",
      explanation: "No expression — policy applies unconditionally",
    };
  }

  const expr = stripOuterParens(rawExpr.trim());

  // ── OR (lower precedence, check first) ───────────────
  const orParts = splitTopLevel(expr, "OR");
  if (orParts.length > 1) {
    const conditions = orParts.map((p) => evalLeaf(stripOuterParens(p), ctx));
    const anyTrue = conditions.some((c) => c.result === true);
    const allFalse = conditions.every((c) => c.result === false);
    const result = anyTrue ? true : allFalse ? false : null;
    return {
      raw: rawExpr,
      result,
      conditions,
      connective: "OR",
      explanation: anyTrue
        ? `TRUE — at least one OR clause passed`
        : allFalse
          ? `FALSE — all OR clauses failed`
          : `Indeterminate — at least one clause could not be evaluated`,
    };
  }

  // ── AND (higher precedence) ──────────────────────────
  const andParts = splitTopLevel(expr, "AND");
  if (andParts.length > 1) {
    const conditions = andParts.map((p) => evalLeaf(stripOuterParens(p), ctx));
    const anyFalse = conditions.some((c) => c.result === false);
    const allTrue = conditions.every((c) => c.result === true);
    const result = anyFalse ? false : allTrue ? true : null;
    return {
      raw: rawExpr,
      result,
      conditions,
      connective: "AND",
      explanation: allTrue
        ? `TRUE — all AND clauses passed`
        : anyFalse
          ? `FALSE — at least one AND clause failed`
          : `Indeterminate — at least one clause could not be evaluated`,
    };
  }

  // ── Single leaf ──────────────────────────────────────
  const condition = evalLeaf(expr, ctx);
  return {
    raw: rawExpr,
    result: condition.result,
    conditions: [condition],
    connective: "NONE",
    explanation: condition.explanation,
  };
}
