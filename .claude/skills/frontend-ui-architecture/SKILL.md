---
name: frontend-ui-architecture
description: "Decides where frontend code belongs — folder layout, module boundaries, and file placement for React/Next.js UIs. Use when creating a new component, page, hook or util and unsure where to put it; when a component or file has grown and needs splitting; when placing constants, types, helpers, styles, tests or business logic; when deciding where the server/client boundary sits in a Next.js App Router app, where data access and Server Actions live, or whether to add a route handler; when reviewing or refactoring folder structure; or when a feature must not leak into another. Covers colocation, feature-based layout, layer/import direction, public APIs, barrel files, naming, and App Router architecture. Trigger terms: project structure, folder structure, where to put, code organization, architecture, module boundaries, feature folder, colocation, shared components, utils, constants, barrel file, use client boundary, data access layer, server actions placement."
metadata:
  version: 1.1.0
  updated: 2026-08-04
  tags: architecture, code-organization, react, nextjs, folder-structure, boundaries
---

# Frontend UI Architecture

Answers one question: **where does this code live, and what may it import?**
Sources and rationale: [README.md](README.md).

## Scope — and what this skill does NOT cover

| Question | Skill |
|---|---|
| Where does this file go? How is it split? What may it import? | **this skill** |
| What goes *inside* a component — hooks, derived state, memo, keys | `react-best-practices` |
| App Router *mechanics* — what may cross the RSC boundary, streaming, metadata, caching | `next-best-practices` |
| Where the server/client boundary *sits*, and where data access lives | **this skill** |
| Where a test file goes | this skill · how to write it → `react-testing-library` |

Never restate rules from those skills. Placement only.

## Four rules that decide everything

1. **Colocate by default.** Code lives next to its only consumer. "Things that
   change together stay together." A helper used by one component is that
   component's file, not `src/utils`.
2. **Promote on the third use, not the second.** Duplication is cheaper than the
   wrong abstraction. Two consumers → copy or import directly. Three → move up
   one level, to the *lowest* level that covers all consumers.
3. **Dependencies flow one way:** `shared → features → routes/app`. A shared
   module must never import a feature; a feature must never import another
   feature. Compose features at the route level.
4. **A folder is a module with one entry point.** Everything a folder exposes is
   named in one place; everything else is private. Reach past a folder's entry
   point only inside that folder.

## Where does X go? (default answer first)

| Thing | Default | Promote to |
|---|---|---|
| Component used by one page | `app/<route>/_components/Name/` | `features/<f>/components/` → `components/` (shared UI) |
| Component used by 3+ features, no domain knowledge | — | `components/ui/` (design-system layer) |
| Data fetching / mutation | `features/<f>/api/use-x.ts` (one hook per endpoint) | `lib/api-client` for transport only |
| Stateful logic reused by 2+ components | custom hook in the same folder | `features/<f>/hooks/` → `hooks/` |
| Pure computation (format, sort, derive) | `helpers.ts` beside its component | `features/<f>/utils/` → domain-named module in `lib/` |
| Magic value used in one file | `const` at top of that file | `constants.ts` in the folder → `config/` if env-driven |
| Env var / feature flag / runtime config | `config/env.ts` (validated once, typed) | never read `process.env` outside it |
| Type describing a component's props | same file as the component | — |
| Type describing a server contract | shared contracts package/dir | never redeclare per feature |
| Styles | beside the component (`styles.ts` / module.css) | tokens → design-system layer |
| Test | beside the file under test (`Name.test.tsx`) | cross-module flows → `e2e/` |
| Static asset used by one feature | `features/<f>/assets/` | `public/` only if served by URL |
| Third-party lib setup (query client, axios, i18n) | `lib/<library>.ts` | — |

Unsure between two levels? **Pick the lower one.** Moving code up later is a
rename; moving it back down is a refactor nobody does.

Edge cases — state kinds, i18n, assets, generated code, error boundaries, App
Router conventions: [reference/placement.md](reference/placement.md).

## Layers

Two layouts, same dependency rule. Pick one per app and stay consistent.

**Feature-based (default — reach for this first):**

```
src/
  app/         routes only: page, layout, loading, error + _components/ colocated to a route
  features/    <feature>/{api,components,hooks,stores,types,utils}  ← most code lives here
  components/  shared, domain-free UI (ui/ = design system, layout/ = shells)
  hooks/       shared hooks (3+ features)
  lib/         configured third-party clients + domain-named pure modules
  config/      env, flags, constants that are genuinely global
  types/       shared contracts
```

**FSD (only for large multi-team apps):** `app → pages → widgets → features →
entities → shared`; each slice has `ui/api/model/lib/config` segments and imports
strictly downward. Do not mix the two vocabularies. Details:
[reference/boundaries.md](reference/boundaries.md).

### Import rules (enforce, don't trust)

- `features/a` **must not** import `features/b`. If both need something, it moves
  down to shared; if a page needs both, the page composes them.
- `components/`, `hooks/`, `lib/`, `types/`, `utils/` **must not** import from
  `features/` or `app/`.
- A shared component takes props and callbacks — never a feature's hook.

Enforce with `import/no-restricted-paths` zones or `eslint-plugin-boundaries`.
Config to copy: [reference/boundaries.md](reference/boundaries.md).

## Splitting components

A component folder is the unit of organization:

```
FindingCard/
  FindingCard.tsx     the component (one per file, PascalCase = filename)
  index.ts            public API: re-export the component, nothing else
  constants.ts        values used only here
  helpers.ts          pure functions used only here (no React import)
  styles.ts           style objects / classes for this component
  FindingCard.test.tsx
  _components/        sub-components used only by this one
```

Create the folder only when a second file appears. A component with no helpers,
constants or styles stays a single `Name.tsx`.

**Split when** — any one is enough:

- the file passes ~200 lines, or the JSX has 3+ levels of conditional branching;
- a chunk of JSX has its own state that nothing else reads (push state down);
- part of it is reused, or would be if it were extractable;
- it mixes fetching, orchestration and markup, and you cannot test the markup
  without mocking the network.

**Do not split** to hit a line count. A wrapper that only forwards props, or a
component with one consumer and one prop, adds indirection and nothing else.

**Split along the seam, not the middle:**

- data/orchestration → a custom hook (`useFindingsPanel`) in the same folder;
- markup → a component that takes plain props (trivially testable, no mocks);
- pure transforms → `helpers.ts`, importable without React.

That hook-plus-view split is the modern form of container/presentational — the
separation stayed, the wrapper component did not. Recipes and before/after code:
[reference/splitting.md](reference/splitting.md).

## Where business logic goes

Four tiers, in order of preference:

1. **Pure module** (`helpers.ts`, `lib/<domain>.ts`) — anything expressible as
   input → output. No React import. Test with no renderer.
2. **Custom hook** — logic that needs state, effects, or server cache. Name it for
   the use case (`useReviewRun`), not the mechanism (`useFetchData`, `useMount`).
   One hook per endpoint for data access.
3. **Event handler** — logic that runs because the user did something. It belongs
   in the handler, not an effect.
4. **Component body** — orchestration and JSX only.

Rules:

- A component body must not contain a formula, a mapping table, or a `switch` over
  domain values. Those are tier 1.
- Business logic must not live in a shared UI component. `Button` must not know
  what a review is.
- If a hook exists only to call another hook and rename its result, delete it.

## Server/client boundary (Next.js App Router)

Where the boundary *sits* is an architecture decision — one this skill owns.

- `"use client"` marks a **file**, not a component: everything that file imports
  joins the client bundle. Push the directive to the leaves; a layout with one
  interactive search box stays a Server Component.
- Interactive shells (modal, tabs, drawer) take `children` instead of importing
  their content — components passed as props stay server-rendered.
- Providers are client components rendered from a server layout: wrap `{children}`,
  never `<html>`, and place each at the shallowest route that needs it.
- Data access belongs in one server-only module (a Data Access Layer), not in
  pages: it does the authorization check and returns DTOs. Nothing outside it
  reads a DB client or a non-`NEXT_PUBLIC_` env var. Mark it `import 'server-only'`.
- Server Actions are public POST endpoints: keep them thin, re-check auth *and*
  resource ownership inside, delegate to the DAL, return DTOs.
- `app/api/**/route.ts` exists for callers outside your app — webhooks, OAuth
  callbacks, non-browser clients. Your own React tree does not need it.
- `page.tsx` composes; it holds no business rules.

Full treatment — data-access approaches, boundary enforcement, layout/page/template
split, route tree vs feature layer, audit checklist:
[reference/nextjs.md](reference/nextjs.md).

## Constants, config, and naming

- Colocate first: a value used in one file is a `const` in that file. `constants.ts`
  appears when the folder has 2+ files needing it.
- **No global `constants.ts` dumping ground.** Group by meaning (`config/routes.ts`,
  `features/review/severity.ts`), never by "it's a constant".
- Env-driven values live behind a validated `config/env.ts`; nothing else reads
  `process.env` / `import.meta.env`.
- `utils/`, `helpers/`, `common/`, `shared/`, `misc/` are junk-drawer names: they
  attract unrelated code and outlive their meaning. A *file* named `helpers.ts`
  scoped to one folder is fine; a *shared folder* by that name is not — name the
  module after its domain (`lib/github-urls.ts`, not `lib/utils.ts`).
- Naming: folders kebab-case, components PascalCase (file matches the export),
  hooks `use<Thing>`, pure modules kebab-case. Be consistent above all.

## Barrel files (`index.ts`)

- **Yes** for a module's public API: one line per export, re-exports only.
- **No** for internal convenience barrels that bundle a whole directory tree. They
  inflate the module graph (measured: ~11,000 → ~3,500 modules per page in a
  Next.js app), slow dev builds, defeat tree-shaking, and breed circular imports.
- Inside a folder, import siblings **directly** (`./helpers`), never via the
  folder's own `index.ts` — that is the classic circular-import trap.

## Review checklist

Reject the change when:

- [ ] a file was added to a shared folder with exactly one consumer;
- [ ] `features/a` imports from `features/b`;
- [ ] a shared component imports a feature hook, store, or contract;
- [ ] a new `utils.ts` / `constants.ts` appears at the top level;
- [ ] a component both fetches and renders 200+ lines, with no hook seam;
- [ ] a test file sits far from the file it tests;
- [ ] a folder is imported past its `index.ts` from outside;
- [ ] a value read from `process.env` outside `config/`.

## This repo (DevDigest `client/`)

The conventions above are already the house style here — route-colocated
`_components/`, per-component folders with `constants.ts` / `helpers.ts` /
`styles.ts` / `index.ts`, one TanStack Query hook per endpoint in
`src/lib/hooks/`, shared UI in `src/vendor/ui`, contracts in `src/vendor/shared`.

Exact mapping, the `features/` gap, and what is off-limits:
[reference/devdigest.md](reference/devdigest.md).
