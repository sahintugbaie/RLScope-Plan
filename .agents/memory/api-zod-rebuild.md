---
name: api-zod composite TypeScript rebuild
description: lib/api-zod uses composite TypeScript with emitDeclarationOnly; the dist/ declaration files must be rebuilt after any schema change or the api-server will see stale types.
---

# api-zod composite TypeScript rebuild

## The rule
After changing any type or schema in `lib/api-zod/src/`, run:
```
pnpm --filter @workspace/api-zod exec tsc --build
```
before checking types in `artifacts/api-server`, or the type-checker reads stale `.d.ts` from `lib/api-zod/dist/`.

**Why:** `lib/api-zod/tsconfig.json` uses `composite: true` + `emitDeclarationOnly: true`. TypeScript project references resolve types from the compiled `dist/*.d.ts`, not the source. If the source changes but dist is stale, TS errors like "Property 'newField' does not exist" appear in consumers even though the source is correct.

**How to apply:** Any time you add, rename, or remove a field in `lib/api-zod/src/generated/api.ts`, rebuild before running tsc in api-server. The workflow's `node build.mjs` includes the full bundle but does NOT run `tsc --build` on references first, so manual rebuild is necessary during development.
