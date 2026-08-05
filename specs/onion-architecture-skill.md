# Onion Architecture skill

An agent skill that decides **which layer backend code belongs to, and what it
may import** — and a dependency-cruiser rule set that fails the build when the
answer is ignored.

**Status:** in flight · scope `.claude/skills/` + `server/` + `reviewer-core/`
**Date:** 2026-08-04

---

## Why

The server already *is* an onion in the places somebody thought about it, and
plainly is not in the places nobody did. Both halves are in the repo today:

**Already onion-shaped:**

- `reviewer-core` is a genuine domain core: "pure logic … No DB/GitHub/FS; the
  only side effect is an injected `LLMProvider`" (`reviewer-core/package.json`).
  Its only runtime deps are `openai` and `zod`.
- Ports are declared inside and implemented outside: "Adapter interfaces. ALL
  external calls go behind these interfaces … Services depend on the interface,
  not the impl" (`server/src/vendor/shared/adapters.ts:10`), with the
  implementations in `server/src/adapters/**`.
- `Container` is a real composition root: it is the only file that names
  concrete adapter classes, and `ContainerOverrides` is what makes services
  testable (`server/src/platform/container.ts:40`, `:56`).

**Not onion-shaped:**

- Four route files reach straight into Postgres, which contradicts this module's
  own written rule — "A route never reaches into the DB directly"
  (`server/CLAUDE.md:18`). `src/modules/pulls/routes.ts:3` imports `drizzle-orm`
  and runs `container.db.delete(...)` / `.insert(...)` / `.select(...)` inline at
  `:255`, `:257`, `:294`; same shape in `settings/routes.ts:3`,
  `workspace/routes.ts:2`, `polling/routes.ts:3` (`:22`, `:32`, `:60`).
- Every service takes the whole composition root — `constructor(private
  container: Container)` at `agents/service.ts:54`, `reviews/service.ts:33`,
  `repos/service.ts:36`, `repo-intel/service.ts:104` — and then constructs its
  own infrastructure: `new RepoRepository(container.db)` (`repos/service.ts:37`)
  and the same at `agents/service.ts:55`, `repo-intel/service.ts:105`,
  `reviews/service.ts:34`. An application-layer file therefore depends on a
  concrete infrastructure class and on the root that wires the whole app.
- Nothing enforces any of it. There is no dependency-cruiser rule file anywhere
  in the repo, so the drift above was invisible.

The knowledge to fix this is not written down anywhere an agent will read it.
`server/CLAUDE.md` states two of the rules in prose; the rest lives in reviewers'
heads. This spec turns it into a skill plus a machine check.

`dependency-cruiser@^17.4.3` is already a `server` dependency — used
programmatically as the repo-intel depgraph adapter (`cruise` at
`src/adapters/depgraph/index.ts:17`). Its CLI ships in the same package, so the
enforcement half costs **no new dependency**.

## Goal

An agent asked to add or change backend code can answer, without reading the
whole server: which layer this file is, what it is allowed to import, where the
port goes, where the adapter goes, and who is allowed to construct it — and
`pnpm arch:check` fails if the answer is wrong.

## Non-goals

- **No mass refactor.** The violations above are recorded as *fix-on-touch*: a
  change that opens `pulls/routes.ts` moves that handler's SQL into a repository;
  a change that opens a service switches that service to explicit ports. The
  skill does not ask for a migration PR, and the dependency-cruiser rules for
  already-broken paths ship as `severity: "warn"` with a documented graduation
  step to `"error"` (see *Enforcement*).
- **No entity classes, no DDD vocabulary.** Aggregates, value objects, domain
  events and a rich entity layer are exactly the over-engineering the sources
  warn about, and they buy nothing at this size. The skill's domain layer is
  pure functions plus contracts. It explicitly permits a service that is only
  orchestration.
- **No DI container library.** No `awilix`/`tsyringe`/`InversifyJS`. Palermo's
  own retrospective notes people wrongly read an IoC container as part of the
  pattern; our composition root is a hand-written class and stays one.
- **No CQRS, no mediator, no use-case-per-class.** `service.ts` holding several
  use cases is the house style and remains it.
- **No client/ coverage.** `frontend-ui-architecture` owns that side. This skill
  never mentions React.
- **No restating sibling skills.** How to write a Fastify route, a Drizzle query,
  a Postgres index or a Zod schema stays in `fastify-best-practices`,
  `drizzle-orm-patterns`, `postgresql-table-design` and `zod`. This skill only
  says which layer the result belongs in.
- **No `e2e/` or agent-runner rules.** Decided out of scope: `e2e` is a driver,
  architecturally inert.
- **No changes to `db/migrations/**` or `src/vendor/**`.** Root `CLAUDE.md`
  do-not-touch zones hold.

## Layer model

Three layers — Allegro call the three-way split *Simplified Onion* and name the
five-layer variant a step toward over-engineering. Mapped onto the repo as it
actually is:

| Ring | Lives in | May import |
|---|---|---|
| **domain (core)** | `reviewer-core/src/**` · contracts in `vendor/shared/contracts/**` | `zod`, itself. Nothing from `server/` |
| **ports** | `vendor/shared/adapters.ts` (+ per-module facade types, e.g. `modules/repo-intel/types.ts`) | domain, `zod` |
| **application** | `modules/<f>/service.ts` · `helpers.ts` · `constants.ts` | domain, ports, `platform/errors` |
| **infrastructure** | `adapters/**` · `db/**` · `modules/<f>/repository*.ts` · `platform/**` | ports (to implement them), domain, its own library |
| **driving adapter** | `modules/<f>/routes.ts` | application, contracts, Fastify |
| **composition root** | `platform/container.ts` · `modules/index.ts` · `app.ts` | everything — the only ring allowed to name concrete classes |

Palermo's tenet, kept verbatim as the skill's one-line summary: inner layers
define interfaces, outer layers implement them, all coupling points toward the
centre, and *the database is not the centre — it is external*.

`repo-intel` is the reference implementation to point at: the facade type
`RepoIntel` is a port, `RepoIntelService` implements it, features code against
the interface, and tests inject a mock through `ContainerOverrides.repoIntel`
(`platform/container.ts:114`).

## Rules the skill forces

**Direction**

1. Dependencies point inward only. A port is declared by the ring that *uses*
   it and implemented by a ring further out.
2. `reviewer-core` imports nothing from `server/`. It is the one module whose
   `package.json` proves the rule.
3. Module A never imports module B. Cross-module needs go through the
   composition root — already the house pattern for `container.agentsRepo` /
   `container.reviewRepo`, and the reason those two live there
   (`platform/container.ts:70`).

**Tool bindings**

4. `drizzle-orm` and `db/schema` are importable only from `db/**` and
   `*/repository*.ts`. Never a route, never a service, never `reviewer-core`.
   **Exception, deliberate:** a type-only import of a row type is fine anywhere
   inward. `src/db/rows.ts` exists precisely so "cross-cutting consumers can
   reference a row shape WITHOUT importing another module's data layer"
   (`src/db/rows.ts:4`) — that module is the repository's public *type* contract,
   and it is already onion-conformant. The rule targets runtime imports: `import
   * as t from '../../db/schema.js'` in a service or helper is a violation even
   when every use of `t` sits in a type position, because the emitted JS still
   loads the schema.
5. Fastify types are importable only from `routes.ts`, `app.ts` and
   `platform/**` plugins. A service never sees `request` or `reply`.
6. A route does four things: parse input with Zod, call one service method, map
   the result to a contract DTO, choose a status code. No SQL, no business
   branching, no `try/catch` that encodes a business rule.
7. A service takes the ports it needs as constructor parameters, not the whole
   `Container`, and never constructs infrastructure with `new`. The root builds
   it. *(fix-on-touch — this is the rule that most current services break.)*
8. A repository returns row types or domain values. It never returns a Drizzle
   query builder, and a partial `select` shape never escapes it untyped.
9. Transactions: the application layer owns the boundary, the repository only
   joins one. Repository methods take an optional `tx` and resolve
   `const invoker = tx ?? db`. This is the Sentry pattern, written against
   Drizzle specifically.
10. Zod parses at the boundary; inward of it, code works with parsed types.
    Contracts live in `vendor/shared/contracts/**` and are never redeclared
    inside a module.
11. Errors: services throw domain errors from `platform/errors.ts`; the route
    maps them to HTTP. No status code inward of `routes.ts`.

**Anti-pattern guards** — the criticisms of onion, turned into rules:

12. Do not add an entity class to have one. Business rules in pure helpers are
    conformant. What is *not* conformant: a business rule that moved into a
    repository or a route. (Anemic-domain critique, deliberately answered rather
    than ignored.)
13. Do not add a layer, a port or an interface with exactly one implementation
    and no test double. A port earns its place by being swapped — by a real
    second adapter or by a test.
14. Do not name a folder after the pattern. Our folders are named after
    features; the rings are a property of the file, not a directory to create.
15. A file's ring is decided by what it *does*, not by the folder it sits in. A
    pure function with no I/O is domain code even when it lives under
    `adapters/` — and when a feature imports it directly, the fix is to move the
    module inward, not to route it through the container. `adapters/**` is for
    things that talk to the outside world.

## Files

Mirrors the `frontend-ui-architecture` layout: one SKILL.md under 500 lines,
reference files exactly one level deep, README carrying sources and changelog.

| File | Loaded | Holds |
|---|---|---|
| `SKILL.md` | on trigger | the one-line dependency rule, the ring table, rules 1–15, route/service/repository anatomy with a conformant example, the transaction pattern, review checklist |
| `reference/layers.md` | on demand | full catalogue: every file kind → its ring → what it may import; ports vs adapters; primary (driving) vs secondary (driven) ports; where a new port goes |
| `reference/enforcement.md` | on demand | the complete `.dependency-cruiser.json` to copy, `pnpm arch:check`, how to add a rule, the `warn`→`error` graduation list, the tsconfig-`paths` resolution caveat |
| `reference/tools.md` | on demand | per tool: Fastify (route as driving adapter, plugin encapsulation as a boundary, no business logic in hooks), Drizzle (the repository boundary, `tx` propagation, row→DTO mapping), Zod (parse at the edge, contracts placement), Vitest (one test strategy per ring), the hand-written `Container` (composition root, constructor injection over service locator) |
| `reference/devdigest.md` | on demand | the ring table mapped onto real paths, `repo-intel` as the reference module, the fix-on-touch violation table, off-limits zones |
| `README.md` | never (human) | file table, boundary with sibling skills, sources with links, design notes, changelog, maintaining |

Frontmatter follows the sibling: `name`, third-person `description` ending in
trigger terms, `metadata.version` / `updated` / `tags`.

**Trigger terms** for the description: onion architecture, clean architecture,
hexagonal, ports and adapters, dependency rule, dependency inversion, layer,
domain layer, application layer, infrastructure, repository pattern, service
layer, DI container, composition root, where does this backend code go, new
module, new adapter, new port, transaction boundary, unit of work.

## Testing strategy per ring

Stated in the skill because it is a placement decision, not a how-to (how to
write the test stays in `TESTING.md`):

| Ring | Test shape | Mocks |
|---|---|---|
| domain (`reviewer-core`) | plain unit test, no setup | none — if it needs a mock, it is not domain |
| application (`service.ts`) | unit test with fake ports via `ContainerOverrides` | ports only |
| infrastructure (`adapters/**`, `repository*.ts`) | `*.it.test.ts`, real Postgres via testcontainers | none |
| driving adapter (`routes.ts`) | route smoke test | the service |

This lines up with the existing filename split: `*.it.test.ts` boots real
Postgres, everything else is hermetic (`server/CLAUDE.md:29`).

## Enforcement

`server/.dependency-cruiser.json` plus `"arch:check": "depcruise src --config
.dependency-cruiser.json"` in `server/package.json`. Rules, all using the
documented `from.path` + `to.path`/`pathNot` form:

| Rule | Forbids | Severity at ship |
|---|---|---|
| `core-not-to-server` | `reviewer-core/**` → `server/src/**`, except `src/vendor/shared/**` (the contracts ring) | error |
| `service-not-to-orm` | `modules/*/{service,helpers}.ts` → `db/schema`, `drizzle-orm`, with `"dependencyTypesNot": ["type-only"]` so row types stay legal | error — holds one file: `repos/helpers.ts:2` |
| `routes-not-to-db` | `modules/*/routes.ts` → `drizzle-orm`, `db/schema*` | **warn** → error after the four known files are fixed |
| `service-not-to-fastify` | `modules/*/service.ts` → `fastify` | error |
| `service-not-to-composition-root` | `modules/*/service.ts` → `platform/container` | **warn** → error (rule 7; all five services hold it — `repos`, `reviews`, `agents`, `repo-intel`, `skills`) |
| `no-inter-module` | `modules/A/**` → `modules/B/**` (the documented `$1` back-reference form), `_shared` excluded | **warn** → error after two files are fixed: `pulls/routes.ts:10` (`../reviews/helpers.js`) and `repos/service.ts:14` (`../repo-intel/constants.js`) |
| `only-root-constructs-adapters` | anything but `platform/container.ts` → `adapters/**` | **warn** → error |
| `domain-not-to-infra` | `vendor/shared/**` → `adapters/**`, `db/**`, `platform/**` | error |

Every `warn` carries a `comment` naming the exact files that hold it back, so
the graduation step is a grep, not an investigation. `arch:check` is not wired
into `pnpm test` in this spec — that is a separate CI decision.

**What holds `only-root-constructs-adapters` open, and the misplacement it
exposes.** Eight edges across five files: `repo-intel/service.ts` (×2),
`repo-intel/pipeline/full.ts` (×2), `pipeline/incremental.ts` (×2),
`pipeline/repo-map.ts`, `reviews/diff-loader.ts`. Seven of the eight pull a *pure
function* — `codeindex/extract`, `astgrep/index`, `git/diff-parser` — not a
stateful client. Those three modules are domain code filed under `adapters/`, so
the honest fix is to move the module inward, not to thread it through the
container; that is rule 15, and without it rule 13 ("no port without a second
implementation") and this rule contradict each other on exactly these files. The
eighth is different: `pipeline/repo-map.ts → adapters/tokenizer/index.ts` is a
genuine stateful adapter that already has a `Container` getter and a
`ContainerOverrides` slot (`platform/container.ts:129`), so that one really should
be injected. The skill must distinguish the two cases, not lump them.

**The rule set above is not a guess — it was run.** The full eight-rule config
against `server/src` reports 20 violations (1 error, 19 warnings) over 153
modules / 479 dependencies, and `depcruise` exits 1 on the error and 0 when only
`warn`s match, so `arch:check` is CI-usable as-is. Per rule: 1 ×
`service-not-to-orm` (`repos/helpers.ts → db/schema.ts`), 5 ×
`service-not-to-composition-root`, 4 × `routes-not-to-db`, 8 ×
`only-root-constructs-adapters`, 2 × `no-inter-module` (the `$1` back-reference
form works). `core-not-to-server`, `domain-not-to-infra` and
`service-not-to-fastify` report zero — and each was proved live by injecting a
violation and watching it fire, because a zero-violation rule that has never
fired is indistinguishable from a rule that cannot.

Two corrections the probing forced, both of which would otherwise have shipped a
dead rule:

- **`core-not-to-server` needs `"pathNot": "^src/vendor/shared/"`.** Six
  `reviewer-core` files import `@devdigest/shared`, and
  `reviewer-core/tsconfig.json` aliases that to
  `../server/src/vendor/shared/index.ts` — so on disk the domain core reads a
  path inside `server/`. That is still conformant (contracts are the innermost
  ring; they are merely physically nested because `vendor/shared` is a mirror
  rather than its own package), but without the exception the rule reports six
  false positives and gets deleted.
- **`src/vendor/` must not be in `exclude`.** Excluded modules are not analysed,
  and `domain-not-to-infra` reads *from* `src/vendor/shared/`. With vendor
  excluded the cruise sees 141 modules and that rule can never match; with it
  included, 153.

**Caveat to document:** cross-package imports resolve through tsconfig `paths`
(`@devdigest/shared`, `@devdigest/reviewer-core` →
`server/tsconfig.json`), not `node_modules`. dependency-cruiser needs
`options.tsConfig` pointed at that file or every aliased import reads as
unresolvable.

## Acceptance criteria

1. `.claude/skills/onion-architecture/` contains the six files above; SKILL.md is
   under 500 lines and every reference link resolves.
2. SKILL.md never explains how to write a Fastify route, a Drizzle query, a
   Postgres schema or a Zod schema — it only places them. Checked by diffing
   against the four sibling SKILL.md files.
3. Every rule in the skill is stated as a decidable check, not advice: a reviewer
   can answer yes/no from the file alone.
4. `reference/devdigest.md` lists each known violation with its real path and
   line, and the fix-on-touch instruction for it.
5. `cd server && pnpm arch:check` runs, reports the known `warn`s, and exits 0.
   Introducing `import { eq } from 'drizzle-orm'` into a `service.ts` makes it
   exit non-zero.
6. `README.md` lists every source as a markdown link, split into read-in-full and
   corroborating, each with what it was used for.
7. Root `CLAUDE.md` gains one line under *Read when* pointing backend
   architecture questions at the skill, and the do-not-touch note distinguishes
   course-managed skills (those in `skills-lock.json`) from ones authored here.

## Sources

### Read in full

| # | Source | Used for |
|---|---|---|
| 1 | [Palermo — The Onion Architecture, part 1](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/) | the four tenets; inward-only coupling; inner layers define interfaces; "the database is not the center, it is external" |
| 2 | [Palermo — Onion Architecture part 4, after four years](https://jeffreypalermo.com/2013/08/onion-architecture-part-4-after-four-years/) | the tenets survive without DDD/CQRS/IoC container; the original example was too complex — basis for the no-DI-library non-goal |
| 3 | [Cockburn — Hexagonal Architecture](https://alistair.cockburn.us/hexagonal-architecture/) | port = "a purposeful conversation" defined by an API; adapter converts technology signals; primary (driving) vs secondary (driven) ports; test harness replaces the adapter |
| 4 | [Stemmler — Clean Node.js Architecture](https://khalilstemmler.com/articles/enterprise-typescript-nodejs/clean-nodejs-architecture/) | policy vs detail; the framework is a detail and belongs to infrastructure; port/adapter as interface + implementations |
| 5 | [Allegro — Onion Architecture](https://blog.allegro.tech/2023/02/onion-architecture.html) | the three-layer "Simplified Onion" and the over-engineering warning; build-tool enforcement beats naming convention; when onion is the wrong choice (throughput-oriented services) |
| 6 | [Sentry — Atomic Repositories in Clean Architecture and TypeScript](https://blog.sentry.io/atomic-repositories-in-clean-architecture-and-typescript/) | the unit-of-work rule (rule 9): an ORM-free `ITransaction` type in the application layer, optional `tx` down to repositories, `const invoker = tx ?? db`, savepoints — written against Drizzle |
| 7 | [dependency-cruiser — rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md) | `from.path` + `to.path`/`pathNot`; the `not-to-infra` layered example; the `$1` back-reference form behind `no-inter-module` |
| 8 | [Fastify — The hitchhiker's guide to plugins](https://fastify.dev/docs/latest/Guides/Plugins-Guide/) | `register` creates a new context — encapsulation as a real boundary, and why the plugin tree is an infrastructure concern |
| 9 | [Fowler — PresentationDomainDataLayering](https://martinfowler.com/bliki/PresentationDomainDataLayering.html) | modularise by domain first and layer inside it — the reason our rings are a property of the file, not folders to create (rule 14) |
| 10 | [Anthropic — Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) | how the skill itself is structured: description with trigger terms, progressive disclosure one level deep, one default per decision |

### Consulted for corroboration

| # | Source | Used for |
|---|---|---|
| 11 | [NDepend — Onion Architecture: Going Beyond Layers](https://blog.ndepend.com/onion-architecture-layers/) | what onion adds over plain layering |
| 12 | [Stemmler — The Dependency Rule](https://khalilstemmler.com/wiki/dependency-rule/) | the rule in one sentence, for the SKILL.md opener |
| 13 | [Bogard — Vertical Slice Architecture](https://www.jimmybogard.com/vertical-slice-architecture/) | why our per-feature modules and the rings are complementary, not rival |
| 14 | [Ozkaya — Vertical Slice Architecture vs Clean Architecture](https://mehmetozkaya.medium.com/vertical-slice-architecture-and-comparison-with-clean-architecture-76f813e3dab6) | the modular-monolith framing: each module may carry its own rings |
| 15 | [Hickey — Clean Architecture Disadvantages](https://www.jamesmichaelhickey.com/clean-architecture/) | the cost side, behind non-goals |
| 16 | [Anemic domain model](https://en.wikipedia.org/wiki/Anemic_domain_model) | the critique rule 12 answers |
| 17 | [Atomic Object — Dependency Cruiser: Restrict Imports in JavaScript](https://spin.atomicobject.com/dependency-cruiser-imports/) | forbid-list style as guardrails rather than a whitelist |
| 18 | [Repository Pattern with Drizzle ORM](https://medium.com/@vimulatus/repository-pattern-in-nest-js-with-drizzle-orm-e848aa75ecae) | keeping the Drizzle types behind the repository interface |
| 19 | [Saad Hasan — Ports and Adapters explained with two real codebases](https://saadh393.github.io/blog/adapter-port-architecture-two-cases) | "import from ports, not adapters" as the one-line reviewer test |

### Repo-internal sources

Facts in `reference/devdigest.md` come from the code, not the web:
`server/CLAUDE.md`, `server/INSIGHTS.md`, `server/tsconfig.json` (path aliases),
`server/src/platform/container.ts`, `server/src/vendor/shared/adapters.ts`,
`reviewer-core/package.json`, and the four route files and four services cited
under *Why*.
