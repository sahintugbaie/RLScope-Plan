/**
 * Returns fetch options with Authorization header for the current session.
 * Import useAuth() and pass the token as a parameter.
 */
export function authHeaders(accessToken: string | null): HeadersInit {
  return {
    "Content-Type": "application/json",
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
  };
}
