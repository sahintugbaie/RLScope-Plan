import { supabase } from "@/lib/supabase";

/**
 * Fetches `path` with a fresh Supabase JWT attached as the Authorization header.
 *
 * On a 401 response the client attempts one token refresh (supabase handles
 * rotation internally). If the second attempt still returns 401 — or the
 * refresh itself fails — a `session-expired` DOM event is dispatched so the
 * auth layer can show a toast and redirect the user to /login.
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

  // First 401: try to refresh the session and retry once.
  const refreshed = await tryRefresh();
  if (!refreshed) {
    dispatchSessionExpired();
    return res;
  }

  const retryToken = await getFreshToken();
  const retryRes = await fetchWithToken(path, options, retryToken);

  if (retryRes.status === 401) {
    dispatchSessionExpired();
  }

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
