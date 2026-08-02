# e2e — `@devdigest/e2e`

Deterministic browser journeys over the real stack (client + API + seeded DB).
**No LLM** — flows must pass offline and give the same result every run.

## Map

```
run.ts        the runner
lib/assert.ts assertions
specs/        *.flow.json — one browser flow per file
```

`specs/` here means **browser flows**, not feature specs — the name is already
taken. A feature spec that happens to need e2e work lives in the root `specs/`.

## Commands

```sh
npm i -g agent-browser && agent-browser install   # once: downloads Chrome for Testing
./scripts/e2e.sh                                  # hermetic (recommended)
cd e2e && npm test                                # against your own running stack
```

## Conventions

- **Hermetic is the default.** `../scripts/e2e.sh` boots an isolated, freshly-seeded,
  volume-less Postgres and its own API/web, then tears it all down.
- Running against your own stack is only safe if your dev DB holds *only* the
  seeded `acme/payments-api` repo — flows 02/04/05 assume it is the sole repo.
- Determinism over coverage: no timing-dependent assertions, no live network.

## Gotchas

- The hermetic harness has **reserved ports**: Postgres `5433`, API `3101`,
  web `3100` (`E2E_PG_PORT` / `E2E_API_PORT` / `E2E_WEB_PORT`). Never point the
  dev stack at those three — the whole promise is that e2e runs *while* your dev
  stack is up. Override with env vars rather than changing the defaults.
- Installs with **npm**, like `reviewer-core`.
- Failure screenshots land in `e2e/test-results/` (git-ignored, uploaded as a CI
  artifact by `.github/workflows/e2e-web.yml`).

## Read when

- How a flow works and current coverage → `./README.md`
- Which suite a test belongs in → `../TESTING.md`
- Spec for the feature in flight → `../specs/<name>.md` (root, not `./specs/`)
- Deeper design notes for this module → `./docs/<name>.md`
- Lessons already learned here → `./INSIGHTS.md` — read this BEFORE starting work
