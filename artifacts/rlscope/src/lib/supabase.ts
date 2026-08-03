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

// createClient requires non-empty strings — use placeholder values when not configured
// so the module loads without throwing. Auth calls will gracefully fail at runtime.
export const supabase: SupabaseClient = createClient(
  supabaseUrl || "https://placeholder.supabase.co",
  supabaseAnonKey || "placeholder-anon-key",
);

export { isConfigured as supabaseConfigured };
