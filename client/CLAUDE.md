# client — `@devdigest/web`

The studio UI. Talks to the Fastify API over REST and nothing else — no DB,
no GitHub, no LLM calls from here.

## Map

```
src/app/          App Router routes (page.tsx per screen)
src/components/   app-shell · diff-viewer · page-shell · mermaid-diagram · …
src/lib/          api.ts (fetch base) · hooks/ (one hook per endpoint) · theme · toast
src/vendor/ui/    @devdigest/ui — vendored design system
src/vendor/shared/  mirror of @devdigest/shared contracts
messages/         next-intl translations, <locale>/*.json
```

## Conventions

- Data access goes through **TanStack Query hooks in `src/lib/hooks/*`** — one hook
  per endpoint. Components do not call `fetch` directly; `src/lib/api.ts` is the
  only place that knows the API base.
- API base comes from `NEXT_PUBLIC_API_BASE`. It must match the port the server
  actually listens on, and the server's CORS origin is derived from its own
  `WEB_PORT` — a mismatch shows up as CORS failures, not 404s.
- User-facing strings live in `messages/<locale>/*.json` via `next-intl`, not
  inline in JSX.
- Types come from `@devdigest/shared`. Don't redeclare a shape the contract owns.

## Gotchas

- `src/vendor/shared` is a **trimmed** mirror of `server/src/vendor/shared` — the
  server copy is a superset. Adding a field server-side does not make it appear
  here; copy it across deliberately.
- Tests are jsdom + vitest with `fetch` **mocked**, so they never catch a broken
  API contract. Real integration lives in `../e2e`.
- Most components are client components (`"use client"`, ~51 files). Adding a
  server component into that tree is possible but rarely what the codebase does —
  match the surrounding file unless you have a reason.

## Read when

- Route map and stack details → `./README.md`
- What a screen must look like → `../design/devdigest-design.html` (35 artboards)
- Spec for the feature in flight → `./specs/<name>.md`
- Deeper design notes for this module → `./docs/<name>.md`
- Lessons already learned here → `./INSIGHTS.md` — read this BEFORE starting work
