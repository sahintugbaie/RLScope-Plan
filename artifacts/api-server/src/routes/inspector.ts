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
} from "@workspace/api-zod";
import {
  fetchTables,
  fetchPolicies,
  fetchRoles,
  simulatePolicy,
} from "../services/supabaseInspector";
import { db, connectedProjectsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

const router: IRouter = Router();

const DECRYPTION_FAILED_RESPONSE = {
  error:
    "The stored credentials for this project could not be decrypted — the encryption key may have been rotated. Please re-connect this project to restore access.",
  code: "PROJECT_CREDENTIALS_DECRYPTION_FAILED",
} as const;

/**
 * GET /api/projects/:id/tables
 */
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

/**
 * GET /api/projects/:id/policies
 */
router.get(
  "/projects/:id/policies",
  requireAuth,
  async (req, res): Promise<void> => {
    const params = ListProjectPoliciesParams.safeParse(req.params);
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
    const policies = await fetchPolicies(keys.supabaseUrl, effectiveKey);

    res.json(ListProjectPoliciesResponse.parse(policies));
  },
);

/**
 * GET /api/projects/:id/roles
 */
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

/**
 * POST /api/projects/:id/simulate
 */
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

    const result = await simulatePolicy(keys.supabaseUrl, effectiveKey, {
      role: body.data.role,
      userId: body.data.userId,
      tableName: body.data.tableName,
      action: body.data.action,
      payload: body.data.payload as Record<string, unknown>,
    });

    // Update lastSyncedAt
    await db
      .update(connectedProjectsTable)
      .set({ lastSyncedAt: new Date() })
      .where(
        and(
          eq(connectedProjectsTable.id, params.data.id),
          eq(connectedProjectsTable.userId, req.user!.id),
        ),
      );

    res.json(SimulatePolicyResponse.parse(result));
  },
);

export default router;
