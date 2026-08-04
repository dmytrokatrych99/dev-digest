# frontend-ui-architecture

**Version 1.1.0** · updated 2026-08-04 · scope: Frontend

Decides **where frontend code lives and what it may import**: folder layout,
module boundaries, file placement, component splitting, and the home for
constants, helpers, types, styles, tests and business logic.

## Files

| File | Loaded | Holds |
|---|---|---|
| [SKILL.md](SKILL.md) | on trigger | the four rules, the placement table, layers, splitting, business-logic tiers, review checklist |
| [reference/placement.md](reference/placement.md) | on demand | full catalogue: every file kind, its default home and its promotion rule |
| [reference/boundaries.md](reference/boundaries.md) | on demand | feature-based vs FSD, dependency rule, ESLint enforcement configs, barrels, migration path |
| [reference/splitting.md](reference/splitting.md) | on demand | when to split, hook/view recipes with before-after code, extraction anti-patterns, naming |
| [reference/nextjs.md](reference/nextjs.md) | on demand | App Router architecture: data-access approaches, the DAL, where the `"use client"` boundary sits, mutations, layout/page split, audit checklist |
| [reference/devdigest.md](reference/devdigest.md) | on demand | how the rules map onto `client/` in this repo |

## Boundary with the sibling skills

Deliberately **not** covered here, to avoid duplication:

- component internals — hooks, derived state, memoization, keys, conditional
  rendering → `react-best-practices`
- App Router **mechanics** — what may legally cross the RSC boundary, serialization
  rules, streaming, metadata, caching → `next-best-practices`. Where that boundary
  *sits*, and where data access and Server Actions live, is an architecture
  decision and stays here; the two files were diffed to keep them disjoint
  (`next-best-practices` mentions neither the Data Access Layer nor `server-only`)
- how to write the test that this skill only *places* → `react-testing-library`

`react-best-practices` keeps its short "Code Organization" section; this skill is
the long form of it. If the two ever conflict, this one is more specific about
placement and wins there.

## Design notes

- Written against Anthropic's skill-authoring guidance: `name` + `description`
  frontmatter (description in third person, with trigger terms), SKILL.md under
  500 lines, progressive disclosure into reference files kept **one level deep**,
  a table of contents in every reference file over 100 lines, no time-sensitive
  statements, one default per decision instead of a menu of options.
- Placement rules are stated as defaults plus a promotion condition, so the agent
  has a concrete answer rather than a list of trade-offs.

## Sources

### Read in full while writing this skill

| # | Source | Used for |
|---|---|---|
| 1 | [bulletproof-react — project structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md) | feature-based layout, feature segments, unidirectional rule, `import/no-restricted-paths` zones, "avoid barrel files" |
| 2 | [Feature-Sliced Design — overview](https://feature-sliced.design/docs/get-started/overview) | layers / slices / segments, downward-only imports, public API |
| 3 | [Kent C. Dodds — Colocation](https://kentcdodds.com/blog/colocation) | "place code as close to where it's relevant as possible"; when to break colocation (e2e, cross-cutting docs) |
| 4 | [Kent C. Dodds — State Colocation](https://kentcdodds.com/blog/state-colocation-will-make-your-react-app-faster) | push state down / lift only to the closest common parent |
| 5 | [Kent C. Dodds — AHA Programming](https://kentcdodds.com/blog/aha-programming) | "prefer duplication over the wrong abstraction"; promote on the third use |
| 6 | [TkDodo — Please Stop Using Barrel Files](https://tkdodo.eu/blog/please-stop-using-barrel-files) | 11,000 → 3,500 modules, circular imports, `optimizePackageImports` caveat, library-API exception |
| 7 | [Martin Fowler — Presentation Domain Data Layering](https://martinfowler.com/bliki/PresentationDomainDataLayering.html) | layering rationale; modularize by domain first, layer inside |
| 8 | [Dan Abramov — Presentational and Container Components](https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0) | the split **and** the 2019 retraction — hooks replaced the wrapper |
| 9 | [React docs — Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks) | hook naming, concrete use cases, no generic lifecycle hooks, non-hooks must not use `use` |
| 10 | [Next.js — Project structure and organization](https://nextjs.org/docs/app/getting-started/project-structure) | safe colocation in `app/`, private `_folders`, route groups, the three organization strategies |
| 11 | [Robin Wieruch — React Folder Structure](https://www.robinwieruch.de/react-folder-structure/) | flat → component folders → technical folders → features → domains progression |
| 12 | [Anthropic — Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) | how this skill itself is structured |
| 13 | [Next.js — How to think about data security](https://nextjs.org/docs/app/guides/data-security) | the three data-access approaches, Data Access Layer + DTOs, `server-only`, only-the-DAL-reads-`process.env`, Server Actions as directly reachable POST endpoints, the audit list |
| 14 | [Next.js — Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) | `"use client"` as a module-graph boundary, pushing it to leaves, `children` interleaving, provider placement, preventing environment poisoning |

### Consulted for corroboration

| # | Source | Used for |
|---|---|---|
| 15 | [patterns.dev — Container/Presentational pattern](https://www.patterns.dev/react/presentational-container-pattern/) | modern form: the container is a custom hook |
| 16 | [Felix Gerschau — Separation of concerns with React hooks](https://felixgerschau.com/react-hooks-separation-of-concerns/) | hook/view seam, testability argument |
| 17 | [eslint-plugin-boundaries](https://github.com/javierbrea/eslint-plugin-boundaries) | element types + rules as the scalable enforcement option |
| 18 | [Tim Deschryver — Enforce module boundaries with no-restricted-imports](https://timdeschryver.dev/bits/enforce-module-boundaries-with-no-restricted-imports) | boundary linting alternatives (also Nx, Sheriff) |
| 19 | [Teotti — Application directories named as architectural patterns antipattern](https://teotti.com/application-directories-named-as-architectural-patterns-antipattern/) | folders named after patterns, not responsibility |
| 20 | [Matti Lehtinen — Dunghill anti-pattern](https://mattilehtinen.com/articles/dunghill-anti-pattern-why-utility-classes-and-modules-smell/) | `utils` / `helpers` / `misc` as junk-drawer names |
| 21 | [The Shared Folder Anti-Pattern](https://medium.com/clean-code-playbook/the-shared-folder-anti-pattern-a-friendly-warning-from-inside-the-codebase-ef1cdf1471c8) | how `shared/` erodes boundaries over time |
| 22 | [Stop creating constants (when magic numbers are not magic)](https://medium.com/codex/when-magic-numbers-are-not-magic-fcdf034295a5) | optimize constants for usage, not inventory; no global constants file |
| 23 | [Steven Lemon — Are TypeScript Barrel Files an Anti-pattern?](https://steven-lemon182.medium.com/are-typescript-barrel-files-an-anti-pattern-72a713004250) | the counter-case and where barrels still pay |
| 24 | [Codecentric — Feature-Sliced Design and good frontend architecture](https://www.codecentric.de/en/knowledge-hub/blog/feature-sliced-design-and-good-frontend-architecture) | when FSD is worth its overhead |
| 25 | [Sandro Roth — How to structure your React projects](https://sandroroth.com/blog/project-structure/) | practical feature-folder variations |
| 26 | [React Handbook — Project Standards](https://reacthandbook.dev/project-standards) | naming and consistency conventions |
| 27 | [feature-sliced/documentation](https://github.com/feature-sliced/documentation) · [bulletproof-react](https://github.com/alan2207/bulletproof-react) | canonical repos behind sources 1–2 |
| 28 | [`server-only`](https://www.npmjs.com/package/server-only) · [`client-only`](https://www.npmjs.com/package/client-only) | the build-time markers that turn an environment boundary into a compile error |

### Repo-internal sources

Facts in `reference/devdigest.md` come from the codebase itself, not the web:
`client/CLAUDE.md`, `client/INSIGHTS.md`, `client/tsconfig.json` (path aliases),
and the observed conventions in `client/src/app/**/_components/**`,
`client/src/components/**` and `client/src/lib/**`.

## Changelog

### 1.1.0 — 2026-08-04

Added Next.js App Router **architecture** (not performance): new
`reference/nextjs.md` covering the three data-access approaches, the Data Access
Layer with `server-only` and DTOs, `"use client"` as a module-graph boundary and
where to place it, `children` interleaving, provider placement, Server Actions as
public endpoints, Server Action vs Route Handler vs query hook, the
layout/page/template split, route tree vs feature layer, and an audit checklist.
SKILL.md gains a summary section; `reference/devdigest.md` gains "the
server/client boundary here" (this app has no DAL, no Server Actions and no route
handlers — verified, and deliberately so). Sources 13, 14 and 28 are new.

### 1.0.0 — 2026-08-04

Initial release. Four placement rules, the "where does X go" table, feature-based
and FSD layer models with enforcement configs, component-splitting recipes,
business-logic tiers, barrel-file policy, review checklist, DevDigest mapping.

## Maintaining

- Re-check sources 1, 2, 9 and 10 when React or Next.js ship a major version —
  they are the ones that move.
- Bump `metadata.version` in `SKILL.md` frontmatter and add a changelog entry here
  in the same commit. Patch for wording, minor for a new rule or reference file,
  major when an existing rule reverses.
- Keep reference files one level deep from SKILL.md; do not add
  `reference/x.md → reference/y.md` chains.
