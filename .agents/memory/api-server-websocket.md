---
name: API server WebSocket / Supabase client crash
description: Why the API server must not use createClient() for JWT verification, and the fix applied.
---

# API server — no createClient() for auth

## The rule
Never call `@supabase/supabase-js` `createClient()` inside the API server for JWT verification or user lookups. Use the direct-fetch helpers `verifyToken()` / `getAdminUser()` in `artifacts/api-server/src/lib/supabase.ts` instead.

**Why:** The production runtime is Node.js 20. `@supabase/supabase-js` v2 unconditionally instantiates a `RealtimeClient` in the `SupabaseClient` constructor, which calls `globalThis.WebSocket`. Node < 22 has no native WebSocket, so `createClient()` throws on every call. This propagated through `requireAuth` as a 401 on every authenticated request, which triggered `apiFetch`'s `session-expired` dispatch, which signed users out — the symptom was a redirect loop back to `/login` after a successful login.

## How to apply
- `requireAuth` middleware → call `verifyToken(token)` (direct fetch to `/auth/v1/user`)
- `POST /api/auth/sync` → call `getAdminUser(userId)` (direct fetch to `/auth/v1/admin/users/:id`)
- The `createProjectAnonClient()` export still uses `createClient()` and must not be called on Node < 22. It is currently dead code (no routes import it). Replace with direct REST calls before activating schema-inspection routes.

## Cascade (for reference)
1. `createClient()` throws in `getSupabaseAdmin()` (lib/supabase.ts:19)
2. `requireAuth` catches → 401
3. `apiFetch` retries once → still 401 → `dispatchSessionExpired()`
4. `AuthContext` handles `session-expired` → `signOut()` → `user = null`
5. `ProtectedRoute` → `<Redirect to="/login">`
