# server — `@devdigest/api`

Owns all state: Postgres, GitHub, LLM adapters, review execution.
The client knows nothing about the DB — it only speaks REST.

## Map

```
src/modules/<name>/   one feature: routes.ts · service.ts · repository.ts
src/platform/         config · DI container · SSE · jobs · price-book · trace
src/adapters/         interface impls: github · git · llm · codeindex · embedder · …
src/db/               schema/ (split by file) + migrations/ (SQL)
src/vendor/shared/    mirror of @devdigest/shared contracts
```

## Conventions

- Same anatomy in every module: `routes → service → repository`. A route never
  reaches into the DB directly.
- Services depend on **interfaces** from `@devdigest/shared`, not on adapter classes.
  Tests swap them via `Container` `overrides` — that is what makes them mockable.
- A new module = new dir + one line in `src/modules/index.ts`. Registration is
  static on purpose, so the same path works under tsx, the bundler and vitest.

## Gotchas

- Migrations do not run on boot. After a pull: `pnpm db:migrate`, otherwise you
  get `relation ... does not exist`.
- Tests split by filename: `*.it.test.ts` boot a real Postgres (testcontainers);
  everything else is hermetic. Run one kind at a time — see `../TESTING.md`.
- `src/vendor/shared` is **not** identical to `client/src/vendor/shared`: the server
  copy is a superset (e.g. `adapters.ts` 288 lines vs 245). After changing a
  contract, decide explicitly whether the client copy needs the change too.
- Cost is already computed but never stored: every LLM adapter returns
  `costUsd` per call (`src/adapters/llm/*.ts`, `src/platform/price-book.ts`), yet
  `agent_runs` has no cost column. The established pattern for adding one is
  `costUsd: doublePrecision('cost_usd')`, as in `src/db/schema/eval.ts` and `src/db/schema/ci.ts`.
- Without `GITHUB_TOKEN` the app still runs: `src/modules/pulls/routes.ts` catches the
  `ConfigError` and serves persisted PRs. A "missing PRs" bug is often just that.

Do-not-touch zones are in the root `CLAUDE.md`. Here: new migrations come from
`pnpm db:generate`, never a hand-edited SQL file.

## Read when

- Route contracts, API map, env vars → `./README.md`
- Spec for the feature in flight → `./specs/<name>.md`
- Deeper design notes for this module → `./docs/<name>.md`
- Lessons already learned here → `./INSIGHTS.md` — read this BEFORE starting work
