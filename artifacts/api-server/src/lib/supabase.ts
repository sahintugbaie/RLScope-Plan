/**
 * Supabase admin client for RLScope's own Supabase project.
 * Used for JWT verification and server-side auth operations.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { logger } from "./logger";

function getSupabaseAdmin(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    logger.error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for admin operations",
    );
    throw new Error("Supabase admin credentials are not configured");
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Returns a fresh Supabase admin client.
 * Never cache this — tokens can expire.
 */
export function getSupabaseAdminClient(): SupabaseClient {
  return getSupabaseAdmin();
}

/**
 * Creates a Supabase client for a user's connected project using their anon key.
 * Used for read-only schema inspection that doesn't require elevated privileges.
 */
export function createProjectAnonClient(
  supabaseUrl: string,
  anonKey: string,
): SupabaseClient {
  return createClient(supabaseUrl, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
