# The rings in this repo

How [../SKILL.md](../SKILL.md) maps onto `server/` and `reviewer-core/`. Every
path and line below was checked against the working tree; if one has moved, fix
the citation rather than trusting it.

## Contents

- [The rings, mapped](#the-rings-mapped)
- [Already conformant](#already-conformant)
- [The reference module: `repo-intel`](#the-reference-module-repo-intel)
- [Known violations — fix on touch](#known-violations--fix-on-touch)
- [Not violations, though they look like it](#not-violations-though-they-look-like-it)
- [Incoming](#incoming)
- [Off limits](#off-limits)

## The rings, mapped

```
reviewer-core/src/**              domain (core) — pure, no I/O
server/src/vendor/shared/         ports + contracts
server/src/modules/<f>/
  routes.ts                       driving adapter
  service.ts helpers.ts constants.ts   application
  repository.ts                   infrastructure
  types.ts                        ports (cross-module facade)
server/src/adapters/**            infrastructure (external world)
server/src/db/**                  infrastructure (schema, rows, migrations)
server/src/platform/**            infrastructure (config, jobs, SSE, errors)
server/src/platform/container.ts  composition root
server/src/modules/index.ts       composition root (one line per module)
```

`server/CLAUDE.md:18` already states the module half of this: "Same anatomy in
every module: `routes → service → repository`. A route never reaches into the DB
directly." This skill is the long form of that sentence, plus the rings above it.

## Already conformant

Four things are worth knowing before you assume the codebase needs fixing.

**`reviewer-core` is a genuine domain core.** Its `package.json` describes itself
as "pure logic (prompt assembly, citation grounding, structured output, reduce,
reviewPullRequest). No DB/GitHub/FS; the only side effect is an injected
`LLMProvider`." Two runtime dependencies: `openai` and `zod`.

**Ports are declared inward and implemented outward.**
`src/vendor/shared/adapters.ts:10` says it plainly: "Adapter interfaces. ALL
external calls go behind these interfaces." The implementations live in
`src/adapters/**`.

**`Container` is a real composition root**, not a bag of globals.
`src/platform/container.ts:56` opens the class, `:80` takes
`(config, db, overrides)`, and the `ContainerOverrides` interface is what lets a
test swap any port. `:70` explains why two modules' repositories are constructed
here rather than reached into: so a consuming module uses `container.agentsRepo`
instead of importing another module's folder.

**`src/db/rows.ts` is a deliberate type contract.** `:4` — "Shared row types
inferred from the Drizzle schema" — placed next to the schema so cross-cutting
consumers can name a row shape without importing another module's data layer.
Type-only imports of it are conformant anywhere inward. See rule 4.

## The reference module: `repo-intel`

When someone asks what a conformant module looks like, point here.

- `src/modules/repo-intel/types.ts:137` declares `export interface RepoIntel` — a
  facade **port** over our own code.
- `RepoIntelService` implements it.
- `Container` resolves it through a lazy getter, and `ContainerOverrides.repoIntel`
  lets a test inject a mock.
- Features code against the interface, so they never import repo-intel's folder.

That is the full shape: port declared inward, implementation outward, wiring in
the composition root, test double for free.

## Known violations — fix on touch

`pnpm arch:check` reports these as documented `warn`s: **20 violations, 0
errors**. None of them blocks a build. Fix the one in the file you are already
editing; do not open a sweep.

| What | Where | Fix when you touch it | Rule |
|---|---|---|---|
| Route runs raw SQL | `modules/pulls/routes.ts:3` (imports `drizzle-orm`), with statements at `:206`, `:208`, `:218`, `:220` | move those statements into `pulls`' repository; the route calls one service method | `routes-not-to-db` |
| Route runs raw SQL | `modules/polling/routes.ts:3` | same | `routes-not-to-db` |
| Route runs raw SQL | `modules/workspace/routes.ts:2` | same | `routes-not-to-db` |
| Route runs raw SQL | `modules/settings/routes.ts:3` | same | `routes-not-to-db` |
| Service takes the whole `Container` and builds its own repository | `modules/repos/service.ts:36` + `:37` | explicit port parameters; `Container` constructs | `service-not-to-composition-root` |
| same | `modules/reviews/service.ts:33` + `:34` | same | `service-not-to-composition-root` |
| same | `modules/agents/service.ts:54` + `:55` | same | `service-not-to-composition-root` |
| same | `modules/repo-intel/service.ts:104` + `:105` | same | `service-not-to-composition-root` |
| Cross-module import | `modules/repos/service.ts:14` imports `../repo-intel/constants.js` | move the shared job-kind constant somewhere both may read, or pass it in as a parameter | `no-inter-module` |
| Feature imports a pure function filed under `adapters/` — 7 edges across 5 files: `repo-intel/service.ts` (`codeindex/extract`, `astgrep/index`), `repo-intel/pipeline/full.ts` (both), `repo-intel/pipeline/incremental.ts` (both), `reviews/diff-loader.ts` (`git/diff-parser`) | | **rule 15**: these three modules perform no I/O and hold no client, so they are domain code misfiled as infrastructure. Move the module inward. Do **not** thread them through the container — that would create a port with one implementation and no test double, which rule 13 forbids | `only-root-constructs-adapters` |

Note the last row is homogeneous on purpose: every remaining hit is a pure
function, so one kind of fix clears the whole rule.

## Not violations, though they look like it

Four cases that trip people up. None is a bug.

**A type-only row import from `db/rows.ts`.** Rule 4's stated exception. That
module exists precisely so a service can name a row shape without depending on a
data layer.

**`Container` importing concrete adapters and two modules' repositories.** That
is what a composition root does — it is the one ring allowed to know both sides.
`container.ts:70` documents why those two repositories live there.

**`_shared` imported by every module.** `no-inter-module` exempts it explicitly.
It is a shared leaf, not a peer feature.

**`reviewer-core` importing `@devdigest/shared`.** Six files do it —
`grounding.ts`, `prompt.ts`, `output/to-review.ts`, `review/reduce.ts`,
`review/run.ts`, `llm/openrouter.ts` — and `reviewer-core/tsconfig.json` aliases
that specifier to `../server/src/vendor/shared/index.ts`. So on disk the domain
core reads a file inside `server/`. It is still conformant: those are
**contracts**, the innermost ring, which merely happen to be physically nested in
the server module because `vendor/shared` is a mirror rather than its own
package. This is why `core-not-to-server` carries
`"pathNot": "^src/vendor/shared/"`. The nesting is a wart, not a licence — any
*other* `reviewer-core → server/src/**` import is an error, and the rule will say
so.

**A port declared next to its implementation.**
`src/adapters/tokenizer/index.ts` holds the `Tokenizer` interface at `:16` and
`TiktokenTokenizer` at `:25`. Strictly the port belongs in the ports ring, and
`repo-intel/pipeline/repo-map.ts:12` importing `import type { Tokenizer }` from
there looks like an `only-root-constructs-adapters` violation. It is not: a type
import constructs nothing, and depending on a port is the rule working rather
than failing. That is why the rule excludes `type-only`. Moving these interfaces
into `vendor/shared/adapters.ts` would be tidier and is not urgent.

## Incoming

The `agent-skills` feature (`specs/agent-skills.md`) is being implemented on
`feat/agent-skills` and adds a `modules/skills/` module. When it merges, expect
two new `warn`s:

- `service-not-to-composition-root` gains `modules/skills/service.ts`, repeating
  the existing `Container` pattern;
- `no-inter-module` gains `pulls/routes.ts → reviews/helpers.ts`, an import that
  does not exist on `origin/main`.

The second is fresh drift rather than inherited debt — the kind of thing this rule
set exists to catch at review time. New files get no fix-on-touch grandfathering:
a module landing after this skill should be conformant from its first commit.

## Off limits

- `server/src/db/migrations/**` — add a new migration, never edit an applied one,
  and generate it with `pnpm db:generate` rather than writing SQL by hand.
- `*/src/vendor/**` — mirrored copies. The server copy is a **superset** of the
  client's, so a contract change on one side does not appear on the other.
- Skills listed in `skills-lock.json` — course-managed. This skill is not one of
  them.
