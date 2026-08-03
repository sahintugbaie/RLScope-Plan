import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { requireAuth } from "../middlewares/auth";
import { GetMeResponse, SyncUserResponse } from "@workspace/api-zod";
import { getSupabaseAdminClient } from "../lib/supabase";

const router: IRouter = Router();

/**
 * GET /api/auth/me
 * Returns the current authenticated user's profile from our DB.
 */
router.get("/auth/me", requireAuth, async (req, res): Promise<void> => {
  const userId = req.user!.id;

  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, userId));

  if (!user) {
    res.status(404).json({ error: "User not found. Please sync first." });
    return;
  }

  res.json(
    GetMeResponse.parse({
      id: user.id,
      email: user.email,
      fullName: user.fullName ?? null,
      avatarUrl: user.avatarUrl ?? null,
      createdAt: user.createdAt,
    }),
  );
});

/**
 * POST /api/auth/sync
 * Creates or updates the user record in our DB from their Supabase JWT.
 * Call this once after login to ensure the user exists in RLScope's DB.
 */
router.post("/auth/sync", requireAuth, async (req, res): Promise<void> => {
  const userId = req.user!.id;

  // Fetch full profile from Supabase Auth
  const supabase = getSupabaseAdminClient();
  const { data: authData } = await supabase.auth.admin.getUserById(userId);
  const profile = authData?.user;

  const email = profile?.email ?? req.user!.email;
  const fullName =
    (profile?.user_metadata?.full_name as string | undefined) ??
    (profile?.user_metadata?.name as string | undefined) ??
    null;
  const avatarUrl =
    (profile?.user_metadata?.avatar_url as string | undefined) ?? null;

  const [user] = await db
    .insert(usersTable)
    .values({ id: userId, email, fullName, avatarUrl })
    .onConflictDoUpdate({
      target: usersTable.id,
      set: { email, fullName, avatarUrl },
    })
    .returning();

  req.log.info({ userId }, "User synced");

  res.json(
    SyncUserResponse.parse({
      id: user.id,
      email: user.email,
      fullName: user.fullName ?? null,
      avatarUrl: user.avatarUrl ?? null,
      createdAt: user.createdAt,
    }),
  );
});

export default router;
