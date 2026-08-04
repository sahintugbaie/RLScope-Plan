# RLScope

> **Simulate, explain, and audit your Supabase Row Level Security policies.**

RLScope lets you run any combination of JWT claims and row values against your real RLS policies and tells you — clause by clause — exactly why a request is ALLOWED or DENIED. An automatic risk scanner finds Critical, High, Medium, and Low security issues across your entire policy set before they reach production.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%2B%20RLS-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

---

## Table of Contents

- [What RLScope Does](#what-rlscope-does)
- [Features](#features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Environment Variables](#environment-variables)
- [Local Development](#local-development)
- [Running Tests](#running-tests)
- [Deployment](#deployment)
- [Encryption Key Rotation](#encryption-key-rotation)
- [Project Structure](#project-structure)
- [Roadmap](#roadmap)
- [License](#license)

---

## What RLScope Does

Supabase's Row Level Security is powerful but opaque. Writing a policy is easy; knowing whether it actually does what you intend is hard. RLScope solves this by:

1. **Connecting** to your Supabase project and importing every policy from Postgres's system tables.
2. **Simulating** any request — you choose the table, operation (`SELECT`, `INSERT`, `UPDATE`, `DELETE`), JWT claims (including `auth.uid()`, `auth.role()`, and arbitrary `app_metadata`), and a sample row payload.
3. **Explaining** the result in plain language: which USING expression was evaluated, whether each clause resolved to `true` or `false`, and the exact reason the overall decision was ALLOW or DENY.
4. **Scanning** every policy for eight classes of security risk — missing `WITH CHECK`, always-true `USING`, anonymous write access, and more — ranked Critical → Low with a recommended fix for each.

RLScope works in **demo mode** without any Supabase connection, using a built-in set of realistic policies to demonstrate all features.

---

## Features

### Policy Simulator
- Choose any table and command from your imported policy set
- Structured JWT form: presets (anonymous, authenticated, admin), `email`, `app_metadata.role`, and arbitrary custom claims
- Raw JSON toggle for full claim control
- Simulation runs **client-side** — no round-trip to the server, instant results
- Per-policy verdict with the exact USING / WITH CHECK clause that decided the outcome
- SQL trace showing each evaluation step

### Explain Mode
Automatically selected after every simulation run. Three numbered sections:
1. **Session Context** — `auth.uid()`, `auth.role()`, full JWT claims grid, row payload
2. **Policy Evaluation** — per-policy card with USING and WITH CHECK breakdowns; each sub-clause gets its own `TRUE` / `FALSE` chip
3. **Final Decision** — ALLOW / DENY headline, the exact `verdictReason` string, which policies matched (PERMISSIVE) or blocked (RESTRICTIVE)

### Risk Scanner
Eight detection rules:

| Severity | Rule | Description |
|----------|------|-------------|
| 🔴 Critical | `always-true-using` | `USING(true)` — every row is unconditionally accessible |
| 🔴 Critical | `anon-write` | INSERT / UPDATE / DELETE / ALL for `anon` or `public` role |
| 🟠 High | `insert-no-check` | PERMISSIVE INSERT with no `WITH CHECK` |
| 🟠 High | `update-no-check` | PERMISSIVE UPDATE with no `WITH CHECK` |
| 🟠 High | `update-no-using` | PERMISSIVE UPDATE with no `USING` |
| 🟡 Medium | `uid-not-null-check` | `WITH CHECK` is only `auth.uid() IS NOT NULL` |
| 🟡 Medium | `duplicate-policy` | Two+ PERMISSIVE policies share the same table + command + role |
| 🔵 Low | `anon-read` | SELECT with non-trivial `USING` for `anon` / `public` |

Findings are filterable by severity. Each card shows the triggering policy, affected expressions, description prose, and a **Recommended Fix** block.

### Policy Browser
- Import all policies from a connected Supabase project with one click
- Filter by table, command, role, and policy type (PERMISSIVE / RESTRICTIVE)
- Full-text search across policy names and table names
- "Test in Simulator" link on every row pre-fills the simulator form

### Dashboard
Overview statistics: total policies, tables with RLS enabled, policy type breakdown (PERMISSIVE vs RESTRICTIVE), and a command distribution chart.

---

## Screenshots

> _Screenshots will be added here. Replace the placeholders below with actual images._

### Landing Page
```
[ screenshot: landing page — hero with "You write the policies. We explain why they work." ]
```

### Dashboard
```
[ screenshot: dashboard — stat cards, policy type pie chart, command distribution bar chart ]
```

### Policy Browser
```
[ screenshot: policies page — table with search/filter, Live badge, Refresh button ]
```

### Policy Simulator — Results
```
[ screenshot: simulator page — Results tab showing ALLOWED verdict with per-policy breakdown ]
```

### Policy Simulator — Explain Mode
```
[ screenshot: simulator page — Explain tab showing Session Context, Policy Evaluation, Final Decision ]
```

### Risk Scanner
```
[ screenshot: risk scanner — Critical/High/Medium/Low severity chips, finding cards with Recommended Fix ]
```

---

## Architecture

```
rlscope/
├── artifacts/
│   ├── rlscope/          # React + Vite frontend (port from $PORT)
│   └── api-server/       # Express REST API (port 8080)
└── lib/
    ├── db/               # Drizzle ORM schema + migrations (PostgreSQL)
    ├── api-zod/          # Shared Zod request/response contracts
    ├── api-spec/         # OpenAPI specification
    └── api-client-react/ # Generated React Query hooks
```

**Key design decisions:**

- **Client-side simulation** — `engine.ts` runs entirely in the browser. The backend `/api/projects/:id/simulate` endpoint exists for programmatic use but the UI never calls it. This keeps latency at zero and avoids a server round-trip per test.
- **Encrypted credential storage** — Supabase URLs and keys are encrypted at rest using AES-256-GCM (`ENCRYPTION_KEY`) before being written to Postgres. A `DecryptionError` prompts re-connection rather than surfacing a 500.
- **Supabase auth** — The frontend authenticates via the Supabase JS client (email + OAuth). The API server validates the JWT on every request using the Supabase service role key.
- **pnpm workspaces** — All packages share a single `node_modules` tree. TypeScript project references enforce build order between `lib/` packages.

---

## Prerequisites

| Tool | Minimum version | Notes |
|------|----------------|-------|
| Node.js | 20 | LTS recommended |
| pnpm | 9 | `npm install -g pnpm` |
| PostgreSQL | 14 | Or a hosted Postgres database |
| Supabase project | — | For the app's own auth + DB. [Create one free.](https://supabase.com) |

---

## Installation

```bash
# 1. Clone the repository
git clone https://github.com/your-org/rlscope.git
cd rlscope

# 2. Install all workspace dependencies
pnpm install

# 3. Copy the environment variable templates
cp .env.example .env                          # root (shared)
cp artifacts/api-server/.env.example artifacts/api-server/.env
cp artifacts/rlscope/.env.example artifacts/rlscope/.env

# 4. Fill in the values (see Environment Variables below)

# 5. Run database migrations
pnpm --filter @workspace/db run migrate

# 6. Start both services
pnpm --filter @workspace/api-server run dev &
pnpm --filter @workspace/rlscope run dev
```

The frontend is served at `http://localhost:<PORT>` and proxies `/api/*` requests to `http://localhost:8080`.

---

## Environment Variables

### Frontend — `artifacts/rlscope`

These are build-time variables injected by Vite. They must be prefixed `VITE_` to be accessible in the browser bundle.

| Variable | Required | Description |
|----------|----------|-------------|
| `VITE_SUPABASE_URL` | ✅ | Your Supabase project URL, e.g. `https://xyzxyz.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | ✅ | Supabase anon/public API key (safe to expose in the browser) |

### Backend — `artifacts/api-server`

| Variable | Required | Description |
|----------|----------|-------------|
| `PORT` | ✅ | Port the Express server listens on. Replit sets this automatically; set to `8080` locally. |
| `SUPABASE_URL` | ✅ | Supabase project URL (same project as the frontend) |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Supabase service role key. **Never expose this in the browser.** Used server-side to verify JWTs and read system tables. |
| `ENCRYPTION_KEY` | ✅ | 64-character hex string (32 random bytes). Encrypts stored Supabase credentials with AES-256-GCM. Generate with `openssl rand -hex 32`. |
| `SESSION_SECRET` | ✅ | Secret for signing session cookies. Generate with `openssl rand -hex 32`. |
| `DATABASE_URL` | ✅ | PostgreSQL connection string, e.g. `postgresql://user:pass@localhost:5432/rlscope` |
| `LOG_LEVEL` | — | Pino log level. Default: `info`. Options: `trace`, `debug`, `info`, `warn`, `error`. |
| `NODE_ENV` | — | `development` or `production`. Affects log formatting and dev-only middleware. |

> **Security note:** `ENCRYPTION_KEY` and `SUPABASE_SERVICE_ROLE_KEY` must never be committed to source control. If you rotate `ENCRYPTION_KEY`, run the key-rotation script (see [Encryption Key Rotation](#encryption-key-rotation)) before redeploying.

---

## Local Development

### Start both services

```bash
# Terminal 1 — API server (Express, port 8080)
pnpm --filter @workspace/api-server run dev

# Terminal 2 — Frontend (Vite, auto-assigned port)
pnpm --filter @workspace/rlscope run dev
```

Vite's dev server proxies all `/api/*` requests to `http://localhost:8080`, so CORS is not an issue locally.

### TypeScript type-checking

```bash
# Check all packages
pnpm run typecheck

# Check only the frontend
pnpm --filter @workspace/rlscope exec tsc --noEmit

# Check only the API server
pnpm --filter @workspace/api-server exec tsc --noEmit
```

### Rebuild shared libraries

After changing anything in `lib/api-zod`, rebuild its declaration files before type-checking dependent packages:

```bash
pnpm --filter @workspace/api-zod exec tsc --build
```

---

## Running Tests

```bash
# Run the frontend unit test suite (Vitest)
pnpm --filter @workspace/rlscope run test

# Run in watch mode during development
pnpm --filter @workspace/rlscope run test -- --watch

# Run with coverage
pnpm --filter @workspace/rlscope run test -- --coverage
```

Tests live alongside their source files (`*.test.ts` / `*.test.tsx`). The simulation engine in `lib/simulator/` is the highest-priority area for test coverage.

---

## Deployment

### On Replit

RLScope is configured for Replit's managed deployment. The platform automatically:
- Sets `PORT` for each artifact
- Injects environment secrets
- Routes `/rlscope/*` to the frontend and the API server runs as a separate artifact

To publish:
1. Add all required environment variables as Replit Secrets.
2. Click **Deploy** in the Replit workspace.

### Manual / Self-hosted

```bash
# 1. Build the frontend
pnpm --filter @workspace/rlscope run build
# Output: artifacts/rlscope/dist/public/

# 2. Build the API server
pnpm --filter @workspace/api-server run build
# Output: artifacts/api-server/dist/

# 3. Run the API server
PORT=8080 node artifacts/api-server/dist/index.mjs

# 4. Serve the frontend static files
# Point your reverse proxy (nginx, Caddy, etc.) at artifacts/rlscope/dist/public/
# and proxy /api/* to http://localhost:8080
```

**Example nginx configuration:**

```nginx
server {
    listen 443 ssl;
    server_name rlscope.example.com;

    root /var/www/rlscope/dist/public;
    index index.html;

    # Single-page app — all non-asset routes serve index.html
    location / {
        try_files $uri $uri/ /index.html;
    }

    # Proxy API requests to the Express server
    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

### Database Migrations

```bash
# Apply all pending migrations
pnpm --filter @workspace/db run migrate

# Generate a new migration after schema changes
pnpm --filter @workspace/db run generate
```

---

## Encryption Key Rotation

If you need to rotate `ENCRYPTION_KEY` (e.g. after a suspected compromise):

```bash
# Set both keys in your environment
export OLD_ENCRYPTION_KEY="<the current 64-char hex key>"
export ENCRYPTION_KEY="<the new 64-char hex key>"

# Re-encrypt all stored credentials with the new key
pnpm --filter @workspace/api-server run rotate-keys
```

The script reads every stored project credential, decrypts it with `OLD_ENCRYPTION_KEY`, and writes it back encrypted with `ENCRYPTION_KEY`. Run this **before** redeploying with the new key.

---

## Project Structure

```
rlscope/
├── artifacts/
│   ├── rlscope/                    # Frontend
│   │   └── src/
│   │       ├── pages/              # Route-level components
│   │       │   ├── LandingPage.tsx
│   │       │   ├── LoginPage.tsx
│   │       │   ├── ResetPasswordPage.tsx
│   │       │   ├── DashboardPage.tsx
│   │       │   ├── PoliciesPage.tsx
│   │       │   ├── SimulatorPage.tsx
│   │       │   ├── RiskScannerPage.tsx
│   │       │   └── ConnectProjectPage.tsx
│   │       ├── components/
│   │       │   ├── layout/         # Sidebar, DashboardLayout, Navbar
│   │       │   ├── simulator/      # ExpressionBreakdown, ExplainPane, …
│   │       │   └── ui/             # Radix-based primitives (shadcn/ui)
│   │       ├── contexts/           # AuthContext, ProjectContext
│   │       ├── lib/
│   │       │   ├── simulator/      # engine.ts, expressions.ts, types.ts, demoData.ts
│   │       │   └── riskScanner.ts  # Pure-TS risk analysis engine
│   │       └── App.tsx             # Router (wouter)
│   │
│   └── api-server/                 # Backend
│       └── src/
│           ├── routes/
│           │   ├── projects.ts     # CRUD for connected projects
│           │   └── inspector.ts    # /tables, /policies, /simulate, /import
│           ├── services/
│           │   ├── supabaseInspector.ts  # Fetches from pg_policies
│           │   └── policySync.ts         # Syncs policies into local DB
│           ├── middlewares/
│           │   └── auth.ts         # JWT validation
│           └── lib/
│               ├── encryption.ts   # AES-256-GCM helpers
│               └── supabase.ts     # Server-side Supabase admin client
│
└── lib/
    ├── db/                         # Drizzle schema + migrations
    ├── api-zod/                    # Shared Zod contracts (emitDeclarationOnly)
    ├── api-spec/                   # OpenAPI spec
    └── api-client-react/           # Generated React Query hooks
```

---

## Roadmap

| Status | Item |
|--------|------|
| ✅ Done | Policy Simulator with full USING / WITH CHECK evaluation |
| ✅ Done | Recursive AND / OR compound expression support |
| ✅ Done | Explain Mode — step-by-step plain-language verdict |
| ✅ Done | Risk Scanner with 8 detection rules |
| ✅ Done | Encrypted credential storage with key-rotation support |
| ✅ Done | Demo mode (no Supabase project required) |
| 🔲 Planned | Policy detail side-panel with direct "Test in Simulator" jump |
| 🔲 Planned | Extended SQL expression support (subqueries, `EXISTS`, functions) |
| 🔲 Planned | Automated test suite for the simulation engine |
| 🔲 Planned | Auth resilience — retry banner and recovery flow when the API is unreachable |
| 🔲 Planned | Mobile companion app (React Native / Expo) |
| 🔲 Planned | Export risk scan report as PDF or CSV |
| 🔲 Planned | Policy diff view — compare imported policies against a previous snapshot |

---

## License

[MIT](./LICENSE) — see the `LICENSE` file for details.
