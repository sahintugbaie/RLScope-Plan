import { Router, type IRouter } from "express";
import { requireAuth } from "../middlewares/auth";
import { resolveProjectKeys } from "./projects";
import {
  ListProjectTablesParams,
  ListProjectTablesResponse,
  ListProjectPoliciesParams,
  ListProjectPoliciesResponse,
  ListProjectRolesParams,
  ListProjectRolesResponse,
  SimulatePolicyParams,
  SimulatePolicyBody,
  SimulatePolicyResponse,
  ImportProjectPoliciesParams,
  ImportProjectPoliciesResponse,
} from "@workspace/api-zod";
import {
  fetchTables,
  fetchRoles,
  simulatePolicy,
  RLSCOPE_SETUP_SQL,
} from "../services/supabaseInspector";
import { syncPoliciesToDb } from "../services/policySync";
import { db, connectedProjectsTable, policiesTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

const router: IRouter = Router();

const DECRYPTION_FAILED_RESPONSE = {
  error:
    "The stored credentials for this project could not be decrypted — the encryption key may have been rotated. Please re-connect this project to restore access.",
  code: "PROJECT_CREDENTIALS_DECRYPTION_FAILED",
} as const;

// ---------------------------------------------------------------------------
// GET /api/projects/:id/tables
// ---------------------------------------------------------------------------

router.get(
  "/projects/:id/tables",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = ListProjectTablesParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const keys = await resolveProjectKeys(params.data.id, req.user!.id);
    if (keys.status === "not_found") {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    if (keys.status === "decryption_failed") {
      res.status(409).json(DECRYPTION_FAILED_RESPONSE);
      return;
    }

    const effectiveKey = keys.serviceRoleKey ?? keys.anonKey;
    const tables = await fetchTables(keys.supabaseUrl, effectiveKey);

    res.json(ListProjectTablesResponse.parse(tables));
  },
);

// ---------------------------------------------------------------------------
// GET /api/projects/:id/policies  — served from the application DB
// ---------------------------------------------------------------------------

router.get(
  "/projects/:id/policies",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = ListProjectPoliciesParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    // Verify ownership without decrypting credentials
    const [project] = await db
      .select({ id: connectedProjectsTable.id })
      .from(connectedProjectsTable)
      .where(
        and(
          eq(connectedProjectsTable.id, params.data.id),
          eq(connectedProjectsTable.userId, req.user!.id),
        ),
      );

    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }

    const rows = await db
      .select()
      .from(policiesTable)
      .where(eq(policiesTable.projectId, params.data.id))
      .orderBy(policiesTable.tableName, policiesTable.policyName);

    const mapped = rows.map((r) => ({
      schema: r.schema,
      tableName: r.tableName,
      policyName: r.policyName,
      policyType: r.policyType as "PERMISSIVE" | "RESTRICTIVE",
      command: r.command as "ALL" | "SELECT" | "INSERT" | "UPDATE" | "DELETE",
      role: r.role,
      expression: r.expression ?? null,
      checkExpression: r.checkExpression ?? null,
    }));

    res.json(ListProjectPoliciesResponse.parse(mapped));
  },
);

// ---------------------------------------------------------------------------
// GET /api/projects/:id/roles
// ---------------------------------------------------------------------------

router.get(
  "/projects/:id/roles",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = ListProjectRolesParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const keys = await resolveProjectKeys(params.data.id, req.user!.id);
    if (keys.status === "not_found") {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    if (keys.status === "decryption_failed") {
      res.status(409).json(DECRYPTION_FAILED_RESPONSE);
      return;
    }

    const effectiveKey = keys.serviceRoleKey ?? keys.anonKey;
    const roles = await fetchRoles(keys.supabaseUrl, effectiveKey);

    res.json(ListProjectRolesResponse.parse(roles));
  },
);

// ---------------------------------------------------------------------------
// POST /api/projects/:id/import  — fetch live from Supabase + persist to DB
// ---------------------------------------------------------------------------

router.post(
  "/projects/:id/import",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = ImportProjectPoliciesParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const keys = await resolveProjectKeys(params.data.id, req.user!.id);
    if (keys.status === "not_found") {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    if (keys.status === "decryption_failed") {
      res.status(409).json(DECRYPTION_FAILED_RESPONSE);
      return;
    }

    const effectiveKey = keys.serviceRoleKey ?? keys.anonKey;
    const result = await syncPoliciesToDb(
      params.data.id,
      req.user!.id,
      keys.supabaseUrl,
      effectiveKey,
    );

    if (result.setupRequired) {
      res.status(409).json({
        error: result.setupSql!,
        code: "SETUP_REQUIRED",
        message:
          "The function public.get_rlscope_policies() does not exist in your Supabase project. " +
          "Run the SQL below once in the Supabase SQL editor, then click Refresh again.",
      });
      return;
    }

    if (result.error) {
      res.status(502).json({
        error: `Could not fetch policies from the Supabase project: ${result.error}`,
        code: "UPSTREAM_FETCH_FAILED",
      });
      return;
    }

    req.log.info(
      { projectId: params.data.id, count: result.count },
      "Policies imported",
    );

    res.json(
      ImportProjectPoliciesResponse.parse({
        count: result.count,
        syncedAt: result.syncedAt,
        // When 0 policies were found the function likely exists but was created
        // with the older pg_policies-view query that has visibility filtering.
        // Surface the updated SQL so the user can re-run CREATE OR REPLACE FUNCTION.
        setupSql: result.count === 0 ? RLSCOPE_SETUP_SQL : undefined,
      }),
    );
  },
);

// ---------------------------------------------------------------------------
// POST /api/projects/:id/simulate
// ---------------------------------------------------------------------------

router.post(
  "/projects/:id/simulate",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = SimulatePolicyParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const body = SimulatePolicyBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.message });
      return;
    }

    const keys = await resolveProjectKeys(params.data.id, req.user!.id);
    if (keys.status === "not_found") {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    if (keys.status === "decryption_failed") {
      res.status(409).json(DECRYPTION_FAILED_RESPONSE);
      return;
    }

    const effectiveKey = keys.serviceRoleKey ?? keys.anonKey;

    // Load stored policies from the app DB — avoids a live Supabase call
    // on every simulation and ensures consistency with the Policies page.
    const storedPolicies = await db
      .select()
      .from(policiesTable)
      .where(eq(policiesTable.projectId, params.data.id));

    const policies = storedPolicies.map((r) => ({
      schema: r.schema,
      tableName: r.tableName,
      policyName: r.policyName,
      policyType: r.policyType as "PERMISSIVE" | "RESTRICTIVE",
      command: r.command as "ALL" | "SELECT" | "INSERT" | "UPDATE" | "DELETE",
      role: r.role,
      expression: r.expression ?? null,
      checkExpression: r.checkExpression ?? null,
    }));

    const result = await simulatePolicy(keys.supabaseUrl, effectiveKey, {
      role: body.data.role,
      userId: body.data.userId,
      tableName: body.data.tableName,
      action: body.data.action,
      payload: body.data.payload as Record<string, unknown>,
      jwtClaims: (body.data.jwtClaims ?? {}) as Record<string, unknown>,
      policies: policies.length > 0 ? policies : undefined,
    });

    res.json(SimulatePolicyResponse.parse(result));
  },
);

export default router;
