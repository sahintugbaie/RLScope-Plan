import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

const isConfigured = Boolean(supabaseUrl && supabaseAnonKey);

if (!isConfigured) {
  console.warn(
    "[RLScope] Supabase env vars not set (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). " +
      "Auth features will not work. The simulator runs in demo mode."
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
    },
  }
);

export { isConfigured as supabaseConfigured };
