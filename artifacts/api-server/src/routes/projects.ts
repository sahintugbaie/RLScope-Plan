import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, connectedProjectsTable } from "@workspace/db";
import { requireAuth } from "../middlewares/auth";
import { encrypt, decrypt } from "../lib/encryption";
import {
  CreateProjectBody,
  CreateProjectResponse,
  GetProjectParams,
  GetProjectResponse,
  DeleteProjectParams,
  ListProjectsResponse,
} from "@workspace/api-zod";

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
 * Connect a new Supabase project.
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

  const [project] = await db
    .insert(connectedProjectsTable)
    .values({
      userId,
      name,
      supabaseUrl: supabaseUrl.replace(/\/$/, ""), // strip trailing slash
      anonKeyEncrypted,
      serviceRoleKeyEncrypted,
    })
    .returning();

  req.log.info({ projectId: project.id, userId }, "Project connected");

  res.status(201).json(CreateProjectResponse.parse(serializeProject(project)));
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
 * Disconnect a Supabase project.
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
 * Internal helper: resolve a project and decrypt its keys.
 * Used by the inspector routes.
 */
export async function resolveProjectKeys(
  projectId: string,
  userId: string,
): Promise<{
  supabaseUrl: string;
  anonKey: string;
  serviceRoleKey: string | null;
} | null> {
  const [project] = await db
    .select()
    .from(connectedProjectsTable)
    .where(
      and(
        eq(connectedProjectsTable.id, projectId),
        eq(connectedProjectsTable.userId, userId),
      ),
    );

  if (!project) return null;

  return {
    supabaseUrl: project.supabaseUrl,
    anonKey: decrypt(project.anonKeyEncrypted),
    serviceRoleKey: project.serviceRoleKeyEncrypted
      ? decrypt(project.serviceRoleKeyEncrypted)
      : null,
  };
}

export default router;
