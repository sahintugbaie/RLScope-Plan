import { supabase } from "@/lib/supabase";

/**
 * Fetches `path` with a fresh Supabase JWT attached as the Authorization header.
 *
 * On a 401 response the client attempts one token refresh and retries once.
 * `session-expired` is dispatched — triggering a logout — ONLY when the
 * Supabase session is actually gone:
 *
 *   • Refresh failed AND getSession() returns no session  → genuine expiry
 *   • Refresh succeeded but retry still 401               → server-side error
 *                                                           (crash, misconfiguration, …)
 *                                                           NOT an expired session;
 *                                                           the 401 is returned to
 *                                                           the caller as a normal
 *                                                           response so it can show
 *                                                           an inline error instead
 *                                                           of signing the user out.
 *
 * All other fetch options (method, body, extra headers, …) are forwarded as-is.
 */
export async function apiFetch(
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  const token = await getFreshToken();
  const res = await fetchWithToken(path, options, token);

  if (res.status !== 401) return res;

  // ── First 401: attempt one token refresh ────────────────────────────────
  const refreshed = await tryRefresh();

  if (!refreshed) {
    // Refresh itself failed. This can mean the session is genuinely expired,
    // but it can also be a transient network error or a server crash in the
    // /auth/token endpoint. Only sign the user out when getSession() confirms
    // the session is actually gone.
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      dispatchSessionExpired();
    }
    return res;
  }

  // ── Refresh succeeded — retry with the new token ─────────────────────────
  const retryToken = await getFreshToken();
  const retryRes = await fetchWithToken(path, options, retryToken);

  // If the retry still returns 401 after a successful token refresh, the
  // Supabase session is valid (we just proved it by refreshing). The 401 is
  // a server-side error (e.g. requireAuth crashing, wrong env config).
  // Return the 401 as a normal response — do NOT dispatch session-expired —
  // so the calling page can show an inline error without signing the user out.

  return retryRes;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function getFreshToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

async function tryRefresh(): Promise<boolean> {
  try {
    const { error } = await supabase.auth.refreshSession();
    return !error;
  } catch {
    return false;
  }
}

function fetchWithToken(
  path: string,
  options: RequestInit,
  token: string | null
): Promise<Response> {
  const { headers: extraHeaders, ...rest } = options;
  const headers = new Headers(extraHeaders as HeadersInit | undefined);
  headers.set("Content-Type", headers.get("Content-Type") ?? "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(path, { ...rest, headers });
}

function dispatchSessionExpired() {
  window.dispatchEvent(new CustomEvent("session-expired"));
}
