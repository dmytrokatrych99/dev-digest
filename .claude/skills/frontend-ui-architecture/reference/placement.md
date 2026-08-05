# Placement catalogue — where each kind of file goes

## Contents

- How to read this file
- Components
- Hooks and data access
- Business logic and pure modules
- Constants and configuration
- Types
- State (local, server, global)
- Styles and design tokens
- Tests
- Assets, i18n, and generated files
- Error and loading boundaries
- Next.js App Router specifics

## How to read this file

Each entry gives the **default** location (colocated, lowest level that works) and
the **promotion rule** — the condition under which it earns a move up. Promotion is
one level at a time; never straight to the root.

## Components

| Case | Location |
|---|---|
| Rendered by one route | `app/<route>/_components/Name/` (Next.js) or `features/<f>/components/` |
| Rendered by several components of one feature | `features/<f>/components/Name/` |
| Domain-free, reused by 3+ features (Button, Card, Modal) | `components/ui/Name/` |
| App chrome: shells, nav, layout frames | `components/layout/` |
| Sub-component with exactly one consumer | `_components/` inside the parent's folder |

A shared component must not import a feature hook, store, contract, or constant.
If it needs domain data, it takes props. That rule is what keeps `components/ui`
reusable.

## Hooks and data access

| Case | Location |
|---|---|
| One endpoint's read/write | `features/<f>/api/use-<thing>.ts` — one hook per endpoint |
| Orchestration for one component | `use-<component>.ts` beside the component |
| Stateful logic reused inside a feature | `features/<f>/hooks/` |
| Generic, domain-free (`useMediaQuery`, `useDebounce`) | `hooks/` |
| HTTP client, query client, interceptors | `lib/` — one place knows the base URL |

Components never call `fetch`/`axios` directly; they call a hook. That indirection
is what lets caching, retries and auth change in one file.

## Business logic and pure modules

Preference order: **pure module → hook → event handler → component body.**

| Case | Location |
|---|---|
| Pure function used by one component | `helpers.ts` in that folder |
| Pure domain rules used across a feature | `features/<f>/utils/<domain>.ts` |
| Pure rules used across features | `lib/<domain>.ts`, named for the domain |
| Validation schemas shared with the server | shared contracts package |
| Logic that runs on user action | the event handler itself, not an effect |

A pure module must not import React. If it does, it is a hook or a component.

## Constants and configuration

| Case | Location |
|---|---|
| Value used once | `const` at the top of that file |
| Value used by 2+ files in one folder | `constants.ts` in that folder |
| Domain vocabulary (severities, statuses, categories) | beside the domain module, e.g. `features/review/severity.ts` |
| Route paths, query keys, storage keys | `config/routes.ts`, `config/query-keys.ts` |
| Env vars, feature flags | `config/env.ts` — parsed and validated once, exported typed |

Rules:

- One global `constants.ts` is an inventory, not a module. Group constants by
  meaning, never by "it is a constant".
- Nothing outside `config/env.ts` reads `process.env` / `import.meta.env`. A typo
  then fails at boot instead of at runtime in a rare branch.
- `0`, `1`, `''` and other self-evident literals do not need names. Name a value
  when the *meaning* is not visible at the call site.
- Never redefine values a library or the platform already exports (HTTP codes,
  math constants).

## Types

| Case | Location |
|---|---|
| Component props | same file as the component |
| Types used across one feature | `features/<f>/types/` (or `types.ts`) |
| Server/API contracts | shared contracts package — one owner, never redeclared |
| Global utility types | `types/` |

Never restate a contract shape locally to "avoid the import". Two definitions
drift, and the drift shows up as a runtime bug, not a type error.

## State (local, server, global)

| Kind | Where |
|---|---|
| UI state used by one component | `useState` in that component |
| Shared by siblings | closest common parent — no higher |
| Server data | a query hook (TanStack Query et al.); this is cache, not app state |
| URL-shaped state: filters, tabs, pagination, search | the URL (search params) |
| Cross-cutting singletons: auth, theme, locale | Context in `app/providers` — dependency injection, not a state bucket |
| Genuinely global client state | `stores/` (or `features/<f>/stores/` if feature-scoped) |

Most "global state" is server cache or URL state in disguise. Reach for a store
only after both are ruled out.

## Styles and design tokens

| Case | Location |
|---|---|
| Styles for one component | beside it (`styles.ts`, `Name.module.css`, or utility classes inline) |
| Design tokens (colors, spacing, radii) | one source in the design-system layer, consumed via CSS vars/theme |
| Global resets, fonts, base layer | `app/globals.css` |

Components reference tokens, never raw hex values. A token used by exactly one
component is not a token — it is a local constant.

## Tests

| Kind | Location |
|---|---|
| Unit / component | beside the file: `Name.test.tsx`, `helpers.test.ts` |
| Test utils, custom `render`, fixtures | `testing/` (or `test/`) |
| MSW handlers / API mocks | `testing/mocks/` |
| End-to-end, cross-module flows | separate top-level `e2e/` package |

Colocated tests stay in sync because moving the code moves the test. E2E tests are
the deliberate exception: they describe system behaviour, so they must survive
source reorganization.

## Assets, i18n, and generated files

| Case | Location |
|---|---|
| Image/icon used by one feature | `features/<f>/assets/` (imported, hashed by the bundler) |
| Served by stable URL (favicon, og image, robots) | `public/` |
| Icon set used everywhere | design-system layer |
| Translation catalogues | `messages/<locale>/*.json` — never inline user-facing strings in JSX |
| Generated clients/types | a folder marked generated; never hand-edited, never linted for style |

## Error and loading boundaries

- One boundary per meaningful UI region, placed at the level that can still render
  something useful — not one global boundary, not one per component.
- The fallback lives beside the boundary it serves.
- Route-level loading/error UI uses the framework's file conventions
  (`loading.tsx`, `error.tsx`) rather than hand-rolled wrappers.

## Next.js App Router specifics

- `app/` holds routing files: `page`, `layout`, `loading`, `error`, `route`,
  `template`, `default`. A folder is not routable until it has `page`/`route`, so
  non-route files can be safely colocated inside `app/`.
- `_folder` (private) opts a folder and its children out of routing — the
  conventional home for route-scoped `_components`, `_lib`.
- `(group)` organizes routes without touching the URL; use it for section layouts
  and per-section `loading.tsx`.
- Pick one of: everything outside `app/`, everything in top-level folders inside
  `app/`, or split by route. Consistency matters more than the choice.
- Route-colocated `_components/` and a `features/` layer coexist: the route
  composes; the feature owns the domain. Anything a second route needs moves out
  of `_components/` into a feature.
