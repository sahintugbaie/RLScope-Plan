/**
 * Supabase auth helpers for the RLScope API server.
 *
 * WHY NOT createClient():
 * The @supabase/supabase-js v2 constructor unconditionally instantiates a
 * RealtimeClient, which calls globalThis.WebSocket. The production runtime
 * (Node < 22) has no native WebSocket, so every createClient() call throws:
 *   "Node.js detected but native WebSocket not found."
 * This caused requireAuth to catch the throw and return 401 on every request,
 * which triggered apiFetch's session-expired dispatch, which signed users out.
 *
 * THE FIX:
 * Replace SDK calls with plain fetch() to the Supabase Auth REST API.
 * verifyToken()  ≡  supabase.auth.getUser(token)
 * getAdminUser() ≡  supabase.auth.admin.getUserById(id)
 * Both are read-only HTTP calls; no WebSocket, no Realtime client needed.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { WebSocket } from "ws";
import { logger } from "./logger";

interface SupabaseConfig {
  url: string;
  serviceRoleKey: string;
}

function normaliseUrl(raw: string): string {
  // SUPABASE_URL must be the project root (https://<ref>.supabase.co), NOT the
  // REST API endpoint (/rest/v1). Strip any accidental /rest/v1 suffix so that
  // auth calls go to /auth/v1/user instead of /rest/v1/auth/v1/user (which
  // Supabase rejects with 401 regardless of token validity).
  const stripped = raw.replace(/\/rest\/v1\/?$/, "").replace(/\/$/, "");
  if (stripped !== raw.replace(/\/$/, "")) {
    logger.error(
      { raw, stripped },
      "SUPABASE_URL contains '/rest/v1' — stripped to project root. " +
        "Update the SUPABASE_URL secret to https://<ref>.supabase.co only.",
    );
  }
  return stripped;
}

function getConfig(): SupabaseConfig {
  const raw = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!raw || !serviceRoleKey) {
    logger.error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for admin operations",
    );
    throw new Error("Supabase admin credentials are not configured");
  }
  return { url: normaliseUrl(raw), serviceRoleKey };
}

export interface SupabaseUser {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}

/**
 * Verifies a Supabase JWT and returns the verified user object.
 * Equivalent to supabase.auth.getUser(token) — no Realtime client required.
 *
 * Returns null if the token is invalid, expired, or the request fails.
 */
export async function verifyToken(token: string): Promise<SupabaseUser | null> {
  const { url, serviceRoleKey } = getConfig();

  const res = await fetch(`${url}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: serviceRoleKey,
    },
  });

  if (!res.ok) return null;

  return res.json() as Promise<SupabaseUser>;
}

/**
 * Fetches the full Supabase profile for a user by their UUID, including
 * user_metadata (name, avatar_url, etc.).
 * Equivalent to supabase.auth.admin.getUserById(id) — no Realtime client required.
 *
 * Returns null if the user is not found or the request fails.
 */
export async function getAdminUser(userId: string): Promise<SupabaseUser | null> {
  const { url, serviceRoleKey } = getConfig();

  const res = await fetch(`${url}/auth/v1/admin/users/${userId}`, {
    headers: {
      // Admin endpoints require the service role key as the Bearer token.
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey,
    },
  });

  if (!res.ok) return null;

  return res.json() as Promise<SupabaseUser>;
}

/**
 * Creates a Supabase client scoped to a user's own Supabase project.
 * Used for read-only schema inspection (table/column listing).
 *
 * Provides the `ws` WebSocket polyfill so the Realtime subsystem initialises
 * without crashing on Node < 22. The inspector never uses Realtime — ws is
 * only required to satisfy the SDK constructor.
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
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    realtime: { transport: WebSocket as any },
  });
}

