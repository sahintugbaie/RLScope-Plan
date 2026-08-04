/**
 * RLS Risk Scanner — pure analysis engine (no React, no DOM).
 *
 * Accepts a flat list of policies (same shape as PoliciesPage uses) and
 * returns a ScanResult containing all RiskFindings and a severity summary.
 *
 * Rules and what they detect:
 *
 *   CRITICAL
 *   ─────────
 *   always-true-using   USING expression is unconditionally TRUE — every row
 *                       is accessible to anyone matching the role.
 *   anon-write          INSERT / UPDATE / DELETE is granted to the `public`
 *                       or `anon` role — unauthenticated users can mutate data.
 *
 *   HIGH
 *   ─────────
 *   insert-no-check     PERMISSIVE INSERT policy has no WITH CHECK expression —
 *                       no validation on what data users can write.
 *   update-no-check     PERMISSIVE UPDATE policy has no WITH CHECK expression —
 *                       users can update rows to any arbitrary value.
 *   update-no-using     PERMISSIVE UPDATE policy has no USING expression —
 *                       users can target rows they do not own.
 *
 *   MEDIUM
 *   ─────────
 *   uid-not-null-check  WITH CHECK is exactly `auth.uid() IS NOT NULL` — this
 *                       only verifies the user is logged in, not that they own
 *                       the row. Any authenticated user can set any foreign key.
 *   duplicate-policy    Two or more PERMISSIVE policies share the same table,
 *                       command, and role. The later policy is redundant and
 *                       may shadow the intended security model.
 *
 *   LOW
 *   ─────────
 *   anon-read           A SELECT or ALL policy for the `public` / `anon` role
 *                       with a non-trivial USING expression. May be intentional
 *                       (public content), but warrants a deliberate review.
 */

// ──────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────

/** The policy shape coming from PoliciesPage or the demo mapper. */
export interface ScanPolicy {
  id: string;
  name: string;
  schema: string;
  table: string;
  role: string;
  command: "SELECT" | "INSERT" | "UPDATE" | "DELETE" | "ALL";
  type: "PERMISSIVE" | "RESTRICTIVE";
  /** USING expression (row visibility filter). */
  expression: string | null;
  /** WITH CHECK expression (write validation). */
  checkExpression: string | null;
}

export type RiskLevel = "critical" | "high" | "medium" | "low";

export interface RiskFinding {
  /** Unique finding ID (rule + policy). */
  id: string;
  ruleId: string;
  level: RiskLevel;
  title: string;
  /** Short prose explaining why this is a risk. */
  description: string;
  /** Concrete action the developer should take. */
  fix: string;
  /** Primary policy that triggered this finding. */
  policy: ScanPolicy;
  /** For duplicate/conflict rules: the other matching policies. */
  relatedPolicies?: ScanPolicy[];
}

export interface ScanSummary {
  critical: number;
  high: number;
  medium: number;
  low: number;
  total: number;
  scannedPolicies: number;
}

export interface ScanResult {
  findings: RiskFinding[];
  summary: ScanSummary;
  scannedAt: string;
}

// ──────────────────────────────────────────────────────────
// Expression helpers
// ──────────────────────────────────────────────────────────

const ANON_ROLES = new Set(["public", "anon"]);

/** Returns true when the expression evaluates unconditionally to TRUE. */
function isAlwaysTrue(expr: string | null): boolean {
  if (!expr) return false;
  const normalized = expr
    .trim()
    .toLowerCase()
    // strip Postgres type casts like ::boolean
    .replace(/::[a-z_]+(\[\])?/g, "")
    // strip outer whitespace and single-layer parentheses
    .replace(/^\(+\s*|\s*\)+$/g, "")
    .trim();
  return (
    normalized === "true" ||
    normalized === "1=1" ||
    normalized === "'t'" ||
    normalized === "1"
  );
}

/**
 * Returns true when the WITH CHECK expression is exactly
 * `auth.uid() IS NOT NULL` — which only checks the user is
 * authenticated, not that they own the row being written.
 */
function isOnlyUidNotNull(expr: string | null): boolean {
  if (!expr) return false;
  const normalized = expr
    .trim()
    .toLowerCase()
    // collapse internal whitespace
    .replace(/\s+/g, " ")
    // strip surrounding parens
    .replace(/^\(+\s*|\s*\)+$/g, "")
    .trim();
  return normalized === "auth.uid() is not null";
}

function isAnonRole(role: string): boolean {
  return ANON_ROLES.has(role.toLowerCase());
}

function coversWrite(
  command: ScanPolicy["command"],
): boolean {
  return (
    command === "INSERT" ||
    command === "UPDATE" ||
    command === "DELETE" ||
    command === "ALL"
  );
}

function coversInsert(command: ScanPolicy["command"]): boolean {
  return command === "INSERT" || command === "ALL";
}

function coversUpdate(command: ScanPolicy["command"]): boolean {
  return command === "UPDATE" || command === "ALL";
}

function coversSelect(command: ScanPolicy["command"]): boolean {
  return command === "SELECT" || command === "ALL";
}

// ──────────────────────────────────────────────────────────
// Per-policy rules
// ──────────────────────────────────────────────────────────

type PartialFinding = Omit<RiskFinding, "id" | "policy">;

/**
 * Checks a single policy against all non-duplicate rules.
 * Returns an array of findings (zero, one, or multiple per policy).
 */
function checkPolicy(
  policy: ScanPolicy,
): PartialFinding[] {
  const findings: PartialFinding[] = [];

  // ── CRITICAL: USING (true) ──────────────────────────────
  if (isAlwaysTrue(policy.expression)) {
    findings.push({
      ruleId: "always-true-using",
      level: "critical",
      title: "USING (true) — Unconditional Row Access",
      description:
        `Policy "${policy.name}" uses a USING expression that is always TRUE. ` +
        `Every row in "${policy.table}" is visible to any user matching the ` +
        `"${policy.role}" role — there is no per-row access control. ` +
        `This is the most permissive RLS configuration possible.`,
      fix:
        `Replace USING (true) with a meaningful condition that scopes access, ` +
        `such as \`user_id = auth.uid()\`, \`team_id = (auth.jwt()->'app_metadata'->>'team_id')\`, ` +
        `or \`is_public = true AND owner_id = auth.uid()\`. ` +
        `If broad access is intentional, document it explicitly and restrict by role or JWT claim instead.`,
    });
  }

  // ── CRITICAL: Anonymous write ────────────────────────────
  if (isAnonRole(policy.role) && coversWrite(policy.command)) {
    findings.push({
      ruleId: "anon-write",
      level: "critical",
      title: "Anonymous Write Access",
      description:
        `Policy "${policy.name}" allows unauthenticated users (role: "${policy.role}") ` +
        `to perform ${policy.command} operations on "${policy.table}". ` +
        `Any visitor — without an account — can modify or delete data in this table.`,
      fix:
        `Remove this policy or restrict it to the "authenticated" role. ` +
        `If you need to accept anonymous form submissions, use a dedicated ` +
        `server-side function with the service role rather than an RLS policy. ` +
        `Example fix: change role from "${policy.role}" to "authenticated" and add ` +
        `\`WITH CHECK (auth.uid() IS NOT NULL)\`.`,
    });
  }

  // ── HIGH: INSERT without WITH CHECK ─────────────────────
  if (
    policy.type === "PERMISSIVE" &&
    coversInsert(policy.command) &&
    !policy.checkExpression
  ) {
    findings.push({
      ruleId: "insert-no-check",
      level: "high",
      title: "INSERT Without WITH CHECK Expression",
      description:
        `Policy "${policy.name}" allows INSERT operations on "${policy.table}" ` +
        `but has no WITH CHECK expression. Without a check, users can insert rows ` +
        `with any field values — including setting \`user_id\` to another user's ID ` +
        `or bypassing ownership constraints entirely.`,
      fix:
        `Add a WITH CHECK clause that validates the new row's ownership. ` +
        `A common pattern: \`WITH CHECK (user_id = auth.uid())\`. ` +
        `This ensures users can only insert rows they legitimately own. ` +
        `For admin-only inserts, require a JWT role claim: ` +
        `\`WITH CHECK ((auth.jwt()->'app_metadata'->>'role') = 'admin')\`.`,
    });
  }

  // ── HIGH: UPDATE without WITH CHECK ─────────────────────
  if (
    policy.type === "PERMISSIVE" &&
    coversUpdate(policy.command) &&
    !policy.checkExpression
  ) {
    // Skip if the INSERT rule already fired for the same command (ALL)
    const alreadyFiredInsert =
      policy.command === "ALL" && !policy.checkExpression;
    if (!alreadyFiredInsert || policy.command === "UPDATE") {
      findings.push({
        ruleId: "update-no-check",
        level: "high",
        title: "UPDATE Without WITH CHECK Expression",
        description:
          `Policy "${policy.name}" permits UPDATE on "${policy.table}" ` +
          `with no WITH CHECK clause. A user who can target a row ` +
          `(via the USING expression) can update it to any value — including ` +
          `changing the owner field to another user's ID.`,
        fix:
          `Add a WITH CHECK clause to validate the new row state after the update. ` +
          `Typically this mirrors the USING expression: if USING is \`user_id = auth.uid()\`, ` +
          `set \`WITH CHECK (user_id = auth.uid())\`. ` +
          `Without this, a user could update \`user_id\` to reassign ownership to themselves.`,
      });
    }
  }

  // ── HIGH: UPDATE without USING ──────────────────────────
  if (
    policy.type === "PERMISSIVE" &&
    coversUpdate(policy.command) &&
    !policy.expression
  ) {
    findings.push({
      ruleId: "update-no-using",
      level: "high",
      title: "UPDATE Without USING Expression",
      description:
        `Policy "${policy.name}" has no USING expression for UPDATE on "${policy.table}". ` +
        `USING controls which rows a user can target for an update. ` +
        `Without it, any user matching the role can update any row in the table — ` +
        `including rows owned by other users.`,
      fix:
        `Add a USING expression to restrict which rows can be updated. ` +
        `Example: \`USING (user_id = auth.uid())\` limits updates to the user's own rows. ` +
        `You should also add a matching WITH CHECK to prevent reassigning ownership.`,
    });
  }

  // ── MEDIUM: WITH CHECK is only `auth.uid() IS NOT NULL` ─
  if (isOnlyUidNotNull(policy.checkExpression)) {
    findings.push({
      ruleId: "uid-not-null-check",
      level: "medium",
      title: "WITH CHECK Only Verifies Authentication",
      description:
        `Policy "${policy.name}" uses \`auth.uid() IS NOT NULL\` as its ` +
        `WITH CHECK expression. This only confirms the user is logged in — ` +
        `it does not verify ownership. Any authenticated user can set any ` +
        `\`user_id\` or foreign key field to any value, including another user's ID.`,
      fix:
        `Replace the check with an ownership assertion: \`WITH CHECK (user_id = auth.uid())\`. ` +
        `If the policy is for a table that doesn't have a user_id column, use a JWT ` +
        `claim instead: \`WITH CHECK ((auth.jwt()->'app_metadata'->>'org_id') = org_id)\`. ` +
        `The check should ensure the new row legitimately belongs to the requesting user.`,
    });
  }

  // ── LOW: Anonymous read (non-trivial USING) ─────────────
  if (
    isAnonRole(policy.role) &&
    coversSelect(policy.command) &&
    policy.expression &&
    !isAlwaysTrue(policy.expression)
  ) {
    findings.push({
      ruleId: "anon-read",
      level: "low",
      title: "Anonymous Read Access",
      description:
        `Policy "${policy.name}" allows unauthenticated users (role: "${policy.role}") ` +
        `to SELECT from "${policy.table}" where \`${policy.expression}\`. ` +
        `This may be intentional for public content, but it means any visitor ` +
        `can read matching rows without an account.`,
      fix:
        `Review whether this data should be publicly accessible. ` +
        `If you need to expose public records, consider using a dedicated public ` +
        `API endpoint (Edge Function) with explicit field selection instead of ` +
        `broad table access. Ensure sensitive columns (emails, tokens, private data) ` +
        `are not in this table, or use column-level security.`,
    });
  }

  return findings;
}

// ──────────────────────────────────────────────────────────
// Cross-policy rules
// ──────────────────────────────────────────────────────────

/**
 * Detects duplicate policies: two or more PERMISSIVE policies that cover
 * the same (table, command, role) combination. The first is the primary
 * finding; subsequent ones are referenced as `relatedPolicies`.
 *
 * Only generates one finding per unique duplicate group to avoid noise.
 */
type DuplicateFinding = PartialFinding & {
  policy: ScanPolicy;
  relatedPolicies: ScanPolicy[];
};

function checkDuplicates(policies: ScanPolicy[]): DuplicateFinding[] {
  const groups = new Map<string, ScanPolicy[]>();

  for (const p of policies) {
    if (p.type !== "PERMISSIVE") continue;
    const key = `${p.schema}.${p.table}::${p.command}::${p.role}`;
    const group = groups.get(key) ?? [];
    group.push(p);
    groups.set(key, group);
  }

  const findings: (PartialFinding & {
    policy: ScanPolicy;
    relatedPolicies: ScanPolicy[];
  })[] = [];

  for (const [, group] of groups) {
    if (group.length < 2) continue;
    const [primary, ...rest] = group;
    findings.push({
      ruleId: "duplicate-policy",
      level: "medium",
      title: "Duplicate Policies — Redundant Coverage",
      description:
        `${group.length} PERMISSIVE policies cover the same combination: ` +
        `table "${primary.table}", command ${primary.command}, role "${primary.role}". ` +
        `Policies: ${group.map((p) => `"${p.name}"`).join(", ")}. ` +
        `Because any one PERMISSIVE policy is sufficient to grant access, the extras ` +
        `are redundant — and may be masking a missed deletion or a copy-paste mistake.`,
      fix:
        `Audit the ${group.length} policies and remove or consolidate the duplicates. ` +
        `Keep the most specific one (with the strictest USING / WITH CHECK), ` +
        `or merge them into a single policy using OR conditions if both conditions ` +
        `are intentional: \`USING (condition_a OR condition_b)\`.`,
      policy: primary,
      relatedPolicies: rest,
    });
  }

  return findings;
}

// ──────────────────────────────────────────────────────────
// Public: scanPolicies
// ──────────────────────────────────────────────────────────

/** Severity order for sorting. */
const LEVEL_ORDER: Record<RiskLevel, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

let _findingSeq = 1;

/**
 * Scan a set of policies and return all findings with a severity summary.
 */
export function scanPolicies(policies: ScanPolicy[]): ScanResult {
  const allFindings: RiskFinding[] = [];

  // Per-policy rules
  for (const policy of policies) {
    const partials = checkPolicy(policy);
    for (const partial of partials) {
      allFindings.push({
        ...partial,
        id: `finding_${_findingSeq++}`,
        policy,
      });
    }
  }

  // Cross-policy rules
  const duplicates = checkDuplicates(policies);
  for (const dup of duplicates) {
    allFindings.push({
      ...dup,
      id: `finding_${_findingSeq++}`,
    });
  }

  // Sort: severity first, then table name for visual grouping
  allFindings.sort((a, b) => {
    const levelDiff = LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level];
    if (levelDiff !== 0) return levelDiff;
    return a.policy.table.localeCompare(b.policy.table);
  });

  const summary: ScanSummary = {
    critical: allFindings.filter((f) => f.level === "critical").length,
    high: allFindings.filter((f) => f.level === "high").length,
    medium: allFindings.filter((f) => f.level === "medium").length,
    low: allFindings.filter((f) => f.level === "low").length,
    total: allFindings.length,
    scannedPolicies: policies.length,
  };

  return {
    findings: allFindings,
    summary,
    scannedAt: new Date().toISOString(),
  };
}
