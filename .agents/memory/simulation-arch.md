---
name: Simulation architecture
description: The RLS simulation runs client-side in the frontend engine, not through the backend API endpoint. Key implications for future changes.
---

# Simulation architecture

## The rule
The main simulation path is **client-side**: `SimulatorPage` calls `runSimulation()` from `artifacts/rlscope/src/lib/simulator/engine.ts`, which uses the expression evaluator in `expressions.ts`. The backend `POST /api/projects/:id/simulate` endpoint exists for programmatic/API access but is NOT called by the UI.

**Why:** The client-side engine can produce rich per-condition breakdown (each clause highlighted PASS/FAIL, recursive compound nesting) that maps directly to the `PolicyEvaluationCard`/`ExpressionBreakdown` components. A server round-trip would need to serialize all of this extra structure.

**How to apply:**
- Expression evaluator improvements go in `artifacts/rlscope/src/lib/simulator/expressions.ts`.
- The backend evaluator in `supabaseInspector.ts` mirrors the frontend but is simpler; keep both in sync when adding patterns.
- The backend `/simulate` route now reads stored policies from the DB and passes `jwtClaims` from the request body; it no longer fetches live from Supabase on each call.
- The `jwtClaims` field in `SimulatePolicyBody` (api-zod) is how callers pass JWT context to the backend endpoint.

## Key files
- Frontend engine: `artifacts/rlscope/src/lib/simulator/engine.ts`
- Frontend expression eval: `artifacts/rlscope/src/lib/simulator/expressions.ts`
- Backend service: `artifacts/api-server/src/services/supabaseInspector.ts`
- Backend route: `artifacts/api-server/src/routes/inspector.ts`
- Components: `PolicyChain` → `PolicyEvaluationCard` → `ExpressionBreakdown` (recursive)
