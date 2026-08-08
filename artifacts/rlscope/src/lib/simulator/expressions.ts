/**
 * RLS Expression Parser & Evaluator
 *
 * Handles all common Supabase RLS expression patterns:
 *   auth.uid() = column / column = auth.uid()
 *   auth.uid() IS NOT NULL / IS NULL
 *   auth.uid() != column (inequality)
 *   auth.role() = 'role'
 *   auth.jwt() ->> 'key' = 'value'
 *   (auth.jwt() -> 'app_metadata') ->> 'role' = 'admin'
 *   auth.jwt() -> 'obj' ->> 'key' = 'value'
 *   column = 'string' / column = true / column = 42
 *   column != 'value' / column <> 'value'
 *   column > N / column < N / column >= N / column <= N
 *   column IN ('a', 'b') / column NOT IN ('a', 'b')
 *   column LIKE 'pat%' / column ILIKE 'pat%'
 *   column IS NULL / column IS NOT NULL / column IS TRUE / column IS FALSE
 *   column::cast (cast stripping)
 *   NOT (expr)
 *   EXISTS (subquery) — indeterminate
 *   true / false (literals)
 *   (expr1) AND (expr2) — recursive
 *   (expr1) OR (expr2) — recursive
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
 * Strip a Postgres type cast suffix like `::text`, `::uuid`, `::int4`.
 * e.g. "status::text" → "status", "auth.uid()::uuid" → "auth.uid()"
 */
function stripCast(s: string): string {
  return s.replace(/::[a-zA-Z_][a-zA-Z0-9_]*(\[\])?$/, "").trim();
}

/**
 * Split by top-level keyword (AND | OR), respecting parentheses and strings.
 * Returns an array of parts only when the keyword is found at the top level.
 */
function splitTopLevel(expr: string, keyword: "AND" | "OR"): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inString = false;
  let stringChar = "";
  let start = 0;
  const upper = expr.toUpperCase();
  const kw = keyword;
  const kwLen = kw.length;

  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];

    // Track string literals to avoid splitting inside them
    if (!inString && (ch === "'" || ch === '"')) {
      inString = true;
      stringChar = ch;
    } else if (inString && ch === stringChar) {
      inString = false;
    }

    if (!inString) {
      if (ch === "(") depth++;
      else if (ch === ")") depth--;
      else if (
        depth === 0 &&
        upper.slice(i, i + kwLen) === kw &&
        (i === 0 || /\W/.test(expr[i - 1])) &&
        (i + kwLen >= expr.length || /\W/.test(expr[i + kwLen]))
      ) {
        parts.push(expr.slice(start, i).trim());
        start = i + kwLen;
        i = i + kwLen - 1;
      }
    }
  }

  if (start < expr.length) {
    parts.push(expr.slice(start).trim());
  }

  return parts.length > 1 ? parts : [];
}

// ──────────────────────────────────────────────────────────
// Wrap a sub-ExpressionEvalResult as a ConditionResult
// (used when a compound sub-expression appears inside AND/OR)
// ──────────────────────────────────────────────────────────

function wrapSubExpr(r: ExpressionEvalResult): ConditionResult {
  return {
    raw: r.raw,
    lhs: `(${r.raw})`,
    lhsValue: null,
    operator: "",
    rhs: "",
    rhsValue: null,
    result: r.result,
    explanation: r.explanation,
    nestedExpr: r,
  };
}

// ──────────────────────────────────────────────────────────
// Resolve a JWT nested path:
//   auth.jwt() -> 'key' ->> 'subkey'
//   (auth.jwt() -> 'key') ->> 'subkey'
// Returns { path: string[], value: unknown | undefined }
// ──────────────────────────────────────────────────────────

function resolveJwtPath(
  jwtClaims: Record<string, unknown>,
  keys: string[],
): unknown {
  let cur: unknown = jwtClaims;
  for (const k of keys) {
    if (cur === null || cur === undefined || typeof cur !== "object") {
      return undefined;
    }
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

// ──────────────────────────────────────────────────────────
// Leaf expression patterns
// ──────────────────────────────────────────────────────────

function evalLeaf(rawInput: string, ctx: EvalContext): ConditionResult {
  // Strip cast suffixes before matching (e.g., column::text = 'val')
  const raw = rawInput.trim();
  const expr = stripCast(raw);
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

  // ── NOT (expr) ───────────────────────────────────────
  const notMatch = /^NOT\s+(.+)$/i.exec(expr);
  if (notMatch) {
    const inner = stripOuterParens(notMatch[1]);
    const sub = evaluateExpression(inner, ctx);
    const negResult = sub.result === null ? null : !sub.result;
    return {
      raw,
      lhs: `NOT`,
      lhsValue: null,
      operator: "",
      rhs: inner,
      rhsValue: null,
      result: negResult,
      explanation: negResult === null
        ? `NOT (indeterminate) — inner expression could not be evaluated`
        : `NOT (${sub.explanation})`,
      nestedExpr: sub,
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
      explanation: isAnon
        ? "User is anonymous"
        : `User is authenticated (uid = "${ctx.userId}")`,
    };
  }

  // ── auth.uid() = column ──────────────────────────────
  const uidEqCol = /^auth\.uid\(\)\s*=\s*(\w+)$/i.exec(expr);
  if (uidEqCol) {
    const col = uidEqCol[1];
    const rowVal = ctx.payload[col];
    // If the column is absent from the payload we cannot evaluate — return
    // null (indeterminate) rather than false so the engine shows a clear
    // "missing from row data" explanation instead of a silent DENIED.
    if (rowVal === undefined) {
      return {
        raw,
        lhs: "auth.uid()",
        lhsValue: ctx.userId || "(empty)",
        operator: "=",
        rhs: col,
        rhsValue: "(not in payload)",
        result: null,
        explanation: `Column "${col}" is not in the row payload — add it to the Row Data JSON with value "${ctx.userId || "<user-id>"}" to evaluate this expression`,
      };
    }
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
    if (rowVal === undefined) {
      return {
        raw,
        lhs: col,
        lhsValue: "(not in payload)",
        operator: "=",
        rhs: "auth.uid()",
        rhsValue: ctx.userId || "(empty)",
        result: null,
        explanation: `Column "${col}" is not in the row payload — add it to the Row Data JSON with value "${ctx.userId || "<user-id>"}" to evaluate this expression`,
      };
    }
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

  // ── auth.uid() != / <> column ────────────────────────
  const uidNeqCol = /^auth\.uid\(\)\s*(?:!=|<>)\s*(\w+)$/i.exec(expr);
  if (uidNeqCol) {
    const col = uidNeqCol[1];
    const rowVal = ctx.payload[col];
    if (rowVal === undefined) {
      return {
        raw,
        lhs: "auth.uid()",
        lhsValue: ctx.userId || "(empty)",
        operator: "!=",
        rhs: col,
        rhsValue: "(not in payload)",
        result: null,
        explanation: `Column "${col}" is not in the row payload — add it to the Row Data JSON to evaluate this expression`,
      };
    }
    const result = rowVal !== ctx.userId;
    return {
      raw,
      lhs: "auth.uid()",
      lhsValue: ctx.userId || "(empty)",
      operator: "!=",
      rhs: col,
      rhsValue: str(rowVal),
      result,
      explanation: result
        ? `auth.uid() "${ctx.userId}" differs from ${col} "${str(rowVal)}"`
        : `auth.uid() matches ${col} — both are "${ctx.userId}" (inequality is FALSE)`,
    };
  }

  // ── column != / <> auth.uid() ────────────────────────
  const colNeqUid = /^(\w+)\s*(?:!=|<>)\s*auth\.uid\(\)$/i.exec(expr);
  if (colNeqUid) {
    const col = colNeqUid[1];
    const rowVal = ctx.payload[col];
    if (rowVal === undefined) {
      return {
        raw,
        lhs: col,
        lhsValue: "(not in payload)",
        operator: "!=",
        rhs: "auth.uid()",
        rhsValue: ctx.userId || "(empty)",
        result: null,
        explanation: `Column "${col}" is not in the row payload — add it to the Row Data JSON to evaluate this expression`,
      };
    }
    const result = rowVal !== ctx.userId;
    return {
      raw,
      lhs: col,
      lhsValue: str(rowVal),
      operator: "!=",
      rhs: "auth.uid()",
      rhsValue: ctx.userId || "(empty)",
      result,
      explanation: result
        ? `${col} "${str(rowVal)}" differs from auth.uid() "${ctx.userId}"`
        : `${col} matches auth.uid() — both are "${ctx.userId}" (inequality is FALSE)`,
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

  // ── auth.role() != / <> 'role' ───────────────────────
  const roleNeqLit = /^auth\.role\(\)\s*(?:!=|<>)\s*'([^']+)'$/i.exec(expr);
  if (roleNeqLit) {
    const expected = roleNeqLit[1];
    const result = ctx.role !== expected;
    return {
      raw,
      lhs: "auth.role()",
      lhsValue: ctx.role,
      operator: "!=",
      rhs: `'${expected}'`,
      rhsValue: null,
      result,
      explanation: result
        ? `Role "${ctx.role}" ≠ "${expected}"`
        : `Role "${ctx.role}" = "${expected}" (inequality is FALSE)`,
    };
  }

  // ── (auth.jwt() -> 'key') ->> 'subkey' = 'value' ────
  const jwtNestedParen =
    /^\(\s*auth\.jwt\(\)\s*->\s*'([^']+)'\s*\)\s*->>\s*'([^']+)'\s*=\s*'([^']+)'$/i.exec(expr);
  if (jwtNestedParen) {
    const [, obj, subKey, expected] = jwtNestedParen;
    const actual = resolveJwtPath(ctx.jwtClaims, [obj, subKey]);
    const match = str(actual) === expected;
    const path = `auth.jwt()->'${obj}'->>'${subKey}'`;
    return {
      raw,
      lhs: path,
      lhsValue: actual !== undefined ? str(actual) : "(missing)",
      operator: "=",
      rhs: `'${expected}'`,
      rhsValue: null,
      result: actual === undefined ? null : match,
      explanation:
        actual === undefined
          ? `JWT claim ${path} is missing`
          : match
            ? `${path} = "${expected}"`
            : `${path} is "${str(actual)}" (expected "${expected}")`,
    };
  }

  // ── auth.jwt() -> 'key' ->> 'subkey' = 'value' ───────
  const jwtNestedNoParen =
    /^auth\.jwt\(\)\s*->\s*'([^']+)'\s*->>\s*'([^']+)'\s*=\s*'([^']+)'$/i.exec(expr);
  if (jwtNestedNoParen) {
    const [, obj, subKey, expected] = jwtNestedNoParen;
    const actual = resolveJwtPath(ctx.jwtClaims, [obj, subKey]);
    const match = str(actual) === expected;
    const path = `auth.jwt()->'${obj}'->>'${subKey}'`;
    return {
      raw,
      lhs: path,
      lhsValue: actual !== undefined ? str(actual) : "(missing)",
      operator: "=",
      rhs: `'${expected}'`,
      rhsValue: null,
      result: actual === undefined ? null : match,
      explanation:
        actual === undefined
          ? `JWT claim ${path} is missing`
          : match
            ? `${path} = "${expected}"`
            : `${path} is "${str(actual)}" (expected "${expected}")`,
    };
  }

  // ── auth.jwt() ->> 'key' = 'value' ──────────────────
  const jwtClaim =
    /^auth\.jwt\(\)\s*->>\s*'([^']+)'\s*=\s*'([^']+)'$/i.exec(expr);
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
      result: actual === undefined ? null : match,
      explanation:
        actual === undefined
          ? `JWT claim "${key}" is not present`
          : match
            ? `JWT claim "${key}" = "${expected}"`
            : `JWT claim "${key}" is "${str(actual)}" (expected "${expected}")`,
    };
  }

  // ── auth.jwt() ->> 'key' != / <> 'value' ─────────────
  const jwtClaimNeq =
    /^auth\.jwt\(\)\s*->>\s*'([^']+)'\s*(?:!=|<>)\s*'([^']+)'$/i.exec(expr);
  if (jwtClaimNeq) {
    const key = jwtClaimNeq[1];
    const expected = jwtClaimNeq[2];
    const actual = ctx.jwtClaims[key];
    const result = actual === undefined ? null : str(actual) !== expected;
    return {
      raw,
      lhs: `auth.jwt() ->> '${key}'`,
      lhsValue: actual !== undefined ? str(actual) : "(missing)",
      operator: "!=",
      rhs: `'${expected}'`,
      rhsValue: null,
      result,
      explanation:
        actual === undefined
          ? `JWT claim "${key}" is not present`
          : result
            ? `JWT claim "${key}" "${str(actual)}" ≠ "${expected}"`
            : `JWT claim "${key}" = "${expected}" (inequality is FALSE)`,
    };
  }

  // ── column IN ('a', 'b', 'c') ────────────────────────
  const colIn = /^(\w+)\s+IN\s*\(([^)]+)\)$/i.exec(expr);
  if (colIn) {
    const col = colIn[1];
    const listStr = colIn[2];
    const values = listStr.match(/'([^']*)'/g)?.map((s) => s.slice(1, -1)) ??
      listStr.split(",").map((s) => s.trim().replace(/^'|'$/g, ""));
    const rowVal = str(ctx.payload[col]);
    const included = values.includes(rowVal);
    return {
      raw,
      lhs: col,
      lhsValue: rowVal,
      operator: "IN",
      rhs: `(${values.map((v) => `'${v}'`).join(", ")})`,
      rhsValue: null,
      result: ctx.payload[col] === undefined ? null : included,
      explanation: ctx.payload[col] === undefined
        ? `${col} is not in the row payload — cannot evaluate`
        : included
          ? `${col} "${rowVal}" is in the list`
          : `${col} "${rowVal}" is not in (${values.map((v) => `'${v}'`).join(", ")})`,
    };
  }

  // ── column NOT IN ('a', 'b', 'c') ────────────────────
  const colNotIn = /^(\w+)\s+NOT\s+IN\s*\(([^)]+)\)$/i.exec(expr);
  if (colNotIn) {
    const col = colNotIn[1];
    const listStr = colNotIn[2];
    const values = listStr.match(/'([^']*)'/g)?.map((s) => s.slice(1, -1)) ??
      listStr.split(",").map((s) => s.trim().replace(/^'|'$/g, ""));
    const rowVal = str(ctx.payload[col]);
    const excluded = !values.includes(rowVal);
    return {
      raw,
      lhs: col,
      lhsValue: rowVal,
      operator: "NOT IN",
      rhs: `(${values.map((v) => `'${v}'`).join(", ")})`,
      rhsValue: null,
      result: ctx.payload[col] === undefined ? null : excluded,
      explanation: ctx.payload[col] === undefined
        ? `${col} is not in the row payload — cannot evaluate`
        : excluded
          ? `${col} "${rowVal}" is not in the list`
          : `${col} "${rowVal}" is in (${values.map((v) => `'${v}'`).join(", ")}) — NOT IN is FALSE`,
    };
  }

  // ── column LIKE / ILIKE 'pattern' ────────────────────
  const colLike = /^(\w+)\s+(I?LIKE)\s+'([^']*)'$/i.exec(expr);
  if (colLike) {
    const col = colLike[1];
    const op = colLike[2].toUpperCase();
    const pattern = colLike[3];
    const rowVal = ctx.payload[col];
    if (rowVal === undefined || rowVal === null) {
      return {
        raw,
        lhs: col,
        lhsValue: "(null)",
        operator: op,
        rhs: `'${pattern}'`,
        rhsValue: null,
        result: false,
        explanation: `${col} is NULL — ${op} is FALSE`,
      };
    }
    // Convert SQL LIKE pattern to RegExp
    const regexStr =
      "^" +
      pattern
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&") // escape regex chars
        .replace(/%/g, ".*")
        .replace(/_/g, ".") +
      "$";
    const flags = op === "ILIKE" ? "i" : "";
    let matched = false;
    try {
      matched = new RegExp(regexStr, flags).test(String(rowVal));
    } catch {
      matched = false;
    }
    return {
      raw,
      lhs: col,
      lhsValue: str(rowVal),
      operator: op,
      rhs: `'${pattern}'`,
      rhsValue: null,
      result: matched,
      explanation: matched
        ? `${col} "${str(rowVal)}" matches pattern '${pattern}'`
        : `${col} "${str(rowVal)}" does not match pattern '${pattern}'`,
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

  // ── column != / <> 'string literal' ─────────────────
  const colNeqStr = /^(\w+)\s*(?:!=|<>)\s*'([^']*)'$/i.exec(expr);
  if (colNeqStr) {
    const col = colNeqStr[1];
    const expected = colNeqStr[2];
    const rowVal = ctx.payload[col];
    const result = str(rowVal) !== expected;
    return {
      raw,
      lhs: col,
      lhsValue: str(rowVal),
      operator: "!=",
      rhs: `'${expected}'`,
      rhsValue: null,
      result,
      explanation: result
        ? `${col} "${str(rowVal)}" ≠ "${expected}"`
        : `${col} = "${expected}" (inequality is FALSE)`,
    };
  }

  // ── column = true / column = false ──────────────────
  const colEqBool = /^(\w+)\s*=\s*(true|false)$/i.exec(expr);
  if (colEqBool) {
    const col = colEqBool[1];
    const expected = colEqBool[2].toLowerCase() === "true";
    const rowVal = ctx.payload[col];
    const actual =
      rowVal === true || rowVal === "true" || rowVal === 1 || rowVal === "1";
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
      explanation: isNull
        ? `${col} is NULL`
        : `${col} is not NULL (value: ${str(rowVal)})`,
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

  // ── column != / <> number ────────────────────────────
  const colNeqNum = /^(\w+)\s*(?:!=|<>)\s*(\d+(?:\.\d+)?)$/i.exec(expr);
  if (colNeqNum) {
    const col = colNeqNum[1];
    const expected = Number(colNeqNum[2]);
    const rowVal = ctx.payload[col];
    const result = Number(rowVal) !== expected;
    return {
      raw,
      lhs: col,
      lhsValue: str(rowVal),
      operator: "!=",
      rhs: String(expected),
      rhsValue: null,
      result,
      explanation: result
        ? `${col} ${str(rowVal)} ≠ ${expected}`
        : `${col} = ${expected} (inequality is FALSE)`,
    };
  }

  // ── column > / < / >= / <= number ────────────────────
  const colCompNum =
    /^(\w+)\s*(>=|<=|>|<)\s*(\d+(?:\.\d+)?)$/i.exec(expr);
  if (colCompNum) {
    const col = colCompNum[1];
    const op = colCompNum[2] as ">=" | "<=" | ">" | "<";
    const expected = Number(colCompNum[3]);
    const rowVal = ctx.payload[col];
    const numVal = Number(rowVal);
    let result: boolean | null = null;
    if (rowVal !== undefined && rowVal !== null && !isNaN(numVal)) {
      if (op === ">") result = numVal > expected;
      else if (op === "<") result = numVal < expected;
      else if (op === ">=") result = numVal >= expected;
      else result = numVal <= expected;
    }
    return {
      raw,
      lhs: col,
      lhsValue: str(rowVal),
      operator: op,
      rhs: String(expected),
      rhsValue: null,
      result,
      explanation:
        result === null
          ? `${col} is "${str(rowVal)}" — cannot compare to ${expected}`
          : result
            ? `${col} ${str(rowVal)} ${op} ${expected}`
            : `${col} ${str(rowVal)} is NOT ${op} ${expected}`,
    };
  }

  // ── column > / < / >= / <= 'string' ──────────────────
  const colCompStr =
    /^(\w+)\s*(>=|<=|>|<)\s*'([^']*)'$/i.exec(expr);
  if (colCompStr) {
    const col = colCompStr[1];
    const op = colCompStr[2] as ">=" | "<=" | ">" | "<";
    const expected = colCompStr[3];
    const rowVal = str(ctx.payload[col]);
    let result: boolean | null = null;
    if (ctx.payload[col] !== undefined) {
      if (op === ">") result = rowVal > expected;
      else if (op === "<") result = rowVal < expected;
      else if (op === ">=") result = rowVal >= expected;
      else result = rowVal <= expected;
    }
    return {
      raw,
      lhs: col,
      lhsValue: rowVal,
      operator: op,
      rhs: `'${expected}'`,
      rhsValue: null,
      result,
      explanation:
        result === null
          ? `${col} is not in the payload — cannot compare`
          : result
            ? `${col} "${rowVal}" ${op} '${expected}'`
            : `${col} "${rowVal}" is NOT ${op} '${expected}'`,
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
    explanation: `Pattern not recognized — treated as indeterminate`,
  };
}

// ──────────────────────────────────────────────────────────
// Public: evaluate a full expression (handles compound, recursive)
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
    const subResults = orParts.map((p) =>
      evaluateExpression(stripOuterParens(p), ctx),
    );

    // Flatten single-leaf results; wrap compound sub-expressions
    const conditions: ConditionResult[] = subResults.map((r) => {
      if (r.connective === "NONE" && r.conditions.length === 1 && !r.conditions[0].nestedExpr) {
        return r.conditions[0];
      }
      return wrapSubExpr(r);
    });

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
    const subResults = andParts.map((p) =>
      evaluateExpression(stripOuterParens(p), ctx),
    );

    // Flatten single-leaf results; wrap compound sub-expressions
    const conditions: ConditionResult[] = subResults.map((r) => {
      if (r.connective === "NONE" && r.conditions.length === 1 && !r.conditions[0].nestedExpr) {
        return r.conditions[0];
      }
      return wrapSubExpr(r);
    });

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
