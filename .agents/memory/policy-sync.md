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

## Why pg_catalog is not directly accessible (confirmed by testing)
- `Accept-Profile: pg_catalog` → HTTP 406, `"Only the following schemas are exposed: public, graphql_public"` — PostgREST on managed Supabase does not expose pg_catalog.
- `/pg/policies` → HTTP 404 — Supabase-internal pg-meta API, not publicly routed through Kong.
- The ONLY way to read `pg_catalog.pg_policies` with a service_role key is via a `SECURITY DEFINER` helper function in the user's `public` schema.

## Setup required flow
When `get_rlscope_policies` is missing, PostgREST returns PGRST202 (HTTP 404). `fetchPolicies` now throws `SetupRequiredError` (exported from `supabaseInspector.ts`). `syncPoliciesToDb` returns `{ setupRequired: true, setupSql }`. The import route returns 409 `SETUP_REQUIRED` with the SQL as `body.error`. The Policies page shows the SQL in a copy-able code block.

## Setup SQL column name contract
`get_rlscope_policies` must return columns named exactly: `schema`, `"tableName"`, `"policyName"`, `"policyType"`, `command`, `role`, `expression`, `"checkExpression"` (camelCase quoted identifiers — PostgREST preserves them). `fetchPolicies` casts the JSON directly to `RlsPolicy[]`.

## How to apply
Any new route or service that needs to sync policies should import `syncPoliciesToDb` from `services/policySync`, not inline the logic.
