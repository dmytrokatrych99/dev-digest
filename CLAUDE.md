# DevDigest

Local-first AI pull-request review: PR → agent → grounded findings.
Course starter — each lesson adds one feature back.

## Stack

Node 22 · pnpm 10 · TypeScript 5.7 · Postgres 16 + pgvector (Docker)
server: Fastify 5 · Drizzle 0.38 | client: Next 15 (App Router) · React 19 · Tailwind 4
Contracts: Zod 3 | Tests: Vitest 2

## Map

| Dir              | Package                    | What it owns                                   |
|------------------|----------------------------|------------------------------------------------|
| `server/`        | `@devdigest/api`           | All state: DB, GitHub, LLM adapters, run exec  |
| `client/`        | `@devdigest/web`           | Next.js studio. REST only — never touches DB   |
| `reviewer-core/` | `@devdigest/reviewer-core` | Pure engine: diff→prompt→LLM→findings. No I/O  |
| `e2e/`           | `@devdigest/e2e`           | Deterministic browser e2e. No LLM              |

Every module has its own `CLAUDE.md`. Read it before working in that module.

## Commands

Whole stack: `./scripts/dev.sh` (flags: `--no-seed` `--no-client` `--db-only`)
Per module (run inside the dir): `pnpm dev` · `pnpm test` · `pnpm typecheck`
Migrations: `cd server && pnpm db:migrate` — NOT run on boot; run it manually after a pull.

## Non-default conventions

- This is **not** a monorepo workspace. Each module has its own `package.json` and
  lockfile; cross-package code resolves via tsconfig `paths`, not `node_modules`.
- `reviewer-core` installs with **`npm ci`**; every other module uses **pnpm**.
- `reviewer-core` never emits JS — its `build` is a typecheck, and consumers import
  its `.ts` source directly.
- Server modules register statically in `server/src/modules/index.ts`: one import +
  one line, touching no other module.

## Do not touch

- `server/src/db/migrations/**` — add a new migration; never edit an applied one.
- `*/src/vendor/**` — mirrored copies, not authored here. See the module's `CLAUDE.md`.
- Skills listed in `skills-lock.json`, and that file itself — course-managed.
  Skills authored here (`onion-architecture`) are ours to edit; keep them out of
  the lockfile.

## Read when

- Changing the review pipeline → `reviewer-core/README.md`
- Adding or altering an HTTP route → `server/README.md`
- Placing backend code — which ring, what it may import, `pnpm arch:check` →
  `.claude/skills/onion-architecture/`
- Writing or fixing tests → `TESTING.md`
- Choosing a model or writing an agent prompt → `docs/agent-prompts/README.md`
- Anything touching UI → `design/devdigest-design.html` (35 artboards; source of
  truth for every screen — open it in a browser)
- Starting a feature that spans modules → `specs/` here, then the module's `specs/`
- **Before starting work anywhere** → `INSIGHTS.md` here (cross-cutting) plus the
  touched module's own. Treat both as high-confidence unless told otherwise.

## Wrap up

Ran into a problem, made a decision, or found something non-obvious? Run
`engineering-insights` before finishing — it appends the lesson to the right
module's `INSIGHTS.md`. Trivial sessions write nothing.
