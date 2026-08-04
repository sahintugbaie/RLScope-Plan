import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, connectedProjectsTable } from "@workspace/db";
import { requireAuth } from "../middlewares/auth";
import { encrypt, decrypt, DecryptionError } from "../lib/encryption";
import { logger } from "../lib/logger";
import {
  CreateProjectBody,
  CreateProjectResponse,
  GetProjectParams,
  GetProjectResponse,
  DeleteProjectParams,
  ListProjectsResponse,
} from "@workspace/api-zod";
import { syncPoliciesToDb } from "../services/policySync";

const router: IRouter = Router();

/** Serialize a DB row → API response (never exposes decrypted keys) */
function serializeProject(row: typeof connectedProjectsTable.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    supabaseUrl: row.supabaseUrl,
    hasServiceRoleKey: row.serviceRoleKeyEncrypted !== null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    lastSyncedAt: row.lastSyncedAt ?? null,
  };
}

/**
 * GET /api/projects
 * List all connected Supabase projects owned by the current user.
 */
router.get("/projects", requireAuth, async (req, res): Promise<void> => {
  const userId = req.user!.id;

  const rows = await db
    .select()
    .from(connectedProjectsTable)
    .where(eq(connectedProjectsTable.userId, userId))
    .orderBy(connectedProjectsTable.createdAt);

  res.json(ListProjectsResponse.parse(rows.map(serializeProject)));
});

/**
 * POST /api/projects
 * Connect a new Supabase project and immediately import its RLS policies.
 */
router.post("/projects", requireAuth, async (req, res): Promise<void> => {
  const userId = req.user!.id;

  const parsed = CreateProjectBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { name, supabaseUrl, anonKey, serviceRoleKey } = parsed.data;

  // Validate URL format
  try {
    new URL(supabaseUrl);
  } catch {
    res.status(400).json({ error: "supabaseUrl must be a valid URL" });
    return;
  }

  // Encrypt credentials before storage
  const anonKeyEncrypted = encrypt(anonKey);
  const serviceRoleKeyEncrypted = serviceRoleKey ? encrypt(serviceRoleKey) : null;

  const cleanUrl = supabaseUrl.replace(/\/$/, "");

  const [project] = await db
    .insert(connectedProjectsTable)
    .values({
      userId,
      name,
      supabaseUrl: cleanUrl,
      anonKeyEncrypted,
      serviceRoleKeyEncrypted,
    })
    .returning();

  req.log.info({ projectId: project.id, userId }, "Project connected");

  // ── Auto-import policies immediately after connect ────────────────────────
  // Non-blocking: a failed initial sync never prevents the 201 from returning.
  let firstSyncError: string | undefined;
  try {
    const effectiveKey = serviceRoleKey ?? anonKey;
    const syncResult = await syncPoliciesToDb(project.id, userId, cleanUrl, effectiveKey);
    if (syncResult.error) {
      firstSyncError = syncResult.error;
      req.log.warn({ projectId: project.id, err: firstSyncError }, "Initial policy sync failed");
    } else {
      req.log.info({ projectId: project.id, count: syncResult.count }, "Initial policy sync done");
    }
  } catch (err) {
    firstSyncError = err instanceof Error ? err.message : "Unknown sync error";
    req.log.warn({ projectId: project.id, err: firstSyncError }, "Initial policy sync threw");
  }

  // Re-fetch the project row so lastSyncedAt is up-to-date in the response
  const [updated] = await db
    .select()
    .from(connectedProjectsTable)
    .where(eq(connectedProjectsTable.id, project.id));

  const responseBody = {
    ...serializeProject(updated ?? project),
    ...(firstSyncError ? { firstSyncError } : {}),
  };

  res.status(201).json(CreateProjectResponse.parse(responseBody));
});

/**
 * GET /api/projects/:id
 * Get a specific connected project (must be owned by current user).
 */
router.get("/projects/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = req.user!.id;

  const params = GetProjectParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [project] = await db
    .select()
    .from(connectedProjectsTable)
    .where(
      and(
        eq(connectedProjectsTable.id, params.data.id),
        eq(connectedProjectsTable.userId, userId),
      ),
    );

  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }

  res.json(GetProjectResponse.parse(serializeProject(project)));
});

/**
 * DELETE /api/projects/:id
 * Disconnect a Supabase project (cascade-deletes its stored policies).
 */
router.delete("/projects/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = req.user!.id;

  const params = DeleteProjectParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [deleted] = await db
    .delete(connectedProjectsTable)
    .where(
      and(
        eq(connectedProjectsTable.id, params.data.id),
        eq(connectedProjectsTable.userId, userId),
      ),
    )
    .returning();

  if (!deleted) {
    res.status(404).json({ error: "Project not found" });
    return;
  }

  req.log.info({ projectId: params.data.id, userId }, "Project disconnected");
  res.sendStatus(204);
});

/**
 * Discriminated result from resolveProjectKeys.
 *
 * - `not_found`        – no row for this projectId / userId pair
 * - `decryption_failed` – row exists but stored ciphertext cannot be decrypted,
 *                         most likely because ENCRYPTION_KEY was rotated after
 *                         the credentials were stored
 * - `ok`              – keys successfully decrypted
 */
export type ResolveProjectKeysResult =
  | { status: "not_found" }
  | { status: "decryption_failed" }
  | { status: "ok"; supabaseUrl: string; anonKey: string; serviceRoleKey: string | null };

/**
 * Internal helper: resolve a project and decrypt its keys.
 * Used by the inspector routes.
 */
export async function resolveProjectKeys(
  projectId: string,
  userId: string,
): Promise<ResolveProjectKeysResult> {
  const [project] = await db
    .select()
    .from(connectedProjectsTable)
    .where(
      and(
        eq(connectedProjectsTable.id, projectId),
        eq(connectedProjectsTable.userId, userId),
      ),
    );

  if (!project) return { status: "not_found" };

  try {
    const anonKey = decrypt(project.anonKeyEncrypted);
    const serviceRoleKey = project.serviceRoleKeyEncrypted
      ? decrypt(project.serviceRoleKeyEncrypted)
      : null;

    return { status: "ok", supabaseUrl: project.supabaseUrl, anonKey, serviceRoleKey };
  } catch (err) {
    if (err instanceof DecryptionError) {
      logDecryptionFailure(projectId, err);
      return { status: "decryption_failed" };
    }
    throw err;
  }
}

function logDecryptionFailure(projectId: string, err: DecryptionError): void {
  logger.warn(
    { projectId, errMsg: err.message },
    "Decryption failed for project credentials — ENCRYPTION_KEY may have been rotated",
  );
}

export default router;
