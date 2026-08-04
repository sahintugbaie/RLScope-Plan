---
name: Policy sync architecture
description: How RLS policies are imported, stored, and served — critical for avoiding regressions and circular imports.
---

# Policy sync architecture

## The rule
`syncPoliciesToDb` lives in `artifacts/api-server/src/services/policySync.ts`. Both `routes/inspector.ts` (the import endpoint) and `routes/projects.ts` (auto-import on connect) import from there. **Never** put this function back in a route file — it caused a circular import between inspector ↔ projects when attempted.

**Why:** `inspector.ts` imports `resolveProjectKeys` from `projects.ts`, so `projects.ts` cannot import anything from `inspector.ts` without a cycle.

## How it works
1. `POST /api/projects/:id/import` → `syncPoliciesToDb(projectId, userId, url, key)` → deletes all rows for that project, bulk-inserts fresh set, stamps `lastSyncedAt`.
2. `GET /api/projects/:id/policies` → reads from `policiesTable` in the app DB (no live Supabase call).
3. `POST /api/projects` (connect) → auto-calls `syncPoliciesToDb` after INSERT; failure is non-blocking; response includes `firstSyncError` if it failed.
4. `POST /api/projects/:id/simulate` still calls `fetchPolicies` live — intentional, simulation accuracy benefits from current data.

## Known limitation
`fetchPolicies` falls back to `/pg/policies` (Supabase meta endpoint) which only works for self-hosted Supabase. Hosted projects without the `get_rlscope_policies` RPC silently get 0 policies. Task #14 tracks surfacing this to the user.

## How to apply
Any new route or service that needs to sync policies should import `syncPoliciesToDb` from `services/policySync`, not inline the logic.
