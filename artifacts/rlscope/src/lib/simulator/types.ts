// ──────────────────────────────────────────────────────────
// Shared types for the RLS Simulator
// ──────────────────────────────────────────────────────────

export type SqlCommand = "SELECT" | "INSERT" | "UPDATE" | "DELETE";
export type PolicyType = "PERMISSIVE" | "RESTRICTIVE";
export type EvalStatus = "pass" | "fail" | "skip" | "bypass" | "indeterminate";

/** A single RLS policy loaded from the project (or demo mode). */
export interface RlsPolicy {
  id: string;
  schemaName: string;
  tableName: string;
  policyName: string;
  policyType: PolicyType;
  command: SqlCommand | "ALL";
  role: string; // "public" means all roles
  usingExpression: string | null;
  checkExpression: string | null;
}

/** Context passed into the expression evaluator. */
export interface EvalContext {
  userId: string;
  role: string;
  payload: Record<string, unknown>; // NEW.* / OLD.* row data
  jwtClaims: Record<string, unknown>;
}

/**
 * Result of evaluating a single atomic condition within an expression.
 * When the condition is itself a compound sub-expression (e.g. "(A OR B)"
 * inside a parent AND), `nestedExpr` holds the full recursive result so
 * the UI can render the inner clauses.
 */
export interface ConditionResult {
  raw: string; // The original clause text
  lhs: string; // Left-hand side description
  lhsValue: string | null; // Resolved LHS value
  operator: string; // = / IS NOT NULL / etc.
  rhs: string; // Right-hand side description
  rhsValue: string | null; // Resolved RHS value
  result: boolean | null; // null = indeterminate
  explanation: string;
  /** Set when this condition is itself a compound sub-expression. */
  nestedExpr?: ExpressionEvalResult;
}

/** Result of evaluating a full expression (possibly compound). */
export interface ExpressionEvalResult {
  raw: string;
  result: boolean | null;
  conditions: ConditionResult[];
  connective: "AND" | "OR" | "NONE";
  explanation: string;
}

/** Result of evaluating one policy against the current request. */
export interface PolicyEvalResult {
  policy: RlsPolicy;
  /** Whether this policy even applies (command + role match). */
  applicable: boolean;
  inapplicableReason?: string;
  /** Result of USING (SELECT/UPDATE/DELETE) expression. */
  usingResult: ExpressionEvalResult | null;
  /** Result of WITH CHECK (INSERT/UPDATE) expression. */
  checkResult: ExpressionEvalResult | null;
  /** Final verdict for this policy. */
  verdict: EvalStatus;
  /** Human-readable explanation of the verdict. */
  verdictReason: string;
}

/** The complete simulation result. */
export interface SimulationResult {
  id: string;
  timestamp: string;
  /** The request that was simulated. */
  request: {
    role: string;
    userId: string;
    tableName: string;
    command: SqlCommand;
    payload: Record<string, unknown>;
    jwtClaims: Record<string, unknown>;
  };
  /** Whether access is ultimately allowed. */
  allowed: boolean;
  /** Top-level verdict: "allowed" | "denied" | "bypass" */
  verdict: "allowed" | "denied" | "bypass";
  verdictReason: string;
  /** Evaluation of each applicable policy. */
  policyResults: PolicyEvalResult[];
  /** Stats. */
  stats: {
    total: number;
    applicable: number;
    passed: number;
    failed: number;
    skipped: number;
  };
  /** Generated SQL trace showing what PostgreSQL would execute. */
  sqlTrace: string;
  /** Rows that would be visible (for SELECT/UPDATE). */
  visibleRows: Record<string, unknown>[] | null;
  /** Source of policies (api | demo). */
  source: "api" | "demo";
}

/** A table from the connected project (or demo). */
export interface TableMeta {
  schemaName: string;
  tableName: string;
  hasRls: boolean;
  rlsForced: boolean;
  policyCount: number;
  samplePayload: Record<string, unknown>;
}

/** An entry in the simulation history. */
export interface HistoryEntry {
  result: SimulationResult;
  label: string; // short human label
}
