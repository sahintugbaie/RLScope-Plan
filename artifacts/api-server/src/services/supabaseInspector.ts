/**
 * Service for inspecting a user's connected Supabase project.
 * Fetches tables, RLS policies, roles, and evaluates policy expressions.
 * Uses the service role key (decrypted) when available; falls back to anon key.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createProjectAnonClient } from "../lib/supabase";

export interface TableInfo {
  schema: string;
  name: string;
  estimatedRowCount: number | null;
  hasRls: boolean;
  rlsEnabled: boolean;
  policyCount: number;
}

export interface RlsPolicy {
  schema: string;
  tableName: string;
  policyName: string;
  policyType: "PERMISSIVE" | "RESTRICTIVE";
  command: "ALL" | "SELECT" | "INSERT" | "UPDATE" | "DELETE";
  role: string;
  expression: string | null;
  checkExpression: string | null;
}

export interface DbRole {
  name: string;
  isSuperuser: boolean;
  canLogin: boolean;
  inherits: boolean;
  memberOf: string[];
}

export interface SimulateStep {
  order: number;
  status: "pass" | "fail" | "skip" | "info";
  message: string;
  detail?: string | null;
}

export interface MatchedPolicy {
  policyName: string;
  policyType: string;
  expression: string | null;
  checkExpression: string | null;
  usingResult: "PASS" | "FAIL" | "SKIP" | "INDET";
  checkResult: "PASS" | "FAIL" | "SKIP" | "INDET";
  result: "PASS" | "FAIL" | "SKIP";
}

export interface SimulateResult {
  allowed: boolean;
  role: string;
  tableName: string;
  action: string;
  explanation: string;
  steps: SimulateStep[];
  matchedPolicies: MatchedPolicy[];
  visibleRows: Record<string, unknown>[] | null;
}
/**
 * Fetch all user-facing tables from the public schema via Supabase REST/RPC.
 * Falls back to an internal query if pg_catalog is accessible.
 */
export async function fetchTables(
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<TableInfo[]> {
  const client = createProjectAnonClient(supabaseUrl, serviceRoleKey);

  // Query information_schema and pg_policies via RPC
  const { data, error } = await client.rpc("get_rlscope_tables");

  if (error) {
    // Fallback: query via REST meta endpoint
    return fetchTablesViaRest(supabaseUrl, serviceRoleKey);
  }

  return data as TableInfo[];
}

async function fetchTablesViaRest(
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<TableInfo[]> {
  const response = await fetch(
    `${supabaseUrl}/rest/v1/rpc/get_rlscope_tables`,
    {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    },
  );

  if (!response.ok) {
    return [];
  }

  const data = await response.json();
  return data as TableInfo[];
}

/**
 * SQL that must be run once in the user's Supabase project SQL editor.
 * Creates a SECURITY DEFINER function in `public` that reads
 * pg_catalog.pg_policies — the only reliable way to list RLS policies
 * with a service_role key, since pg_catalog is not exposed via PostgREST
 * (PGRST106: "Only the following schemas are exposed: public, graphql_public")
 * and the /pg/policies pg-meta API is internal and not accessible publicly.
 */
export const RLSCOPE_SETUP_SQL = `-- Run this once in your Supabase SQL editor to allow RLScope to read your policies.
-- If you previously ran an older version, run it again — CREATE OR REPLACE will update
-- the function and fix a visibility bug in the original pg_policies-based query.
CREATE OR REPLACE FUNCTION public.get_rlscope_policies()
RETURNS TABLE (
  schema            text,
  "tableName"       text,
  "policyName"      text,
  "policyType"      text,
  command           text,
  role              text,
  expression        text,
  "checkExpression" text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  -- Queries pg_catalog.pg_policy (the raw catalog table) instead of the
  -- pg_policies view.  The view applies pg_has_role() visibility filtering that
  -- can exclude real policies on Supabase's restricted postgres role.
  -- The base catalog table has no such filter and always returns all policies.
  SELECT
    n.nspname::text,
    c.relname::text,
    pol.polname::text,
    CASE WHEN pol.polpermissive THEN 'PERMISSIVE'::text ELSE 'RESTRICTIVE'::text END,
    CASE pol.polcmd
      WHEN 'r' THEN 'SELECT'::text
      WHEN 'a' THEN 'INSERT'::text
      WHEN 'w' THEN 'UPDATE'::text
      WHEN 'd' THEN 'DELETE'::text
      ELSE       'ALL'::text
    END,
    CASE
      WHEN pol.polroles = ARRAY[0::oid] THEN 'public'::text
      ELSE (SELECT rolname::text FROM pg_catalog.pg_roles WHERE oid = pol.polroles[1])
    END,
    pg_catalog.pg_get_expr(pol.polqual, pol.polrelid),
    pg_catalog.pg_get_expr(pol.polwithcheck, pol.polrelid)
  FROM pg_catalog.pg_policy pol
  JOIN pg_catalog.pg_class  c ON c.oid = pol.polrelid
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace;
$$;

GRANT EXECUTE ON FUNCTION public.get_rlscope_policies() TO service_role;`;

/**
 * Thrown by fetchPolicies when get_rlscope_policies does not exist in the
 * user's project.  The caller should surface RLSCOPE_SETUP_SQL to the user.
 */
export class SetupRequiredError extends Error {
  readonly setupSql: string;
  constructor() {
    super(
      "The function public.get_rlscope_policies() does not exist in your Supabase project. " +
        "Run the one-time setup SQL shown below in the Supabase SQL editor, then click Refresh again.",
    );
    this.name = "SetupRequiredError";
    this.setupSql = RLSCOPE_SETUP_SQL;
  }
}

/**
 * Fetch RLS policies by calling the get_rlscope_policies() RPC helper.
 *
 * That function must exist in the user's public schema (SECURITY DEFINER,
 * reads pg_catalog.pg_policies).  If it is absent PostgREST returns
 * PGRST202 (404); we throw SetupRequiredError so the caller can surface
 * the one-time setup SQL to the user.
 *
 * There is no working fallback: pg_catalog is not in PostgREST's exposed
 * schemas (PGRST106) and /pg/policies is a Supabase-internal endpoint that
 * is never publicly accessible.
 */
export async function fetchPolicies(
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<RlsPolicy[]> {
  // Normalise URL — strip any accidental /rest/v1 suffix stored by older
  // versions of the Connect Project flow.
  const base = supabaseUrl.replace(/\/rest\/v1\/?$/, "").replace(/\/$/, "");

  const response = await fetch(`${base}/rest/v1/rpc/get_rlscope_policies`, {
    method: "POST",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });

  if (!response.ok) {
    // PGRST202 (HTTP 404): function not found in schema cache.
    // Any other non-ok status is also unrecoverable without a working function.
    throw new SetupRequiredError();
  }

  const data = await response.json();
  return (data as RlsPolicy[]) ?? [];
}

/**
 * Fetch database roles from the connected project.
 */
export async function fetchRoles(
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<DbRole[]> {
  const response = await fetch(`${supabaseUrl}/pg/roles`, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
  });

  if (!response.ok) {
    return getDefaultSupabaseRoles();
  }

  const data = (await response.json()) as Array<{
    name: string;
    is_superuser: boolean;
    can_login: boolean;
    inherit_role: boolean;
    member_of: string[];
  }>;

  return data.map((r) => ({
    name: r.name,
    isSuperuser: r.is_superuser,
    canLogin: r.can_login,
    inherits: r.inherit_role,
    memberOf: r.member_of ?? [],
  }));
}

function getDefaultSupabaseRoles(): DbRole[] {
  return [
    { name: "anon", isSuperuser: false, canLogin: false, inherits: true, memberOf: [] },
    { name: "authenticated", isSuperuser: false, canLogin: false, inherits: true, memberOf: [] },
    { name: "service_role", isSuperuser: false, canLogin: false, inherits: false, memberOf: [] },
    { name: "postgres", isSuperuser: true, canLogin: true, inherits: true, memberOf: [] },
  ];
}

// ──────────────────────────────────────────────────────────
// Expression evaluator (server-side, mirrors frontend engine)
// ──────────────────────────────────────────────────────────

interface EvalCtx {
  userId: string;
  role: string;
  payload: Record<string, unknown>;
  jwtClaims: Record<string, unknown>;
}

type TriBool = boolean | null; // null = indeterminate

function strVal(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  return String(v);
}

function stripCast(s: string): string {
  return s.replace(/::[a-zA-Z_][a-zA-Z0-9_]*(\[\])?$/, "").trim();
}

function stripOuterParens(s: string): string {
  s = s.trim();
  let depth = 0;
  let balanced = true;
  for (const ch of s.slice(1, -1)) {
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (depth < 0) { balanced = false; break; }
  }
  if (s.startsWith("(") && s.endsWith(")") && balanced && depth === 0) {
    return stripOuterParens(s.slice(1, -1).trim());
  }
  return s;
}

function splitTopLevel(expr: string, keyword: "AND" | "OR"): string[] {
  const parts: string[] = [];
  let depth = 0, inStr = false, strCh = "", start = 0;
  const up = expr.toUpperCase();
  const kwLen = keyword.length;

  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (!inStr && (ch === "'" || ch === '"')) { inStr = true; strCh = ch; }
    else if (inStr && ch === strCh) { inStr = false; }
    if (!inStr) {
      if (ch === "(") depth++;
      else if (ch === ")") depth--;
      else if (
        depth === 0 &&
        up.slice(i, i + kwLen) === keyword &&
        (i === 0 || /\W/.test(expr[i - 1])) &&
        (i + kwLen >= expr.length || /\W/.test(expr[i + kwLen]))
      ) {
        parts.push(expr.slice(start, i).trim());
        start = i + kwLen;
        i += kwLen - 1;
      }
    }
  }
  if (start < expr.length) parts.push(expr.slice(start).trim());
  return parts.length > 1 ? parts : [];
}

function resolveJwtPath(claims: Record<string, unknown>, keys: string[]): unknown {
  let cur: unknown = claims;
  for (const k of keys) {
    if (!cur || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

function evalLeaf(rawInput: string, ctx: EvalCtx): { result: TriBool; detail: string } {
  const expr = stripCast(rawInput.trim());
  const up = expr.toUpperCase();

  if (up === "TRUE") return { result: true, detail: "Always TRUE" };
  if (up === "FALSE") return { result: false, detail: "Always FALSE" };

  // NOT (expr)
  const notM = /^NOT\s+(.+)$/i.exec(expr);
  if (notM) {
    const inner = evalExpr(stripOuterParens(notM[1]), ctx);
    const r = inner.result === null ? null : !inner.result;
    return { result: r, detail: `NOT (${inner.detail})` };
  }

  // auth.uid() IS NOT NULL
  if (/^auth\.uid\(\)\s+IS\s+NOT\s+NULL$/i.test(expr)) {
    const ok = ctx.userId !== "" && ctx.userId != null;
    return { result: ok, detail: ok ? `user is authenticated (uid="${ctx.userId}")` : "user is anonymous" };
  }
  // auth.uid() IS NULL
  if (/^auth\.uid\(\)\s+IS\s+NULL$/i.test(expr)) {
    const ok = ctx.userId === "" || ctx.userId == null;
    return { result: ok, detail: ok ? "user is anonymous" : `user is authenticated` };
  }

  // auth.uid() = col
  const uidEqCol = /^auth\.uid\(\)\s*=\s*(\w+)$/i.exec(expr);
  if (uidEqCol) {
    const col = uidEqCol[1], rowVal = ctx.payload[col];
    const match = rowVal === ctx.userId;
    return { result: match, detail: match ? `auth.uid() = ${col} = "${ctx.userId}"` : `auth.uid() "${ctx.userId}" ≠ ${col} "${strVal(rowVal)}"` };
  }
  // col = auth.uid()
  const colEqUid = /^(\w+)\s*=\s*auth\.uid\(\)$/i.exec(expr);
  if (colEqUid) {
    const col = colEqUid[1], rowVal = ctx.payload[col];
    const match = rowVal === ctx.userId;
    return { result: match, detail: match ? `${col} = auth.uid() = "${ctx.userId}"` : `${col} "${strVal(rowVal)}" ≠ auth.uid() "${ctx.userId}"` };
  }
  // auth.uid() != col
  const uidNeqCol = /^auth\.uid\(\)\s*(?:!=|<>)\s*(\w+)$/i.exec(expr);
  if (uidNeqCol) {
    const col = uidNeqCol[1], rowVal = ctx.payload[col];
    const r = rowVal !== ctx.userId;
    return { result: r, detail: r ? `auth.uid() ≠ ${col}` : `auth.uid() = ${col} = "${ctx.userId}" (inequality FALSE)` };
  }
  // col != auth.uid()
  const colNeqUid = /^(\w+)\s*(?:!=|<>)\s*auth\.uid\(\)$/i.exec(expr);
  if (colNeqUid) {
    const col = colNeqUid[1], rowVal = ctx.payload[col];
    const r = rowVal !== ctx.userId;
    return { result: r, detail: r ? `${col} ≠ auth.uid()` : `${col} = auth.uid() (inequality FALSE)` };
  }

  // auth.role() = 'role'
  const roleEq = /^auth\.role\(\)\s*=\s*'([^']+)'$/i.exec(expr);
  if (roleEq) {
    const exp = roleEq[1], match = ctx.role === exp;
    return { result: match, detail: match ? `role is "${ctx.role}"` : `role "${ctx.role}" ≠ "${exp}"` };
  }
  // auth.role() != 'role'
  const roleNeq = /^auth\.role\(\)\s*(?:!=|<>)\s*'([^']+)'$/i.exec(expr);
  if (roleNeq) {
    const exp = roleNeq[1], r = ctx.role !== exp;
    return { result: r, detail: r ? `role "${ctx.role}" ≠ "${exp}"` : `role "${ctx.role}" = "${exp}" (inequality FALSE)` };
  }

  // (auth.jwt() -> 'key') ->> 'sub' = 'val'
  const jwtNP = /^\(\s*auth\.jwt\(\)\s*->\s*'([^']+)'\s*\)\s*->>\s*'([^']+)'\s*=\s*'([^']+)'$/i.exec(expr);
  if (jwtNP) {
    const actual = resolveJwtPath(ctx.jwtClaims, [jwtNP[1], jwtNP[2]]);
    const match = strVal(actual) === jwtNP[3];
    return { result: actual === undefined ? null : match, detail: actual === undefined ? `JWT path missing` : match ? `JWT match` : `JWT mismatch` };
  }
  // auth.jwt() -> 'key' ->> 'sub' = 'val'
  const jwtNN = /^auth\.jwt\(\)\s*->\s*'([^']+)'\s*->>\s*'([^']+)'\s*=\s*'([^']+)'$/i.exec(expr);
  if (jwtNN) {
    const actual = resolveJwtPath(ctx.jwtClaims, [jwtNN[1], jwtNN[2]]);
    const match = strVal(actual) === jwtNN[3];
    return { result: actual === undefined ? null : match, detail: actual === undefined ? `JWT path missing` : match ? `JWT match` : `JWT mismatch` };
  }
  // auth.jwt() ->> 'key' = 'val'
  const jwtClaim = /^auth\.jwt\(\)\s*->>\s*'([^']+)'\s*=\s*'([^']+)'$/i.exec(expr);
  if (jwtClaim) {
    const actual = ctx.jwtClaims[jwtClaim[1]];
    const match = strVal(actual) === jwtClaim[2];
    return { result: actual === undefined ? null : match, detail: actual === undefined ? `JWT claim "${jwtClaim[1]}" missing` : match ? `JWT match` : `JWT mismatch: "${strVal(actual)}" ≠ "${jwtClaim[2]}"` };
  }

  // column IN ('a', 'b')
  const colIn = /^(\w+)\s+IN\s*\(([^)]+)\)$/i.exec(expr);
  if (colIn) {
    const col = colIn[1], vals = colIn[2].match(/'([^']*)'/g)?.map(s => s.slice(1,-1)) ?? [];
    const rowVal = ctx.payload[col];
    const inc = vals.includes(strVal(rowVal));
    return { result: rowVal === undefined ? null : inc, detail: inc ? `${col} is in list` : `${col} "${strVal(rowVal)}" not in list` };
  }
  // column NOT IN
  const colNotIn = /^(\w+)\s+NOT\s+IN\s*\(([^)]+)\)$/i.exec(expr);
  if (colNotIn) {
    const col = colNotIn[1], vals = colNotIn[2].match(/'([^']*)'/g)?.map(s => s.slice(1,-1)) ?? [];
    const rowVal = ctx.payload[col];
    const exc = !vals.includes(strVal(rowVal));
    return { result: rowVal === undefined ? null : exc, detail: exc ? `${col} not in list` : `${col} "${strVal(rowVal)}" IS in list (NOT IN is FALSE)` };
  }

  // column LIKE / ILIKE 'pat'
  const colLike = /^(\w+)\s+(I?LIKE)\s+'([^']*)'$/i.exec(expr);
  if (colLike) {
    const col = colLike[1], op = colLike[2].toUpperCase(), pat = colLike[3];
    const rowVal = ctx.payload[col];
    if (rowVal === undefined || rowVal === null) return { result: false, detail: `${col} is NULL` };
    const re = new RegExp("^" + pat.replace(/[.*+?^${}()|[\]\\]/g,"\\$&").replace(/%/g,".*").replace(/_/g,".") + "$", op === "ILIKE" ? "i" : "");
    const match = re.test(String(rowVal));
    return { result: match, detail: match ? `${col} matches '${pat}'` : `${col} "${strVal(rowVal)}" does not match '${pat}'` };
  }

  // col = 'str'
  const colEqStr = /^(\w+)\s*=\s*'([^']*)'$/i.exec(expr);
  if (colEqStr) {
    const col = colEqStr[1], exp = colEqStr[2], rowVal = ctx.payload[col];
    const match = strVal(rowVal) === exp;
    return { result: match, detail: match ? `${col} = "${exp}"` : `${col} "${strVal(rowVal)}" ≠ "${exp}"` };
  }
  // col != 'str'
  const colNeqStr = /^(\w+)\s*(?:!=|<>)\s*'([^']*)'$/i.exec(expr);
  if (colNeqStr) {
    const col = colNeqStr[1], exp = colNeqStr[2], rowVal = ctx.payload[col];
    const r = strVal(rowVal) !== exp;
    return { result: r, detail: r ? `${col} "${strVal(rowVal)}" ≠ "${exp}"` : `${col} = "${exp}" (inequality FALSE)` };
  }
  // col = true/false
  const colEqBool = /^(\w+)\s*=\s*(true|false)$/i.exec(expr);
  if (colEqBool) {
    const col = colEqBool[1], exp = colEqBool[2].toLowerCase() === "true";
    const rowVal = ctx.payload[col];
    const actual = rowVal === true || rowVal === "true" || rowVal === 1;
    return { result: actual === exp, detail: actual === exp ? `${col} is ${exp}` : `${col} is ${strVal(rowVal)} (expected ${exp})` };
  }
  // col IS TRUE/FALSE
  const colIsBool = /^(\w+)\s+IS\s+(TRUE|FALSE)$/i.exec(expr);
  if (colIsBool) {
    const col = colIsBool[1], exp = colIsBool[2].toUpperCase() === "TRUE";
    const rowVal = ctx.payload[col];
    const actual = rowVal === true || rowVal === "true";
    return { result: actual === exp, detail: actual === exp ? `${col} IS ${exp}` : `${col} is ${strVal(rowVal)}` };
  }
  // col IS NOT NULL
  const colIsNotNull = /^(\w+)\s+IS\s+NOT\s+NULL$/i.exec(expr);
  if (colIsNotNull) {
    const col = colIsNotNull[1], rowVal = ctx.payload[col];
    const nn = rowVal !== null && rowVal !== undefined;
    return { result: nn, detail: nn ? `${col} is not NULL` : `${col} is NULL` };
  }
  // col IS NULL
  const colIsNull = /^(\w+)\s+IS\s+NULL$/i.exec(expr);
  if (colIsNull) {
    const col = colIsNull[1], rowVal = ctx.payload[col];
    const isNull = rowVal === null || rowVal === undefined;
    return { result: isNull, detail: isNull ? `${col} is NULL` : `${col} is not NULL` };
  }
  // col = number
  const colEqNum = /^(\w+)\s*=\s*(\d+(?:\.\d+)?)$/i.exec(expr);
  if (colEqNum) {
    const col = colEqNum[1], exp = Number(colEqNum[2]), rowVal = ctx.payload[col];
    const match = Number(rowVal) === exp;
    return { result: match, detail: match ? `${col} = ${exp}` : `${col} is ${strVal(rowVal)} (expected ${exp})` };
  }
  // col != number
  const colNeqNum = /^(\w+)\s*(?:!=|<>)\s*(\d+(?:\.\d+)?)$/i.exec(expr);
  if (colNeqNum) {
    const col = colNeqNum[1], exp = Number(colNeqNum[2]), rowVal = ctx.payload[col];
    const r = Number(rowVal) !== exp;
    return { result: r, detail: r ? `${col} ≠ ${exp}` : `${col} = ${exp} (inequality FALSE)` };
  }
  // col > / < / >= / <= number
  const colComp = /^(\w+)\s*(>=|<=|>|<)\s*(\d+(?:\.\d+)?)$/i.exec(expr);
  if (colComp) {
    const col = colComp[1], op = colComp[2], exp = Number(colComp[3]), rowVal = ctx.payload[col];
    const num = Number(rowVal);
    if (rowVal === undefined || rowVal === null || isNaN(num)) return { result: null, detail: `${col} is not numeric` };
    let r: boolean;
    if (op === ">") r = num > exp;
    else if (op === "<") r = num < exp;
    else if (op === ">=") r = num >= exp;
    else r = num <= exp;
    return { result: r, detail: `${col} ${num} ${op} ${exp}: ${r}` };
  }

  // EXISTS (subquery)
  if (/^EXISTS\s*\(/i.test(expr)) {
    return { result: null, detail: "EXISTS subquery — cannot evaluate without database access" };
  }

  return { result: null, detail: `Pattern not recognized: "${expr}"` };
}

function evalExpr(rawExpr: string, ctx: EvalCtx): { result: TriBool; detail: string } {
  const expr = stripOuterParens(rawExpr.trim());

  // OR
  const orParts = splitTopLevel(expr, "OR");
  if (orParts.length > 1) {
    const results = orParts.map(p => evalExpr(stripOuterParens(p), ctx));
    const anyTrue = results.some(r => r.result === true);
    const allFalse = results.every(r => r.result === false);
    const result = anyTrue ? true : allFalse ? false : null;
    return { result, detail: results.map(r => r.detail).join(" OR ") };
  }

  // AND
  const andParts = splitTopLevel(expr, "AND");
  if (andParts.length > 1) {
    const results = andParts.map(p => evalExpr(stripOuterParens(p), ctx));
    const anyFalse = results.some(r => r.result === false);
    const allTrue = results.every(r => r.result === true);
    const result = anyFalse ? false : allTrue ? true : null;
    return { result, detail: results.map(r => r.detail).join(" AND ") };
  }

  return evalLeaf(expr, ctx);
}

/**
 * Simulate an RLS policy evaluation.
 *
 * Accepts pre-fetched `policies` from the DB when available, so the route
 * avoids a live Supabase call on every simulation request.
 *
 * Falls back to a live fetch from Supabase when no policies are provided.
 */
export async function simulatePolicy(
  supabaseUrl: string,
  serviceRoleKey: string,
  input: {
    role: string;
    userId: string;
    tableName: string;
    action: "SELECT" | "INSERT" | "UPDATE" | "DELETE";
    payload: Record<string, unknown>;
    jwtClaims?: Record<string, unknown>;
    /** Pre-fetched policies from the app DB (avoids live Supabase call). */
    policies?: RlsPolicy[];
  },
): Promise<SimulateResult> {
  const steps: SimulateStep[] = [];
  const matchedPolicies: MatchedPolicy[] = [];
  const jwtClaims = input.jwtClaims ?? {};

  // Step 1: service_role bypasses RLS
  if (input.role === "service_role") {
    steps.push({
      order: 1,
      status: "info",
      message: "Role check: service_role",
      detail: "The service_role role bypasses Row Level Security entirely.",
    });
    steps.push({
      order: 2,
      status: "pass",
      message: "RLS bypass: GRANTED",
      detail: "service_role has superuser-equivalent privileges and is exempt from all RLS policies.",
    });
    return {
      allowed: true,
      role: input.role,
      tableName: input.tableName,
      action: input.action,
      explanation: "service_role bypasses all RLS policies by design.",
      steps,
      matchedPolicies: [],
      visibleRows: null,
    };
  }

  steps.push({
    order: 1,
    status: "info",
    message: `Role check: ${input.role}`,
    detail: `Evaluating as role "${input.role}" with auth.uid() = "${input.userId}"`,
  });

  // Resolve policies — use pre-fetched or fall back to live
  let policies: RlsPolicy[] = input.policies ?? [];
  if (policies.length === 0 && !input.policies) {
    try {
      policies = await fetchPolicies(supabaseUrl, serviceRoleKey);
    } catch {
      steps.push({
        order: 2,
        status: "skip",
        message: "Policy lookup: could not fetch policies",
        detail: "Unable to retrieve policies from the connected project.",
      });
      return buildDeniedResult(input, steps, matchedPolicies, "Could not fetch policies from project.");
    }
  }

  // Filter applicable policies
  const applicable = policies.filter((p) => {
    const tableMatch = p.tableName === input.tableName;
    const roleMatch = p.role === input.role || p.role === "public";
    const cmdMatch = p.command === "ALL" || p.command === input.action;
    return tableMatch && roleMatch && cmdMatch;
  });

  steps.push({
    order: 2,
    status: applicable.length > 0 ? "pass" : "fail",
    message: `Policy lookup: found ${applicable.length} applicable polic${applicable.length === 1 ? "y" : "ies"}`,
    detail: `Table: "${input.tableName}", Action: ${input.action}, Role: ${input.role}`,
  });

  if (applicable.length === 0) {
    steps.push({
      order: 3,
      status: "fail",
      message: "No matching policies — access DENIED",
      detail: "No PERMISSIVE policies matched. Without a matching policy, access is denied by default.",
    });
    return buildDeniedResult(input, steps, matchedPolicies,
      `No policies found for "${input.tableName}" matching role "${input.role}" and action ${input.action}.`);
  }

  const ctx: EvalCtx = {
    userId: input.userId,
    role: input.role,
    payload: input.payload,
    jwtClaims,
  };

  let hasPermissivePass = false;
  let hasRestrictiveBlock = false;

  for (let i = 0; i < applicable.length; i++) {
    const policy = applicable[i];
    const stepOrder = 3 + i;

    // Evaluate USING expression
    let usingEval: { result: TriBool; detail: string } = { result: null, detail: "N/A" };
    let usingLabel: "PASS" | "FAIL" | "SKIP" | "INDET" = "SKIP";

    const needsUsing = input.action !== "INSERT" || policy.expression;
    if (needsUsing && (input.action === "SELECT" || input.action === "UPDATE" || input.action === "DELETE")) {
      if (policy.expression) {
        usingEval = evalExpr(policy.expression, ctx);
        usingLabel = usingEval.result === true ? "PASS" : usingEval.result === false ? "FAIL" : "INDET";
      } else {
        usingEval = { result: true, detail: "No USING — unconditional" };
        usingLabel = "PASS";
      }
    }

    // Evaluate WITH CHECK expression
    let checkEval: { result: TriBool; detail: string } = { result: null, detail: "N/A" };
    let checkLabel: "PASS" | "FAIL" | "SKIP" | "INDET" = "SKIP";

    if (input.action === "INSERT" || input.action === "UPDATE") {
      if (policy.checkExpression) {
        checkEval = evalExpr(policy.checkExpression, ctx);
        checkLabel = checkEval.result === true ? "PASS" : checkEval.result === false ? "FAIL" : "INDET";
      } else {
        checkEval = { result: true, detail: "No WITH CHECK — unconditional" };
        checkLabel = "PASS";
      }
    }

    // Derive policy verdict
    const usingFailed = usingLabel === "FAIL";
    const checkFailed = checkLabel === "FAIL";
    const anyIndet = usingLabel === "INDET" || checkLabel === "INDET";

    let policyResult: "PASS" | "FAIL" | "SKIP";
    if (usingFailed || checkFailed) {
      policyResult = "FAIL";
    } else if (anyIndet) {
      policyResult = "SKIP"; // treat indeterminate as skip for decision purposes
    } else {
      policyResult = "PASS";
    }

    matchedPolicies.push({
      policyName: policy.policyName,
      policyType: policy.policyType,
      expression: policy.expression,
      checkExpression: policy.checkExpression,
      usingResult: usingLabel,
      checkResult: checkLabel,
      result: policyResult,
    });

    const detail = [
      policy.expression ? `USING: ${usingEval.detail}` : null,
      policy.checkExpression ? `CHECK: ${checkEval.detail}` : null,
    ].filter(Boolean).join(" | ");

    steps.push({
      order: stepOrder,
      status: policyResult === "PASS" ? "pass" : policyResult === "FAIL" ? "fail" : "skip",
      message: `${policy.policyName} (${policy.policyType}) → ${policyResult}`,
      detail: detail || `No expressions — policy applies unconditionally`,
    });

    if (policyResult === "PASS" && policy.policyType === "PERMISSIVE") hasPermissivePass = true;
    if (policyResult === "FAIL" && policy.policyType === "RESTRICTIVE") hasRestrictiveBlock = true;
  }

  const finalOrder = 3 + applicable.length;
  const allowed = hasPermissivePass && !hasRestrictiveBlock;

  steps.push({
    order: finalOrder,
    status: allowed ? "pass" : "fail",
    message: `Final decision: access ${allowed ? "GRANTED" : "DENIED"}`,
    detail: allowed
      ? "A PERMISSIVE policy matched and no RESTRICTIVE policy blocked the request."
      : hasRestrictiveBlock
        ? "A RESTRICTIVE policy blocked access even though a PERMISSIVE policy matched."
        : "No PERMISSIVE policy matched — access is denied by default.",
  });

  // Build effective SQL trace
  const permPolicies = applicable.filter(p => p.policyType === "PERMISSIVE");
  const restPolicies = applicable.filter(p => p.policyType === "RESTRICTIVE");
  const sqlLines: string[] = [
    `-- Session context`,
    `SET LOCAL ROLE ${input.role};`,
    `SET LOCAL "request.jwt.claims" = '${JSON.stringify({ sub: input.userId, role: input.role, ...jwtClaims })}';`,
    ``,
  ];

  if (input.action === "SELECT") {
    sqlLines.push(`SELECT * FROM ${input.tableName}`);
    sqlLines.push(`WHERE`);
    if (permPolicies.length > 0) {
      sqlLines.push(`  -- PERMISSIVE: at least one must pass`);
      sqlLines.push(`  (${permPolicies.map(p => p.expression ?? "true").join("\n   OR ")})`);
    }
    if (restPolicies.length > 0) {
      sqlLines.push(`  -- RESTRICTIVE: all must pass`);
      sqlLines.push(`  AND (${restPolicies.map(p => `(${p.expression ?? "true"})`).join(" AND ")})`);
    }
    sqlLines.push(`;`);
  } else if (input.action === "INSERT") {
    sqlLines.push(`INSERT INTO ${input.tableName} (...) VALUES (...)`);
    sqlLines.push(`-- WITH CHECK: (${permPolicies.map(p => p.checkExpression ?? "true").join(" OR ")})`);
    sqlLines.push(`;`);
  } else if (input.action === "UPDATE") {
    sqlLines.push(`UPDATE ${input.tableName} SET ...`);
    sqlLines.push(`WHERE (${permPolicies.map(p => p.expression ?? "true").join(" OR ")})`);
    if (permPolicies.some(p => p.checkExpression)) {
      sqlLines.push(`-- WITH CHECK: (${permPolicies.map(p => p.checkExpression ?? "true").join(" OR ")})`);
    }
    sqlLines.push(`;`);
  } else {
    sqlLines.push(`DELETE FROM ${input.tableName}`);
    sqlLines.push(`WHERE (${permPolicies.map(p => p.expression ?? "true").join(" OR ")})`);
    sqlLines.push(`;`);
  }

  sqlLines.push(``, `-- Result: ${allowed ? "ALLOWED ✓" : "DENIED ✗"}`);
  for (const mp of matchedPolicies) {
    const v = mp.result === "PASS" ? "PASS ✓" : mp.result === "FAIL" ? "FAIL ✗" : "INDET";
    const usingStr = mp.usingResult !== "SKIP" ? `USING=${mp.usingResult}` : "";
    const checkStr = mp.checkResult !== "SKIP" ? `CHECK=${mp.checkResult}` : "";
    const parts = [usingStr, checkStr].filter(Boolean).join(", ");
    sqlLines.push(`-- [${v}] ${mp.policyName} (${mp.policyType})${parts ? `: ${parts}` : ""}`);
  }

  return {
    allowed,
    role: input.role,
    tableName: input.tableName,
    action: input.action,
    explanation: allowed
      ? `Access granted: a PERMISSIVE policy matched for role "${input.role}" on "${input.tableName}".`
      : `Access denied: no PERMISSIVE policy matched for role "${input.role}" on "${input.tableName}".`,
    steps,
    matchedPolicies,
    visibleRows: allowed && (input.action === "SELECT" || input.action === "UPDATE")
      ? [input.payload]
      : null,
  };
}

function buildDeniedResult(
  input: { role: string; tableName: string; action: string; payload: Record<string, unknown> },
  steps: SimulateStep[],
  matchedPolicies: MatchedPolicy[],
  explanation: string,
): SimulateResult {
  return {
    allowed: false,
    role: input.role,
    tableName: input.tableName,
    action: input.action,
    explanation,
    steps,
    matchedPolicies,
    visibleRows: null,
  };
}
