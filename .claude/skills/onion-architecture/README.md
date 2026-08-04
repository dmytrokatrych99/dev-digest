# onion-architecture

**Version 1.0.0** · updated 2026-08-05 · scope: Backend (`server/`, `reviewer-core/`)

Decides **which architectural ring backend code belongs to and what it may
import**. Ships with a dependency-cruiser rule set so the answer is enforced by
`pnpm arch:check` rather than remembered.

## Files

| File | Loaded | Holds |
|---|---|---|
| [SKILL.md](SKILL.md) | on trigger | the dependency rule, the ring table, rules 1–15, the three-file module sketch, transactions, per-ring testing, review checklist |
| [reference/layers.md](reference/layers.md) | on demand | full placement catalogue (28 file kinds), ports vs adapters, driving vs driven, where a new port or adapter goes |
| [reference/tools.md](reference/tools.md) | on demand | per-tool rings: Fastify, Drizzle, Zod, Vitest, the hand-written `Container`; the transaction pattern in full |
| [reference/enforcement.md](reference/enforcement.md) | on demand | the eight rules, the graduation list, three traps that make a rule silently unable to fire, the tsconfig caveat |
| [reference/devdigest.md](reference/devdigest.md) | on demand | the rings mapped onto this repo, what is already conformant, the verified fix-on-touch table, four false alarms |
| README.md | never (human) | this file |

## Boundary with the sibling skills

Deliberately **not** covered here, to avoid duplication:

- how to write a route, plugin, hook, serializer or error handler →
  `fastify-best-practices`
- how to write a query, relation, index or migration → `drizzle-orm-patterns`
- how to design a table, column type or constraint → `postgresql-table-design`
- how to author a schema, refine or transform → `zod`
- how to write the test this skill only *places* → `TESTING.md`
- where frontend code goes → `frontend-ui-architecture`, the frontend counterpart
  to this skill (it lives on the `feat/agent-skills` branch until that merges)

Checked mechanically, not asserted: SKILL.md and every reference file were grepped
for the four siblings' API surface (`fastify.`/`reply.`/`request.`, `db.`,
`z.`, DDL keywords, `drizzle-kit`) and none appears.

## Design notes

- **Three rings, not five.** The three-way split is the "simplified onion"; the
  five-layer variant is the step toward over-engineering that the criticism of
  this pattern is mostly about.
- **Every rule is a decidable check**, not advice — a reviewer can answer yes/no
  from the file alone. That is what makes the review checklist usable and the
  dependency-cruiser translation possible.
- **Violations ship as `warn` with their holders named**, not as a migration
  demand. Fix-on-touch keeps the rule set honest without a sweep nobody
  scheduled.
- **No DI library and no entity classes.** An IoC container is frequently
  mistaken for part of the pattern; the pattern's own author notes his original
  example was needlessly complex for exactly this reason. Rules 12–15 answer the
  anemic-domain and speculative-abstraction criticisms head-on instead of
  pretending they do not apply.
- **Rules were validated against the code before being written down.** Two rules
  shipped in a first draft that could never fire (an anchored npm path under
  pnpm's `.pnpm` layout) and one over-reported (a type-only port import). All
  three were caught by fire-testing every zero-violation rule, which is now a
  documented step.
- Written against Anthropic's skill-authoring guidance: `name` + third-person
  `description` with trigger terms, SKILL.md well under 500 lines, progressive
  disclosure one level deep from SKILL.md, a table of contents in every reference
  file over 100 lines, one default per decision instead of a menu.
- Two reference files cross-link (`layers.md` → `devdigest.md`) for the
  per-file verdicts on rule 15. Disclosure depth stays 1 — both files are linked
  directly from SKILL.md, so the cross-link is a convenience, never a required hop.

## Sources

### Read in full while writing this skill

| # | Source | Used for |
|---|---|---|
| 1 | [Palermo — The Onion Architecture, part 1](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/) | the four tenets; inward-only coupling; inner layers define interfaces; "the database is not the center, it is external" |
| 2 | [Palermo — Onion Architecture part 4, after four years](https://jeffreypalermo.com/2013/08/onion-architecture-part-4-after-four-years/) | the tenets survive without DDD/CQRS/IoC container; the original example was needlessly complex — basis for the no-DI-library decision |
| 3 | [Cockburn — Hexagonal Architecture](https://alistair.cockburn.us/hexagonal-architecture/) | port as "a purposeful conversation" defined by an API; adapter converts technology signals; primary (driving) vs secondary (driven) ports; test harness replaces the adapter |
| 4 | [Stemmler — Clean Node.js Architecture](https://khalilstemmler.com/articles/enterprise-typescript-nodejs/clean-nodejs-architecture/) | policy vs detail; the framework is a detail and belongs to infrastructure; port/adapter as interface plus implementations |
| 5 | [Allegro — Onion Architecture](https://blog.allegro.tech/2023/02/onion-architecture.html) | the three-layer "Simplified Onion" and the over-engineering warning; build-tool enforcement beats naming convention; when onion is the wrong choice |
| 6 | [Sentry — Atomic Repositories in Clean Architecture and TypeScript](https://blog.sentry.io/atomic-repositories-in-clean-architecture-and-typescript/) | the unit-of-work rule: an ORM-free transaction type in the application layer, optional `tx` down to repositories, `invoker = tx ?? db`, savepoints — written against Drizzle |
| 7 | [dependency-cruiser — rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md) | `from`/`to`, `pathNot`, `dependencyTypesNot`, the `not-to-infra` layered example, and the `$1` back-reference behind `no-inter-module` |
| 8 | [Fastify — The hitchhiker's guide to plugins](https://fastify.dev/docs/latest/Guides/Plugins-Guide/) | `register` creates a new context — encapsulation as a real boundary, and why plugin scoping is an infrastructure concern |
| 9 | [Fowler — PresentationDomainDataLayering](https://martinfowler.com/bliki/PresentationDomainDataLayering.html) | modularise by domain first and layer inside — the reason rings are a property of the file, not folders to create (rule 14) |
| 10 | [Anthropic — Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) | how this skill itself is structured |

### Consulted for corroboration

| # | Source | Used for |
|---|---|---|
| 11 | [NDepend — Onion Architecture: Going Beyond Layers](https://blog.ndepend.com/onion-architecture-layers/) | what onion adds over plain layering |
| 12 | [Stemmler — The Dependency Rule](https://khalilstemmler.com/wiki/dependency-rule/) | the rule in one sentence, for SKILL.md's opener |
| 13 | [Bogard — Vertical Slice Architecture](https://www.jimmybogard.com/vertical-slice-architecture/) | why per-feature modules and the rings are complementary rather than rival |
| 14 | [Ozkaya — Vertical Slice vs Clean Architecture](https://mehmetozkaya.medium.com/vertical-slice-architecture-and-comparison-with-clean-architecture-76f813e3dab6) | the modular-monolith framing: each module may carry its own rings |
| 15 | [Hickey — Clean Architecture Disadvantages](https://www.jamesmichaelhickey.com/clean-architecture/) | the cost side, behind the design decisions above |
| 16 | [Anemic domain model](https://en.wikipedia.org/wiki/Anemic_domain_model) | the critique rule 12 answers |
| 17 | [Atomic Object — Dependency Cruiser: Restrict Imports in JavaScript](https://spin.atomicobject.com/dependency-cruiser-imports/) | forbid-list style as guardrails rather than a whitelist |
| 18 | [Repository Pattern with Drizzle ORM](https://medium.com/@vimulatus/repository-pattern-in-nest-js-with-drizzle-orm-e848aa75ecae) | keeping Drizzle types behind the repository interface |
| 19 | [Saad Hasan — Ports and Adapters with two real codebases](https://saadh393.github.io/blog/adapter-port-architecture-two-cases) | "import from ports, not adapters" as the one-line reviewer test |

### Repo-internal sources

Every claim in `reference/devdigest.md` comes from the code, not the web:
`server/CLAUDE.md`, `server/tsconfig.json` and `reviewer-core/tsconfig.json` (the
path aliases), `server/src/platform/container.ts`,
`server/src/vendor/shared/adapters.ts`, `server/src/db/rows.ts`,
`reviewer-core/package.json`, and the four routes, four services and five
adapter-importing files cited there. Each `path:line` was re-read and printed
before it was written down.

## Changelog

### 1.0.0 — 2026-08-05

Initial release. Three rings, fifteen decidable rules, the placement catalogue,
per-tool rings, the transaction boundary rule, per-ring testing, a review
checklist, and this repo's verified violation map. Ships
`server/.dependency-cruiser.json` with eight rules and a `pnpm arch:check`
script; baseline 0 errors, 20 documented warnings.

## Maintaining

- Bump `metadata.version` in SKILL.md and add a changelog entry here in the same
  commit. Patch for wording, minor for a new rule or reference file, major when
  an existing rule reverses.
- **`reference/enforcement.md` and `server/.dependency-cruiser.json` must change
  together.** Both directions are checkable: every rule name in the config should
  appear in the doc, and no name in the doc should be absent from the config.
- Re-run the `path:line` check in `reference/devdigest.md` after any sizeable
  `server/src` refactor. A stale citation is worse than none.
- When a `warn` loses its last holder, graduate it to `error` in the same commit
  as the fix.
- Re-check source 7 when dependency-cruiser takes a major version — it is the one
  that moves.
- Keep reference files one level deep from SKILL.md; do not add
  `reference/x.md → reference/y.md` chains beyond the one documented above.
