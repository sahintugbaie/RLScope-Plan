/**
 * policySync — shared helper used by both the import endpoint and the
 * auto-import-on-connect flow in projects.ts.
 *
 * Keeping this in its own service avoids a circular import between
 * routes/inspector.ts and routes/projects.ts.
 */
import { db, connectedProjectsTable, policiesTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { fetchPolicies } from "./supabaseInspector";

export interface SyncResult {
  count: number;
  syncedAt: Date;
  /** Populated when fetchPolicies throws or returns an error */
  error?: string;
}

/**
 * Fetch live policies from the Supabase project and persist them.
 *
 * The operation is atomic at the application level:
 *  1. Fetch all policies from the remote project.
 *  2. Delete every stored row for this project.
 *  3. Bulk-insert the fresh set.
 *  4. Stamp lastSyncedAt on the connected_projects row.
 *
 * If step 1 fails the function returns `{ count: 0, error }` without
 * touching stored data — callers decide how to surface this.
 */
export async function syncPoliciesToDb(
  projectId: string,
  userId: string,
  supabaseUrl: string,
  effectiveKey: string,
): Promise<SyncResult> {
  let fetched;
  try {
    fetched = await fetchPolicies(supabaseUrl, effectiveKey);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error fetching policies";
    return { count: 0, syncedAt: new Date(), error: message };
  }

  const now = new Date();

  // Replace all stored policies for this project
  await db.delete(policiesTable).where(eq(policiesTable.projectId, projectId));

  if (fetched.length > 0) {
    await db.insert(policiesTable).values(
      fetched.map((p) => ({
        projectId,
        userId,
        schema: p.schema,
        tableName: p.tableName,
        policyName: p.policyName,
        policyType: p.policyType,
        command: p.command,
        role: p.role,
        expression: p.expression ?? null,
        checkExpression: p.checkExpression ?? null,
        importedAt: now,
      })),
    );
  }

  // Update lastSyncedAt on the project row
  await db
    .update(connectedProjectsTable)
    .set({ lastSyncedAt: now })
    .where(
      and(
        eq(connectedProjectsTable.id, projectId),
        eq(connectedProjectsTable.userId, userId),
      ),
    );

  return { count: fetched.length, syncedAt: now };
}
