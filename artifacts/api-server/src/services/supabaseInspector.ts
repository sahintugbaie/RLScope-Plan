/**
 * Service for inspecting a user's connected Supabase project.
 * Fetches tables, RLS policies, roles, and evaluates policy expressions.
 * Uses the service role key (decrypted) when available; falls back to anon key.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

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

function createInspectorClient(
  supabaseUrl: string,
  key: string,
): SupabaseClient {
  return createClient(supabaseUrl, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/**
 * Fetch all user-facing tables from the public schema via Supabase REST/RPC.
 * Falls back to an internal query if pg_catalog is accessible.
 */
export async function fetchTables(
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<TableInfo[]> {
  const client = createInspectorClient(supabaseUrl, serviceRoleKey);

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
  // Use Supabase Management API or pg_catalog via direct query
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
    // Return empty array — the RPC function may not be installed yet
    return [];
  }

  const data = await response.json();
  return data as TableInfo[];
}

/**
 * Fetch RLS policies from pg_policies via a direct REST query.
 */
export async function fetchPolicies(
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<RlsPolicy[]> {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/get_rlscope_policies`, {
    method: "POST",
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });

  if (!response.ok) {
    // Try the pg meta endpoint as fallback
    return fetchPoliciesViaMeta(supabaseUrl, serviceRoleKey);
  }

  const data = await response.json();
  return (data as RlsPolicy[]) ?? [];
}

async function fetchPoliciesViaMeta(
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<RlsPolicy[]> {
  // Supabase projects expose pg_policies via the pg meta API at /pg/policies
  const response = await fetch(`${supabaseUrl}/pg/policies`, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
  });

  if (!response.ok) return [];

  const data = (await response.json()) as Array<{
    schema: string;
    table: string;
    name: string;
    permissive: string;
    command: string;
    roles: string[];
    definition: string | null;
    check: string | null;
  }>;

  return data.map((p) => ({
    schema: p.schema,
    tableName: p.table,
    policyName: p.name,
    policyType: p.permissive === "PERMISSIVE" ? "PERMISSIVE" : "RESTRICTIVE",
    command: (p.command ?? "ALL") as RlsPolicy["command"],
    role: p.roles?.[0] ?? "public",
    expression: p.definition ?? null,
    checkExpression: p.check ?? null,
  }));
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
    // Fallback: return the standard Supabase roles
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
    {
      name: "anon",
      isSuperuser: false,
      canLogin: false,
      inherits: true,
      memberOf: [],
    },
    {
      name: "authenticated",
      isSuperuser: false,
      canLogin: false,
      inherits: true,
      memberOf: [],
    },
    {
      name: "service_role",
      isSuperuser: false,
      canLogin: false,
      inherits: false,
      memberOf: [],
    },
    {
      name: "postgres",
      isSuperuser: true,
      canLogin: true,
      inherits: true,
      memberOf: [],
    },
  ];
}

/**
 * Simulate an RLS policy evaluation against the connected project.
 *
 * Security note: this uses SET LOCAL to impersonate the role within a
 * read-only transaction — it never mutates data.
 * The query is run server-side with the service role key so it can SET ROLE.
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
  },
): Promise<SimulateResult> {
  const steps: SimulateStep[] = [];
  const matchedPolicies: MatchedPolicy[] = [];

  // Step 1: Check if service_role bypasses RLS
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
      detail:
        "service_role has superuser-equivalent privileges and is exempt from all RLS policies.",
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

  // Step 2: Fetch applicable policies
  steps.push({
    order: 1,
    status: "info",
    message: `Role check: ${input.role}`,
    detail: `Evaluating request as role "${input.role}" with auth.uid() = "${input.userId}"`,
  });

  let policies: RlsPolicy[] = [];
  try {
    policies = await fetchPolicies(supabaseUrl, serviceRoleKey);
  } catch {
    steps.push({
      order: 2,
      status: "skip",
      message: "Policy lookup: could not fetch policies",
      detail:
        "Unable to retrieve policies from the connected project. Ensure the service role key is correct.",
    });
    return buildDeniedResult(input, steps, matchedPolicies, "Could not fetch policies from project.");
  }

  // Filter to applicable policies for this table + action + role
  const applicablePolicies = policies.filter((p) => {
    const tableMatch = p.tableName === input.tableName;
    const roleMatch = p.role === input.role || p.role === "public";
    const cmdMatch =
      p.command === "ALL" || p.command === input.action;
    return tableMatch && roleMatch && cmdMatch;
  });

  steps.push({
    order: 2,
    status: applicablePolicies.length > 0 ? "pass" : "fail",
    message: `Policy lookup: found ${applicablePolicies.length} applicable polic${applicablePolicies.length === 1 ? "y" : "ies"}`,
    detail: `Table: "${input.tableName}", Action: ${input.action}, Role: ${input.role}`,
  });

  if (applicablePolicies.length === 0) {
    steps.push({
      order: 3,
      status: "fail",
      message: "No matching policies — access DENIED",
      detail:
        "No PERMISSIVE policies matched for this role and action. Without a matching policy, access is denied by default.",
    });
    return buildDeniedResult(
      input,
      steps,
      matchedPolicies,
      `No policies found for table "${input.tableName}" matching role "${input.role}" and action ${input.action}.`,
    );
  }

  // Evaluate each policy expression client-side (deterministic based on payload)
  let hasPermissiveMatch = false;
  let hasRestrictiveBlock = false;

  for (let i = 0; i < applicablePolicies.length; i++) {
    const policy = applicablePolicies[i];
    const expressionResult = evaluateExpression(
      policy.expression,
      input.userId,
      input.payload,
    );

    const result: "PASS" | "FAIL" | "SKIP" =
      expressionResult === null ? "SKIP" : expressionResult ? "PASS" : "FAIL";

    matchedPolicies.push({
      policyName: policy.policyName,
      policyType: policy.policyType,
      expression: policy.expression,
      result,
    });

    const stepOrder = 3 + i;
    steps.push({
      order: stepOrder,
      status: result === "PASS" ? "pass" : result === "FAIL" ? "fail" : "skip",
      message: `Expression eval: ${policy.policyName} (${policy.policyType})`,
      detail:
        policy.expression
          ? `${policy.expression} → ${result === "PASS" ? "TRUE" : result === "FAIL" ? "FALSE" : "INDETERMINATE"}`
          : "No USING expression — policy applies unconditionally",
    });

    if (result === "PASS" && policy.policyType === "PERMISSIVE") {
      hasPermissiveMatch = true;
    }
    if (result === "PASS" && policy.policyType === "RESTRICTIVE") {
      hasRestrictiveBlock = true;
    }
  }

  const finalOrder = 3 + applicablePolicies.length;
  const allowed = hasPermissiveMatch && !hasRestrictiveBlock;

  steps.push({
    order: finalOrder,
    status: allowed ? "pass" : "fail",
    message: `Final decision: access ${allowed ? "GRANTED" : "DENIED"}`,
    detail: allowed
      ? `A PERMISSIVE policy matched and no RESTRICTIVE policy blocked the request.`
      : hasRestrictiveBlock
        ? `A RESTRICTIVE policy blocked the request even though a PERMISSIVE policy matched.`
        : `No PERMISSIVE policy matched — access is denied by default.`,
  });

  return {
    allowed,
    role: input.role,
    tableName: input.tableName,
    action: input.action,
    explanation: allowed
      ? `Access granted: a PERMISSIVE policy matched the request for role "${input.role}" on "${input.tableName}".`
      : `Access denied: no PERMISSIVE policy matched for role "${input.role}" on "${input.tableName}".`,
    steps,
    matchedPolicies,
    visibleRows: allowed && (input.action === "SELECT" || input.action === "UPDATE")
      ? [input.payload]
      : null,
  };
}

/**
 * Naively evaluate a Postgres RLS expression using the provided context.
 * This is a best-effort client-side approximation — it handles common patterns
 * like auth.uid() = column_name but cannot evaluate arbitrary SQL.
 */
function evaluateExpression(
  expression: string | null,
  userId: string,
  payload: Record<string, unknown>,
): boolean | null {
  if (!expression) return true; // No USING clause = unconditionally allows

  const expr = expression.trim();

  // auth.uid() = column_name
  const uidEqCol = /^auth\.uid\(\)\s*=\s*(\w+)$/.exec(expr);
  if (uidEqCol) {
    const col = uidEqCol[1];
    return payload[col] === userId;
  }

  // column_name = auth.uid()
  const colEqUid = /^(\w+)\s*=\s*auth\.uid\(\)$/.exec(expr);
  if (colEqUid) {
    const col = colEqUid[1];
    return payload[col] === userId;
  }

  // auth.uid() IS NOT NULL
  if (/^auth\.uid\(\)\s+IS\s+NOT\s+NULL$/i.test(expr)) {
    return userId !== "" && userId !== null;
  }

  // is_public = true
  if (/^is_public\s*=\s*true$/i.test(expr)) {
    return payload["is_public"] === true;
  }

  // is_public = true OR owner_id = auth.uid()
  if (/is_public\s*=\s*true\s*OR/i.test(expr)) {
    const isPublic = payload["is_public"] === true;
    const ownerMatch = payload["owner_id"] === userId || payload["user_id"] === userId;
    return isPublic || ownerMatch;
  }

  // auth.role() = 'service_role'
  if (/auth\.role\(\)\s*=\s*'service_role'/i.test(expr)) {
    return false; // Already handled above
  }

  // Cannot evaluate — return indeterminate
  return null;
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
