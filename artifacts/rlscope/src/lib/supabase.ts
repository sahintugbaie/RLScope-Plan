import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const rawSupabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/**
 * Normalise the Supabase project URL.
 *
 * The Supabase JS client builds auth URLs as `${url}/auth/v1/...`.
 * If VITE_SUPABASE_URL was accidentally set to the REST endpoint
 * (https://<project>.supabase.co/rest/v1) instead of the project root
 * (https://<project>.supabase.co), every auth call gets a double-prefixed
 * path: /rest/v1/auth/v1/authorize — which returns a 404 and breaks OAuth.
 *
 * This guard strips any trailing /rest/v1 (with or without a trailing slash)
 * and logs an explicit error so the misconfiguration is visible in the console
 * rather than producing a confusing 404 at runtime.
 */
function normaliseSupabaseUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const stripped = raw.replace(/\/rest\/v1\/?$/, "");
  if (stripped !== raw) {
    console.error(
      "[RLScope] VITE_SUPABASE_URL contains '/rest/v1' — this is the REST API " +
        "endpoint, not the project root URL. Auth URLs will be malformed.\n" +
        `  Got:      ${raw}\n` +
        `  Expected: ${stripped}\n` +
        "  Fix: update VITE_SUPABASE_URL to the project root URL only.",
    );
  }
  return stripped;
}

const supabaseUrl = normaliseSupabaseUrl(rawSupabaseUrl);
const isConfigured = Boolean(supabaseUrl && supabaseAnonKey);

if (!isConfigured) {
  console.warn(
    "[RLScope] Supabase env vars not set (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). " +
      "Auth features will not work. The simulator runs in demo mode.",
  );
}

// autoRefreshToken and persistSession are Supabase defaults (true), but we
// set them explicitly so the intent is visible: the client silently refreshes
// the JWT before it expires, and the session survives page reloads via
// localStorage. Both are required for the tab-restore flow in AuthContext.
export const supabase: SupabaseClient = createClient(
  supabaseUrl || "https://placeholder.supabase.co",
  supabaseAnonKey || "placeholder-anon-key",
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  },
);

export { isConfigured as supabaseConfigured };
