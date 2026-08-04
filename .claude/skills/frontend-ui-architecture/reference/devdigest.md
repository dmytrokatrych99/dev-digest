# DevDigest `client/` — how the general rules land here

Read together with `client/CLAUDE.md` and `client/INSIGHTS.md`. Where this file
and the module's own docs disagree, the module wins.

## Contents

- The layout as it exists
- Mapping to the general layers
- The component folder convention (already the house style)
- Data access
- Constants, helpers, styles
- Imports and aliases
- Off-limits
- Placement decisions specific to this repo

## The layout as it exists

```
client/src/
  app/               App Router routes; route-scoped UI in _components/
  components/        cross-route components: app-shell · diff-viewer ·
                     page-shell · mermaid-diagram · repo-not-found · showcase
  lib/               api.ts · hooks/ · types.ts · theme.tsx · toast.tsx ·
                     providers.tsx · repo-context.tsx · domain modules
                     (cost.ts, github-urls.ts, model-label.ts, feature-models.ts)
  vendor/ui/         @devdigest/ui — vendored design system
  vendor/shared/     trimmed mirror of @devdigest/shared contracts
  i18n/              next-intl wiring
client/messages/     <locale>/*.json translation catalogues
```

There is **no `features/` folder**, and adding one is not the default. The route
tree plays that role: a screen's components live under the route that renders
them. Introduce `features/` only when a domain is rendered by two or more
unrelated routes and the code has outgrown `src/components/`.

## Mapping to the general layers

| General layer | Here |
|---|---|
| app / routes | `src/app/**` — `page.tsx`, `layout.tsx` + `_components/` |
| features | route subtrees under `src/app/<route>/_components/` |
| shared components | `src/components/**` |
| design system | `src/vendor/ui` (vendored — consume, do not author) |
| shared hooks / lib | `src/lib/**` |
| contracts / types | `src/vendor/shared` (`@devdigest/shared`) |

Dependency direction holds unchanged: `vendor/ui` and `lib` know nothing about
routes; `src/components` must not import from `src/app`. A component that two
routes need moves out of `_components/` into `src/components/`.

## The component folder convention (already the house style)

```
_components/FindingCard/
  FindingCard.tsx
  index.ts          export { FindingCard, FindingCard as default } from "./FindingCard";
  constants.ts      SEV_COLOR, SEV_COLOR_FALLBACK — used only here
  helpers.ts        lineLabel() — pure, no React
  styles.ts         the `s` style object
  FindingCard.test.tsx
  _components/      sub-components with a single consumer
```

Match it. Do not invent a second layout in the same tree. Larger shared
components (`components/diff-viewer/`) use the same shape one level up: folder
root holds `constants.ts` / `helpers.ts` / `styles.ts` / `index.ts` shared by the
sub-component folders inside it.

Most components are client components (`"use client"`, ~51 files). A server
component is possible but is not what the surrounding code does — match the
neighbours unless there is a reason.

## Data access

- One TanStack Query hook per endpoint in `src/lib/hooks/*` — `agents.ts`,
  `reviews.ts`, `repo-intel.ts`, `trace.ts`, with `core.ts` holding the shared
  query/mutation core. Components never call `fetch`.
- `src/lib/api.ts` is the only module that knows the API base
  (`NEXT_PUBLIC_API_BASE`). Nothing else reads that env var.
- Types come from `@devdigest/shared`. Never redeclare a shape the contract owns.
- `src/vendor/shared` is a **trimmed** mirror of the server's copy — a field
  added server-side does not appear here until it is copied across deliberately.

## The server/client boundary here

This app deliberately sits at one end of the App Router spectrum, and the general
Next.js rules land differently because of it:

- **No Data Access Layer, and none is wanted.** All state lives behind the Fastify
  API; the client reaches it through TanStack Query hooks over REST. There is no
  DB client, no ORM and no secret in this module — so the "only the DAL reads
  `process.env`" rule reduces to "only `src/lib/api.ts` reads
  `NEXT_PUBLIC_API_BASE`".
- **No Server Actions and no `app/api/**/route.ts`.** Mutations are `POST`s to the
  Fastify server through a mutation hook. Do not introduce either as a shortcut —
  it would put a second backend inside the client module and break the rule that
  `client/` owns no state.
- **`"use client"` is the norm, not the exception** (~51 files). The leaf-level
  placement advice still holds for anything new, but a server component added into
  this tree is a deviation that needs a reason.
- What *does* apply unchanged: interactive shells take `children`; providers wrap
  `{children}` in the root layout (`src/lib/providers.tsx`, `theme.tsx`,
  `toast.tsx`) and sit as deep as the routes that need them allow; `page.tsx`
  composes and holds no business rules.

If the module ever gains direct data access, the DAL rules in
[nextjs.md](nextjs.md) apply from the first query, not later.

## Constants, helpers, styles

- Colocate in the component folder first; that is what `constants.ts` /
  `helpers.ts` / `styles.ts` are for.
- Cross-component domain logic goes to a domain-named module in `src/lib/`
  (`github-urls.ts`, `model-label.ts`, `cost.ts`) — never a generic `utils.ts`.
- User-facing strings live in `messages/<locale>/*.json` via `next-intl`, not
  inline in JSX. A new label is a catalogue entry, not a string constant.
- Colours come from CSS variables (`var(--crit)`), not hex literals.
- Inline style objects that set any `border<Side><Prop>` must spell out all four
  sides — see the `INSIGHTS.md` entry; `borderColor`/`borderWidth` are shorthands
  too.

## Imports and aliases

`tsconfig.json` defines `@/* → ./src/*`, plus `@devdigest/ui` and
`@devdigest/shared`. Both styles are present today: ~22 alias imports and ~50
imports with three or more `../` segments.

Prefer the alias for anything that leaves the current route subtree:

```ts
// ✅
import { useSecretsStatus } from "@/lib/hooks";
// 🔴 same target, seven levels of guesswork, breaks on any route rename
import { useSecretsStatus } from "../../../../../../../lib/hooks";
```

Siblings inside a folder stay relative (`./helpers`, `./constants`) and must not
route through the folder's own `index.ts`.

## Off-limits

- `src/vendor/**` — mirrored copies, not authored here. Fix upstream and re-mirror.
- `.claude/skills/**` and `skills-lock.json` — course-managed.
- `server/src/db/migrations/**` — new migration, never edit an applied one.

## Placement decisions specific to this repo

| Situation | Decision |
|---|---|
| New screen | new route folder + `_components/` beside it |
| Component now used by a second route | move to `src/components/<name>/`, keep the folder shape |
| New endpoint needed | new hook in `src/lib/hooks/<area>.ts`, exported through `hooks/index.ts` |
| New generic UI primitive | belongs in `@devdigest/ui` upstream — do not add it to `src/components/` |
| Value shared by 2+ files in a folder | that folder's `constants.ts` |
| Shape already in `@devdigest/shared` | import it; if the field is missing, mirror it deliberately |
| Test for a component | `Name.test.tsx` in the same folder (jsdom + vitest, `fetch` mocked) |
| Test that must exercise the real API | `../e2e`, not here |
