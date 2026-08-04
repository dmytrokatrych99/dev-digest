# Onion Architecture skill Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship an agent skill that tells a backend contributor which of three rings a file belongs to and what it may import, plus a dependency-cruiser rule set that fails the build when the answer is ignored.

**Architecture:** Two halves that verify each other. The *mechanical* half is `server/.dependency-cruiser.json` + a `pnpm arch:check` script — eight rules, already probed against `server/src`, reporting exactly seven known violations. The *documentary* half is `.claude/skills/onion-architecture/` — a SKILL.md under 500 lines plus four reference files one level deep, laid out exactly like the existing `frontend-ui-architecture` sibling. Neither half restates the four sibling skills (`fastify-best-practices`, `drizzle-orm-patterns`, `postgresql-table-design`, `zod`): this skill only places code, it never teaches an API. Known violations ship as `warn` with the holding files named, so graduating a rule to `error` is a grep.

**Tech Stack:** Markdown (agent skill format: YAML frontmatter + progressive disclosure) · dependency-cruiser 17.4.3 (already a `server` dependency) · Node 22 · pnpm 10

**Spec:** `specs/onion-architecture-skill.md` — read it before Task 1. Every rule, source link and severity below traces to it.

## Global Constraints

- **No new dependencies, in any module.** `dependency-cruiser@^17.4.3` is already in `server/package.json` (used programmatically as the repo-intel depgraph adapter at `src/adapters/depgraph/index.ts:17`); its `depcruise` CLI ships in the same package and is present at `server/node_modules/.bin/depcruise`.
- **This is not a pnpm workspace.** Each module has its own `package.json` and lockfile. Run every command from inside the module directory shown in the step.
- **`.claude/skills/**` is course-managed only for skills listed in `skills-lock.json`.** `onion-architecture` is authored here and is not in that file, so it is ours to edit. Do not add it to `skills-lock.json`.
- **SKILL.md stays under 500 lines**, and reference files stay exactly one level deep — no `reference/x.md → reference/y.md` chains. This matches the `frontend-ui-architecture` sibling and Anthropic's authoring guidance.
- **Never restate a sibling skill.** SKILL.md and its references must not explain how to write a Fastify route/hook/plugin, a Drizzle query or migration, a Postgres index, or a Zod schema. They say only which ring the result belongs to. `fastify-best-practices`, `drizzle-orm-patterns`, `postgresql-table-design` and `zod` own the how.
- **Every `path:line` citation must be verified against the working tree before it is written.** Use `sed -n '<line>p' <file>` and paste what is actually there. A stale line number in `reference/devdigest.md` is a plan failure.
- **Fix-on-touch, never a mass refactor.** No task may rewrite a route, a service or a repository beyond the single one-line type-import fix in Task 2.
- **Do-not-touch zones hold:** no changes under `server/src/db/migrations/**` or `*/src/vendor/**`.
- **Work in the isolated worktree, not the main checkout.** This plan executes in `.claude/worktrees/onion-architecture` on branch `worktree-onion-architecture`, based on `origin/main`. The main checkout is on `feat/agent-skills`, where another agent implements `specs/agent-skills.md` concurrently — that is why this branch exists and why its baseline differs from that one. Two habits carry over regardless, because this branch will eventually merge into a shared history: stage only the exact paths a task names (never `git add -A`, never `git commit -a`), and never `git checkout`/`git restore` a file to undo your own temporary edit — copy it aside and restore from the copy.
- **The worktree has its own `node_modules`.** It is not shared with the main checkout. Already installed: `cd server && pnpm install`, `cd reviewer-core && npm ci` (reviewer-core uses npm, per the root `CLAUDE.md`). If `depcruise` is missing, that install is why.
- **A fresh worktree needs `server/pnpm-workspace.yaml` filled in before any `pnpm <script>` works.** pnpm 11 writes it during install with literal `set this to true or false` placeholders, and until they are real booleans *every* `pnpm run` — `arch:check`, `typecheck`, `test` — dies in the pre-run deps check with `ERR_PNPM_IGNORED_BUILDS`, before the script itself is reached. The file is gitignored (local only), so a worktree never inherits it. Fix by copying the main checkout's version: `allowBuilds: {cpu-features, esbuild, protobufjs, ssh2}` all `true`. Symptom to recognise: the failure mentions `pnpm install` and `runDepsStatusCheck`, never your script.
- **Never anchor an npm-package path with `^` in a dependency-cruiser rule.** With `node-linker=hoisted` a package resolves to `node_modules/<pkg>/`, but otherwise to `node_modules/.pnpm/<pkg>@<ver>/node_modules/<pkg>/`. An anchored `^node_modules/drizzle-orm` matches the first layout and silently matches nothing in the second — the rule passes and looks healthy. Match `node_modules/drizzle-orm/` unanchored instead. This bug shipped in the first draft of this plan and was caught only by the Step 5 fire-test.
- **`description` frontmatter is third-person and ends with trigger terms**, matching the sibling's style. The trigger-term list is fixed in Task 3 and must not be trimmed.
- **Three layers, never five.** The skill ships domain / application / infrastructure (plus the driving-adapter and composition-root roles). Adding a fourth or fifth ring contradicts the spec.

---

## File Structure

**New — enforcement**

| File | Responsibility |
|---|---|
| `server/.dependency-cruiser.json` | The eight layer rules and the `options` block (tsConfig, excludes) |

**New — skill**

| File | Responsibility |
|---|---|
| `.claude/skills/onion-architecture/SKILL.md` | Always-loaded core: dependency rule, ring table, rules 1–15, module anatomy, transaction pattern, review checklist |
| `.claude/skills/onion-architecture/reference/layers.md` | Full placement catalogue: every file kind → ring → allowed imports; ports vs adapters; where a new port goes |
| `.claude/skills/onion-architecture/reference/tools.md` | Per-tool ring rules: Fastify, Drizzle, Zod, Vitest, the hand-written `Container` |
| `.claude/skills/onion-architecture/reference/enforcement.md` | The shipped config explained rule by rule, `arch:check`, the `warn`→`error` graduation list, the tsconfig-`paths` caveat |
| `.claude/skills/onion-architecture/reference/devdigest.md` | Ring table mapped to real paths, `repo-intel` as reference module, the verified violation table with fix-on-touch instructions |
| `.claude/skills/onion-architecture/README.md` | Human-facing: file table, sibling boundary, sources with links, design notes, changelog, maintaining |

**Modified**

| File | Responsibility after the change |
|---|---|
| `server/package.json` | Gains `"arch:check": "depcruise src --config .dependency-cruiser.json"` |
| `server/src/modules/repos/helpers.ts:2` | Imports `RepoRow` as a type instead of the whole Drizzle schema as a value |
| `CLAUDE.md` | *Read when* points backend architecture questions at the skill; the do-not-touch note distinguishes course-managed skills from ones authored here |

---

### Task 1: The dependency-cruiser rule set

The mechanical half, first — so every documentary claim in Tasks 3–8 can be checked against a running command instead of an opinion.

**Files:**
- Create: `server/.dependency-cruiser.json`
- Modify: `server/package.json` (scripts block)

**Interfaces:**
- Consumes: nothing.
- Produces: `cd server && pnpm arch:check` — exits 1 when any `error`-severity rule matches, 0 when only `warn`s match. Rule names later tasks cite verbatim: `core-not-to-server`, `service-not-to-orm`, `service-not-to-fastify`, `service-not-to-composition-root`, `routes-not-to-db`, `no-inter-module`, `only-root-constructs-adapters`, `domain-not-to-infra`.

- [ ] **Step 1: Confirm the CLI is present before writing anything**

```bash
cd server && ./node_modules/.bin/depcruise --version
```

Expected: `17.4.3`. If this fails, stop — the no-new-dependencies constraint is broken and the plan needs revisiting.

- [ ] **Step 2: Write the config**

Create `server/.dependency-cruiser.json`. Note `dependencyTypesNot: ["type-only"]` on `service-not-to-orm`: `src/db/rows.ts` is the repository's public *type* contract by design (`src/db/rows.ts:4` says so), so type-only row imports are legal inward; runtime schema imports are not.

```json
{
  "forbidden": [
    {
      "name": "core-not-to-server",
      "comment": "reviewer-core is the domain core: it imports nothing from the server ring EXCEPT the contracts in src/vendor/shared, which are the innermost ring that merely happens to live inside server/ (reviewer-core/tsconfig.json aliases @devdigest/shared to ../server/src/vendor/shared/index.ts). Six reviewer-core files rely on that alias. Rule 2.",
      "severity": "error",
      "from": { "path": "^\\.\\./reviewer-core/src/" },
      "to": { "path": "^src/", "pathNot": "^src/vendor/shared/" }
    },
    {
      "name": "domain-not-to-infra",
      "comment": "Ports and contracts must not reach outward into adapters, the DB or platform. Rule 1.",
      "severity": "error",
      "from": { "path": "^src/vendor/shared/" },
      "to": { "path": "^(src/adapters/|src/db/|src/platform/|src/modules/)" }
    },
    {
      "name": "service-not-to-orm",
      "comment": "Application layer must not load the ORM or the schema at runtime. Type-only row imports from src/db/rows.ts stay legal — that module is the repository's public type contract. Rule 4.",
      "severity": "error",
      "from": { "path": "^src/modules/[^/]+/(service|helpers)\\.ts$" },
      "to": {
        "path": "^(src/db/schema|node_modules/drizzle-orm)",
        "dependencyTypesNot": ["type-only"]
      }
    },
    {
      "name": "service-not-to-fastify",
      "comment": "A service never sees request or reply. Fastify is a detail of the driving adapter. Rule 5.",
      "severity": "error",
      "from": { "path": "^src/modules/[^/]+/(service|helpers)\\.ts$" },
      "to": { "path": "^node_modules/fastify" }
    },
    {
      "name": "routes-not-to-db",
      "comment": "A route parses, delegates, maps and picks a status code. No SQL. Rule 6. WARN until these four are fixed: modules/pulls/routes.ts, modules/settings/routes.ts, modules/workspace/routes.ts, modules/polling/routes.ts.",
      "severity": "warn",
      "from": { "path": "^src/modules/[^/]+/routes\\.ts$" },
      "to": { "path": "^(src/db/schema|node_modules/drizzle-orm)" }
    },
    {
      "name": "service-not-to-composition-root",
      "comment": "A service takes the ports it needs, not the whole Container. Rule 7. WARN until these four are fixed: modules/{repos,reviews,agents,repo-intel}/service.ts.",
      "severity": "warn",
      "from": { "path": "^src/modules/[^/]+/service\\.ts$" },
      "to": { "path": "^src/platform/container\\.ts$" }
    },
    {
      "name": "no-inter-module",
      "comment": "Module A must not import module B; cross-module needs go through the composition root. _shared is exempt. Rule 3. WARN until these two are fixed: pulls/routes.ts:10 (../reviews/helpers.js), repos/service.ts:14 (../repo-intel/constants.js).",
      "severity": "warn",
      "from": {
        "path": "^src/modules/([^/]+)/",
        "pathNot": "^src/modules/_shared/"
      },
      "to": {
        "path": "^src/modules/([^/]+)/",
        "pathNot": "^src/modules/(_shared|$1)/"
      }
    },
    {
      "name": "only-root-constructs-adapters",
      "comment": "The composition root is the only ring that names concrete adapters. Rule 15: where the import is a PURE function (codeindex/extract, astgrep, git/diff-parser), the fix is to move that module inward, not to thread it through the container. WARN until repo-intel/{service,pipeline/*} and reviews/diff-loader.ts are resolved.",
      "severity": "warn",
      "from": {
        "path": "^src/",
        "pathNot": "^(src/platform/container\\.ts|src/adapters/)"
      },
      "to": { "path": "^src/adapters/" }
    }
  ],
  "options": {
    "doNotFollow": { "path": "node_modules" },
    "tsConfig": { "fileName": "tsconfig.json" },
    "tsPreCompilationDeps": true,
    "exclude": { "path": "^clones/" }
  }
}
```

**Do not add `src/vendor/` to `exclude`.** It is tempting, because vendor is a
mirrored do-not-touch copy — but excluded modules are not analysed, and
`domain-not-to-infra` reads *from* `src/vendor/shared/`. Excluding vendor turns
that rule into a rule that can never fire. Verified: with vendor excluded the
cruise sees 141 modules, with it included 153.

- [ ] **Step 3: Add the script**

In `server/package.json`, add to `"scripts"` after `"typecheck"`:

```json
    "arch:check": "depcruise src --config .dependency-cruiser.json",
```

- [ ] **Step 4: Run it and confirm the violation set is exactly the expected one**

```bash
cd server && pnpm arch:check; echo "EXIT=$?"
```

Expected: `EXIT=1`, and a per-rule breakdown matching this. Get the breakdown with:

```bash
cd server && pnpm arch:check 2>&1 | grep -E "^\s+(error|warn)" | awk '{print $2}' | sed 's/:$//' | sort | uniq -c
```

Baseline measured on this branch (`worktree-onion-architecture`, based on `origin/main`) — 21 violations (1 error, 20 warnings), 149 modules, 462 dependencies cruised. Task 2 then clears the single error, leaving 20 warnings and exit 0:

| Rule | Count | Files |
|---|---|---|
| `service-not-to-orm` | 1 error | `repos/helpers.ts → db/schema.ts` |
| `service-not-to-composition-root` | 4 warn | `{repos,reviews,agents,repo-intel}/service.ts` |
| `routes-not-to-db` | 8 warn | 4 files — `{workspace,settings,pulls,polling}/routes.ts` — each producing two edges, one to `db/schema.ts` and one to `drizzle-orm` |
| `only-root-constructs-adapters` | 7 warn | `repo-intel/service.ts` (×2), `repo-intel/pipeline/{full,incremental}.ts` (×2 each), `reviews/diff-loader.ts` — all runtime imports of pure functions. `pipeline/repo-map.ts` is **not** here: its `import type { Tokenizer }` is a type-only port import, excluded by `dependencyTypesNot` |
| `no-inter-module` | 1 warn | `repos/service.ts → repo-intel/constants.ts` |
| `core-not-to-server` · `domain-not-to-infra` · `service-not-to-fastify` | 0 | already conformant — each proved live by the fire-test in Step 5 |

**The counts drift; the rule names must not.** Judge the output by rule name, not by number: a new *file* under an existing `warn` is expected, a new *rule name* or any new `error` is not. If a rule reports something structurally unlike the rows above, it is too broad — narrow its `from.path`. Never silence it by deleting the rule.

The drift is not hypothetical. The same eight rules were also run against `feat/agent-skills`, which carries the in-flight agent-skills feature, and reported **20** violations instead of 18 — two more, both introduced by that feature:

- `service-not-to-composition-root` gains `modules/skills/service.ts` — the new module repeats the existing `constructor(private container: Container)` pattern, which is expected and is exactly what fix-on-touch covers.
- `no-inter-module` gains `pulls/routes.ts → reviews/helpers.ts`, an import that **does not exist on `origin/main`**. This one is fresh drift: a route in one module reaching into another module's helpers, added while the rule did not yet exist to catch it.

That second one is the argument for this whole task in one line — the rule set catches new violations, not just historical ones. When this branch merges after agent-skills, expect the baseline to become the 20-violation set; that is the correct outcome, not a regression.

- [ ] **Step 5: Prove the three zero-violation rules are actually live**

A rule with no baseline violations and no fire-test is indistinguishable from a rule that can never match. So inject one violation per rule and confirm each is caught.

**Never use `git checkout` to undo the injection.** One of the three files is under `src/vendor/**`, a do-not-touch zone, and `git checkout` on a path is indiscriminate: it discards every uncommitted change to that file, not just the line you appended. Back up byte-for-byte and restore from the backup instead, so the undo cannot touch anything but the injected line:

```bash
cd server
B=$(mktemp -d)
for f in src/modules/agents/service.ts src/vendor/shared/adapters.ts ../reviewer-core/src/index.ts; do
  cp "$f" "$B/$(basename "$f").bak"
done

probe() { # $1 = file, $2 = line to append, $3 = rule name to grep
  printf '\n%s\n' "$2" >> "$1"
  pnpm arch:check 2>&1 | grep -c "$3" || echo "0 — RULE IS DEAD, do not proceed"
  cp "$B/$(basename "$1").bak" "$1"
}

probe src/modules/agents/service.ts "import { eq } from 'drizzle-orm'; void eq;" "service-not-to-orm.*agents/service"
probe src/modules/agents/service.ts "import type { FastifyRequest } from 'fastify'; export type _X = FastifyRequest;" "service-not-to-fastify"
probe ../reviewer-core/src/index.ts "import '../../server/src/platform/errors.js';" "core-not-to-server.*reviewer-core/src/index"
probe src/vendor/shared/adapters.ts "import '../../platform/errors.js';" "domain-not-to-infra"
```

Expected: each call prints `hits=1` or more. A `hits=0` means that rule can never fire — stop and fix the rule before continuing, because shipping it would give false confidence. This is not a theoretical check: `service-not-to-orm` returned `hits=0` on the first run here, because its package path was anchored with `^` and this worktree resolves `drizzle-orm` under `node_modules/.pnpm/`. See the last global constraint.

- [ ] **Step 6: Confirm the three probe files are byte-identical to before**

```bash
cd server
for f in src/modules/agents/service.ts src/vendor/shared/adapters.ts ../reviewer-core/src/index.ts; do
  cmp -s "$f" "$B/$(basename "$f").bak" && echo "OK $f" || echo "DIFFERS $f"
done
rm -rf "$B"
```

Expected: three `OK` lines. `src/vendor/**` is a do-not-touch zone, so verify this before committing. If any line says `DIFFERS`, restore from `$B` before doing anything else.

- [ ] **Step 7: Commit — explicit paths only**

Stage exactly the files the task names. Never `git add -A` or `git commit -a` in this plan.

```bash
git add server/.dependency-cruiser.json server/package.json
git commit -m "feat(server): enforce onion layer boundaries with dependency-cruiser

Eight rules over src/. Known violations ship as warn with the holding
files named in each comment, so graduating one to error is a grep.
Adds no dependency: dependency-cruiser is already here as the
repo-intel depgraph adapter and its CLI ships in the same package."
```

---

### Task 2: Make the error lane green

One type-only import. This is the whole fix-on-touch policy demonstrated once, and it takes `arch:check` to exit 0 so CI can adopt it later without a red baseline.

**Files:**
- Modify: `server/src/modules/repos/helpers.ts:2`

**Interfaces:**
- Consumes: `pnpm arch:check` from Task 1; `RepoRow` — already exported from `server/src/modules/repos/repository.ts:10` as `typeof t.repos.$inferSelect`.
- Produces: `cd server && pnpm arch:check` exits 0.

- [ ] **Step 1: See the failing check**

```bash
cd server && pnpm arch:check; echo "EXIT=$?"
```

Expected: `EXIT=1`, with `error service-not-to-orm: src/modules/repos/helpers.ts → src/db/schema.ts`.

- [ ] **Step 2: Confirm the only use is a type position**

```bash
cd server && grep -n "t\." src/modules/repos/helpers.ts
```

Expected: exactly one hit — `44:export function toRepoDto(row: typeof t.repos.$inferSelect): Repo {`. If there is more than one hit, or any hit is in a value position, stop and report: the fix is no longer one line and belongs in its own task.

- [ ] **Step 3: Replace the value import with a type import**

In `server/src/modules/repos/helpers.ts`, change line 2 from:

```ts
import * as t from '../../db/schema.js';
```

to:

```ts
import type { RepoRow } from './repository.js';
```

and change line 44 from:

```ts
export function toRepoDto(row: typeof t.repos.$inferSelect): Repo {
```

to:

```ts
export function toRepoDto(row: RepoRow): Repo {
```

- [ ] **Step 4: Verify the type is unchanged, the check is green, and nothing regressed**

```bash
cd server && pnpm typecheck && pnpm arch:check; echo "ARCH_EXIT=$?"
cd server && pnpm exec vitest run --exclude '**/*.it.test.ts'
```

Expected: `typecheck` clean (proves `RepoRow` is the identical type), `ARCH_EXIT=0`, unit tests pass. `RepoRow` is `typeof t.repos.$inferSelect` verbatim, so this is a rename, not a widening.

- [ ] **Step 5: Commit**

```bash
git add server/src/modules/repos/helpers.ts
git commit -m "refactor(repos): take RepoRow instead of loading the schema

helpers.ts used the Drizzle schema only in a type position but imported
it as a value, so the emitted JS loaded the schema into the application
ring. RepoRow (repository.ts:10) is the same type. Clears the one
error-severity arch:check violation."
```

---

### Task 3: SKILL.md

The only file that always loads. Everything else is reachable from it.

**Files:**
- Create: `.claude/skills/onion-architecture/SKILL.md`

**Interfaces:**
- Consumes: the rule names from Task 1.
- Produces: the four relative links `reference/layers.md`, `reference/tools.md`, `reference/enforcement.md`, `reference/devdigest.md`, which Tasks 4–7 must create at exactly those paths.

- [ ] **Step 1: Read the sibling for house style, then the spec for content**

```bash
cat .claude/skills/frontend-ui-architecture/SKILL.md
cat specs/onion-architecture-skill.md
```

Match the sibling's shape: frontmatter → one-line purpose → scope table → numbered rules → tables → checklist → "This repo" pointer. Do not match its subject matter.

- [ ] **Step 2: Write the frontmatter**

```yaml
---
name: onion-architecture
description: "Decides which architectural ring backend code belongs to and what it may import — domain, application, or infrastructure. Use when adding or changing a server module, route, service, repository, adapter or port; when deciding where a business rule, transaction boundary, DB access or external call belongs; when a route or service has grown and mixes layers; when introducing a new external dependency and choosing where its interface lives; when wiring something into the DI container; or when reviewing backend code for layer violations. Covers the dependency rule, ports and adapters, the composition root, repository boundaries, transaction propagation, and mechanical enforcement with dependency-cruiser. Trigger terms: onion architecture, clean architecture, hexagonal, ports and adapters, dependency rule, dependency inversion, layer, domain layer, application layer, infrastructure layer, repository pattern, service layer, DI container, composition root, where does this backend code go, new module, new adapter, new port, transaction boundary, unit of work, arch:check."
metadata:
  version: 1.0.0
  updated: 2026-08-05
  tags: architecture, onion-architecture, backend, boundaries, ports-and-adapters, fastify, drizzle
---
```

- [ ] **Step 3: Write the body**

Sections, in this order. Content comes from the spec — copy the rules verbatim, do not paraphrase them into advice.

1. **Title + one-line purpose.** `Answers one question: **which ring does this code live in, and what may it import?**` then `Sources and rationale: [README.md](README.md).`
2. **The rule, once.** Palermo's tenet as the opener: inner rings define interfaces, outer rings implement them, all coupling points toward the centre, and the database is not the centre — it is external.
3. **Scope table** — five rows, the spec's *Positioning* table: this skill owns ring placement and test placement; `fastify-best-practices` owns route/plugin/hook mechanics; `drizzle-orm-patterns` owns queries and migrations; `postgresql-table-design` owns tables and indexes; `zod` owns schema authoring. End with: `Never restate rules from those skills. Placement only.`
4. **The ring table** — the spec's six-row *Layer model* table (domain, ports, application, infrastructure, driving adapter, composition root), each with `Lives in` and `May import`.
5. **Rules 1–15**, verbatim from the spec's *Rules the skill forces*, keeping the three groupings (Direction 1–3, Tool bindings 4–11, Anti-pattern guards 12–15) and keeping rule 4's `db/rows.ts` exception in full — it is the rule most likely to be over-applied.
6. **Module anatomy** — a conformant `routes → service → repository` sketch. Keep it under 40 lines total and mark each block with its ring. The route shows parse → delegate → map → status and nothing else; the service takes ports as constructor parameters; the repository takes `tx?` and resolves `const invoker = tx ?? this.db`.
7. **Transactions** — the rule-9 pattern in six lines: application opens the boundary, repositories join it via an optional `tx`, `const invoker = tx ?? this.db`. Name the source (Sentry, written against Drizzle) and link `reference/tools.md` for the full treatment.
8. **Testing per ring** — the spec's four-row table (domain: no mocks; application: fake ports via `ContainerOverrides`; infrastructure: `*.it.test.ts` with real Postgres; driving adapter: route smoke test, service mocked). One line after it: how to write the test is `TESTING.md`.
9. **Review checklist** — `Reject the change when:` followed by checkbox items, one per rule that a reviewer can decide from the file alone. At minimum: a route runs SQL; a service imports `drizzle-orm`, `db/schema` at runtime, or `fastify`; a service constructs infrastructure with `new`; module A imports module B; a port has one implementation and no test double; a business rule sits in a repository or a route; an HTTP status appears inward of `routes.ts`; a pure function was added under `adapters/`.
10. **Enforcement pointer** — `cd server && pnpm arch:check`, one sentence naming the eight rules, link to `reference/enforcement.md`.
11. **This repo (DevDigest `server/` + `reviewer-core/`)** — three sentences: `reviewer-core` is already the domain core, ports are in `vendor/shared/adapters.ts`, `Container` is the composition root, `repo-intel` is the reference module. Then the link to `reference/devdigest.md`.

- [ ] **Step 4: Verify the constraints**

```bash
cd .claude/skills/onion-architecture
wc -l SKILL.md
grep -c "reference/" SKILL.md
grep -nE "setErrorHandler|onRequest|preHandler|CREATE INDEX|z\.object\(|\.\$inferInsert|migrations" SKILL.md
```

Expected: under 500 lines; at least 4 reference mentions; the last grep prints **nothing** — a hit means the file drifted into a sibling skill's territory. Fix by deleting the drifted prose, not by rewording it.

- [ ] **Step 5: Verify the frontmatter parses and the ring count is three**

```bash
cd .claude/skills/onion-architecture
head -1 SKILL.md   # must be exactly ---
grep -n "^name:\|^description:\|^metadata:" SKILL.md
grep -ciE "presentation layer|five layers|4th layer" SKILL.md
```

Expected: `---` on line 1; the three keys present; the last grep prints `0`.

- [ ] **Step 6: Commit**

```bash
git add .claude/skills/onion-architecture/SKILL.md
git commit -m "docs(skills): add the onion-architecture SKILL.md

Three rings, fifteen decidable rules, a conformant module sketch, a
per-ring testing table and a review checklist. Placement only — the how
of Fastify, Drizzle, Postgres and Zod stays in the sibling skills."
```

---

### Task 4: reference/layers.md

**Files:**
- Create: `.claude/skills/onion-architecture/reference/layers.md`

**Interfaces:**
- Consumes: the ring table and rules 1–15 from SKILL.md — this file expands them, never contradicts them.
- Produces: the target of SKILL.md's `reference/layers.md` link.

- [ ] **Step 1: Read the two inputs**

```bash
cat specs/onion-architecture-skill.md
cat .claude/skills/onion-architecture/SKILL.md
```

The spec holds the rules verbatim; SKILL.md holds the summary this file expands. Where the two differ, SKILL.md as shipped in Task 3 wins, and the difference is a bug to report rather than to paper over.

- [ ] **Step 2: Write the file**

Sections:

1. **Table of contents** — required, since this file will exceed 100 lines.
2. **The placement catalogue** — one row per file kind, three columns: `Thing` · `Ring / default home` · `May import`. Cover at least: HTTP handler · request/response contract · business rule · pure transform · magic value · DB query · row type · migration · external API client · an interface for an external API client · in-process job handler · SSE/event bus · config and env reading · secret lookup · LLM prompt assembly · cost/pricing table · error class · test double · integration test.
3. **Ports vs adapters** — a port is declared by the ring that uses it and lives with that ring; an adapter implements it further out. Cockburn's definitions: a port is a purposeful conversation defined by an API; an adapter converts technology-specific signals into procedure calls.
4. **Primary vs secondary ports** — driving (something outside calls us: HTTP route, job trigger, CI runner) vs driven (we call outside: GitHub, LLM, git, Postgres). State the practical consequence: a driving port needs no interface in this codebase because Fastify already is one; a driven port always gets one.
5. **Where a new port goes** — a decision list: is it an external system → `vendor/shared/adapters.ts`; is it a cross-module facade over our own code → `modules/<f>/types.ts`, as `RepoIntel` is; is there exactly one implementation and no test double → rule 13 says do not create it yet.
6. **Where a new adapter goes** — `adapters/<capability>/<vendor>.ts`, registered in `Container` with a lazy getter and an entry in `ContainerOverrides`.
7. **Rule 15 in practice** — a pure function has no ring by virtue of its folder. Give the test: does it perform I/O or hold a client? No → it is domain code, and if it currently sits under `adapters/`, moving it inward is the fix. Name the three real cases (`codeindex/extract`, `astgrep`, `git/diff-parser`) and point at `reference/devdigest.md`.
8. **Unsure between two rings?** — pick the inner one only if it needs no I/O; otherwise the outer. Restate that a ring is a property of the file, not a folder to create (rule 14).

- [ ] **Step 3: Verify**

```bash
cd .claude/skills/onion-architecture/reference
wc -l layers.md
grep -c "^#\{2,3\} " layers.md
grep -nE "\]\(reference/|\]\(\.\./reference/" layers.md
```

Expected: over 100 lines with a ToC present; 8 or more headings; the last grep prints nothing — reference files must not link sideways into each other except back to `../SKILL.md`, keeping disclosure one level deep.

- [ ] **Step 4: Commit**

```bash
git add .claude/skills/onion-architecture/reference/layers.md
git commit -m "docs(skills): add the onion placement catalogue

Every backend file kind mapped to its ring and its allowed imports,
plus ports vs adapters, driving vs driven, and where a new port or
adapter goes."
```

---

### Task 5: reference/tools.md

The file that makes the skill specific to our stack rather than generic architecture prose.

**Files:**
- Create: `.claude/skills/onion-architecture/reference/tools.md`

**Interfaces:**
- Consumes: rules 4–11 from SKILL.md.
- Produces: the target of SKILL.md's `reference/tools.md` link, and the full transaction treatment SKILL.md defers to.

- [ ] **Step 1: Write the file**

Table of contents, then one section per tool. Each section answers only *where things go*, never *how the API works*.

**Fastify.** The route file is a driving adapter and the outermost ring. `register` creates a new context, so the plugin tree is itself a boundary — plugin scope is an infrastructure concern and belongs in `platform/`, not in a feature. A hook must not carry a business rule; a hook that authorizes is infrastructure, a hook that decides a domain outcome is misplaced. Error mapping happens here and only here.

**Drizzle.** The repository is the ORM's outer wall: `drizzle-orm` and `db/schema` are importable from `db/**` and `*/repository*.ts` and nowhere else. Row types are the exception and the reason `src/db/rows.ts` exists — quote its own rationale (`src/db/rows.ts:4`) and state the emitted-JS distinction that makes `import type` legal and `import * as t` not. A repository never returns a query builder. Then the transaction pattern in full: an application-layer transaction type that names no ORM, repository methods taking `tx?`, `const invoker = tx ?? this.db`, and savepoints for nesting — attributed to the Sentry article, which is written against Drizzle.

**Zod.** Schemas parse at the boundary; inward of it code works with parsed types. Contracts live in `vendor/shared/contracts/**` and are never redeclared inside a module. A schema that describes an HTTP payload is a driving-adapter concern; a schema that describes a domain value belongs with the domain. Note the two vendor mirrors: `server/src/vendor/shared/` is a superset of the client copy, so a contract change on one side does not appear on the other.

**Vitest.** Repeat the per-ring table from SKILL.md and add the placement consequence: a test that needs a mock to exercise `reviewer-core` is a signal the code under test is not domain. The `*.it.test.ts` filename is what selects the real-Postgres lane, so a repository test that forgets the suffix silently runs without a database.

**The `Container`.** It is a composition root, not a service locator — the distinction is that a composition root is *referenced by one place*, the app's edge, while a service locator is passed around and asked for things. `ContainerOverrides` is what makes ports swappable in tests and therefore what earns each port its place under rule 13. State the fix-on-touch direction: a service being touched moves from `constructor(private container: Container)` to explicit port parameters, with `Container` doing the construction. Show the before and after in four lines each, using `RepoService` as the example, since it is the smallest.

- [ ] **Step 2: Verify no sibling-skill drift and that citations are real**

```bash
cd .claude/skills/onion-architecture/reference
grep -nE "await db\.(select|insert|update)|fastify\(\)|\.listen\(|z\.string\(\)\." tools.md
sed -n '4p' ../../../../server/src/db/rows.ts
```

Expected: the first grep prints nothing — no API tutorials. The `sed` prints the `db/rows.ts` rationale line this file quotes; if the quote does not match, fix the quote, not the source.

- [ ] **Step 3: Commit**

```bash
git add .claude/skills/onion-architecture/reference/tools.md
git commit -m "docs(skills): add per-tool onion rules

Where Fastify, Drizzle, Zod, Vitest and the hand-written Container sit
in the rings — including the transaction pattern and why type-only row
imports are legal inward while a runtime schema import is not."
```

---

### Task 6: reference/enforcement.md

Must match the shipped config exactly. Written after the config, never before.

**Files:**
- Create: `.claude/skills/onion-architecture/reference/enforcement.md`

**Interfaces:**
- Consumes: `server/.dependency-cruiser.json` and the `arch:check` script from Task 1.
- Produces: the target of SKILL.md's `reference/enforcement.md` link.

- [ ] **Step 1: Read the shipped config so the doc cannot drift from it**

```bash
cat server/.dependency-cruiser.json
grep -n "arch:check" server/package.json
```

- [ ] **Step 2: Write the file**

Sections:

1. **Running it** — `cd server && pnpm arch:check`. Exit 1 on any `error` match, 0 when only `warn`s match. It is not wired into `pnpm test`; that is a separate CI decision.
2. **The eight rules** — a table: `Rule` · `Forbids` · `Severity` · `Which SKILL.md rule it enforces`. Values copied from the config, not retyped from memory.
3. **The graduation list** — for each `warn`, the exact files holding it open, taken from that rule's `comment` field. State the procedure: fix the last holder, flip `severity` to `error`, re-run, commit both together.
4. **The `type-only` subtlety** — why `service-not-to-orm` carries `dependencyTypesNot: ["type-only"]`, and the trap it avoids: without it, every service that names a row type is a false positive, and the rule gets deleted instead of narrowed.
5. **The tsconfig caveat** — `options.tsConfig` must point at `server/tsconfig.json` because `@devdigest/shared` and `@devdigest/reviewer-core` resolve through tsconfig `paths`, not `node_modules` (this is not a pnpm workspace). Without it, every aliased import reads as unresolvable and the cross-package rules silently pass.
6. **The exclude block** — `src/vendor/` is a mirrored copy and `clones/` holds cloned repos under test; both would otherwise be cruised. Say why each is excluded, so a future reader does not widen the scope by accident.
7. **Adding a rule** — the four-step recipe: write it at `warn`, run `pnpm arch:check`, put every current holder in the `comment`, then either fix the holders and graduate to `error` or leave it documented at `warn`. Never ship a rule whose violations you have not read.
8. **Reference** — link the dependency-cruiser rules reference for `from`/`to`, `pathNot`, `dependencyTypesNot` and the `$1` back-reference used by `no-inter-module`.

- [ ] **Step 3: Verify the doc matches the config**

```bash
cd server
for r in core-not-to-server domain-not-to-infra service-not-to-orm service-not-to-fastify routes-not-to-db service-not-to-composition-root no-inter-module only-root-constructs-adapters; do
  c=$(grep -c "\"$r\"" .dependency-cruiser.json)
  d=$(grep -c "$r" ../.claude/skills/onion-architecture/reference/enforcement.md)
  echo "$r config=$c doc=$d"
done
```

Expected: every rule has `config=1` and `doc` of 1 or more. A rule with `doc=0` is undocumented; a name in the doc that is not in the config is drift.

- [ ] **Step 4: Commit**

```bash
git add .claude/skills/onion-architecture/reference/enforcement.md
git commit -m "docs(skills): document the arch:check rule set

All eight rules with the SKILL.md rule each enforces, the graduation
list for every warn, the type-only subtlety, and the tsconfig paths
caveat that would otherwise make cross-package rules pass silently."
```

---

### Task 7: reference/devdigest.md

Every claim here is a verified `path:line`. This is the file that rots fastest, so accuracy is the deliverable.

**Files:**
- Create: `.claude/skills/onion-architecture/reference/devdigest.md`

**Interfaces:**
- Consumes: the ring table from SKILL.md; the violation set confirmed by `pnpm arch:check` in Task 1.
- Produces: the target of SKILL.md's `reference/devdigest.md` link.

- [ ] **Step 1: Re-verify every citation against the working tree**

Do not copy line numbers from the spec — the tree moves. Run this and use what it prints:

```bash
cd server
sed -n '10p' src/vendor/shared/adapters.ts
sed -n '56p;70p;114p' src/platform/container.ts
sed -n '18p;29p' CLAUDE.md
sed -n '4p' src/db/rows.ts
grep -n "constructor(private container: Container" src/modules/*/service.ts
grep -n "new [A-Za-z]*Repository(" src/modules/*/service.ts
grep -n "^import.*drizzle-orm" src/modules/*/routes.ts
grep -n "reviews/helpers\|repo-intel/constants" src/modules/pulls/routes.ts src/modules/repos/service.ts
grep -rn "from '.*adapters/" src/modules/ | grep -v vendor
grep -n "description" ../reviewer-core/package.json
```

- [ ] **Step 2: Write the file**

Sections:

1. **The rings, mapped** — the SKILL.md ring table with this repo's real paths substituted, plus what the module layout is (`src/modules/<name>/` = one feature: `routes.ts` · `service.ts` · `repository.ts`) and where the shared rings live.
2. **What is already conformant** — `reviewer-core` (quote its `package.json` description: pure logic, no DB/GitHub/FS, the only side effect an injected `LLMProvider`), the port declaration at `vendor/shared/adapters.ts:10`, `Container` as composition root with `ContainerOverrides`, and `src/db/rows.ts` as the deliberate row-type contract.
3. **The reference module** — `repo-intel`: `RepoIntel` is a port (`modules/repo-intel/types.ts`), `RepoIntelService` implements it, `Container` resolves it, tests inject a mock through `ContainerOverrides.repoIntel`. Point here when someone asks what a conformant module looks like.
4. **Known violations — fix on touch.** A table: `What` · `Where (verified path:line)` · `Fix when you touch it` · `Which arch:check rule`. Four rows for the routes running SQL; five for the services taking `Container` and `new`-ing a repository (`repos`, `reviews`, `agents`, `repo-intel`, `skills`); two for the cross-module imports; and the eight `adapters/**` edges across five files — split into the two cases rule 15 distinguishes: seven edges pull *pure functions* (`codeindex/extract`, `astgrep/index`, `git/diff-parser`), where the honest fix is to move the module inward, and one (`pipeline/repo-map.ts → adapters/tokenizer/index.ts`) is a genuinely stateful adapter that already has a `Container` getter and a `ContainerOverrides` slot, so that one should be injected. Lumping the two together is the mistake this section exists to prevent.
5. **Not violations, though they look like it** — four cases, each with the reason:
   - a type-only row import from `db/rows.ts` (rule 4's exception);
   - `Container` importing concrete adapters and two modules' repositories — that is what a composition root does, and `container.ts:70` explains why those two live there;
   - `_shared` being imported by every module;
   - **`reviewer-core` importing `@devdigest/shared`.** Six files do it (`grounding.ts`, `prompt.ts`, `output/to-review.ts`, `review/reduce.ts`, `review/run.ts`, `llm/openrouter.ts`), and `reviewer-core/tsconfig.json` aliases that specifier to `../server/src/vendor/shared/index.ts` — so on disk the domain core reads a file inside `server/`. It is still conformant: those are *contracts*, the innermost ring, which merely happen to be physically nested in the server module because `vendor/shared` is a mirror rather than its own package. This is why `core-not-to-server` carries `"pathNot": "^src/vendor/shared/"`. Say plainly that the physical nesting is a wart, not a licence: any *other* `reviewer-core → server/src/**` import is an error.
6. **In flight** — `modules/skills/` currently holds only `constants.ts` and `helpers.ts`; it is mid-implementation under `specs/agent-skills.md`. When its `routes`/`service`/`repository` land they must be conformant from the start, since no fix-on-touch grandfathering applies to new files.
7. **Off limits** — `src/db/migrations/**` (new migration, never an edit; generated by `pnpm db:generate`), `src/vendor/**` (mirrored, and the server copy is a superset of the client's), and skills listed in `skills-lock.json`.

- [ ] **Step 3: Verify every cited line still says what the doc claims**

```bash
cd .claude/skills/onion-architecture/reference
grep -oE '(src|server/src)/[A-Za-z0-9_./-]+\.ts:[0-9]+' devdigest.md | sort -u | while IFS=: read -r f l; do
  p="$f"; [ -f "$p" ] || p="../../../../server/$f"
  if [ -f "$p" ]; then
    printf '%s:%s  %s\n' "$f" "$l" "$(sed -n "${l}p" "$p" | cut -c1-70)"
  else
    printf 'MISSING FILE %s\n' "$f"
  fi
done
```

Expected: every line prints real source text and no `MISSING FILE`. Read the output — a line that prints a blank or an unrelated statement means the citation moved and must be corrected.

- [ ] **Step 4: Commit**

```bash
git add .claude/skills/onion-architecture/reference/devdigest.md
git commit -m "docs(skills): map the onion rings onto this repo

What is already conformant, repo-intel as the reference module, the
verified fix-on-touch violation table, and the three things that look
like violations but are not."
```

---

### Task 8: README.md, root wiring, and end-to-end verification

**Files:**
- Create: `.claude/skills/onion-architecture/README.md`
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: all five skill files from Tasks 3–7.
- Produces: the skill's human-facing entry point and its discoverability from the repo root.

- [ ] **Step 1: Write README.md**

Mirror `.claude/skills/frontend-ui-architecture/README.md` section for section:

1. Title, `**Version 1.0.0** · updated 2026-08-05 · scope: Backend`, and a two-sentence purpose.
2. **Files** table — the six files, `Loaded` (on trigger / on demand / never) and `Holds`.
3. **Boundary with the sibling skills** — what is deliberately *not* here: route, plugin and hook mechanics (`fastify-best-practices`); queries, relations and migrations (`drizzle-orm-patterns`); tables and indexes (`postgresql-table-design`); schema authoring (`zod`); how to write the test this skill only places (`TESTING.md`). State that the four SKILL.md files were diffed to keep them disjoint.
4. **Design notes** — three rings not five, and why; rules stated as decidable checks rather than advice; violations as fix-on-touch warns rather than a migration demand; no DI library and no entity classes, with the reason.
5. **Sources** — both tables from the spec, verbatim: ten read-in-full and nine corroborating, each a markdown link with what it was used for, plus the repo-internal note.
6. **Changelog** — `### 1.0.0 — 2026-08-05` with what shipped.
7. **Maintaining** — re-check the dependency-cruiser rules reference when the major version moves; re-run the Task 7 citation check after any large `server/src` refactor; bump `metadata.version` in SKILL.md and add a changelog entry in the same commit; keep reference files one level deep.

- [ ] **Step 2: Wire it into the root CLAUDE.md**

Under *Read when*, after the `specs/` line, add:

```markdown
- Placing backend code — which ring, what it may import → `.claude/skills/onion-architecture/`
```

And under *Do not touch*, replace the skills line with a version that distinguishes ownership:

```markdown
- `.claude/skills/**` listed in `skills-lock.json` — course-managed, and `skills-lock.json`
  itself. Skills authored here (`frontend-ui-architecture`, `onion-architecture`) are ours to edit.
```

- [ ] **Step 3: Verify every relative link in the skill resolves**

Checks each link relative to the file that contains it, which is the only correct way — `reference/layers.md` and `SKILL.md` resolve `../SKILL.md` and `reference/x.md` differently:

```bash
cd .claude/skills/onion-architecture
find . -name '*.md' | while read -r f; do
  grep -oE '\]\([A-Za-z0-9_./-]+\.md\)' "$f" | sed 's/^](//; s/)$//' | while read -r l; do
    t="$(dirname "$f")/$l"
    [ -f "$t" ] || echo "BROKEN in $f -> $l"
  done
done
```

Expected: no output.

- [ ] **Step 4: Verify the no-overlap claim the README makes**

README says the SKILL.md files were diffed to keep them disjoint, so do the diff rather than asserting it:

```bash
cd .claude/skills
for s in fastify-best-practices drizzle-orm-patterns postgresql-table-design zod; do
  echo "=== vs $s ==="
  comm -12 \
    <(tr '[:upper:]' '[:lower:]' < onion-architecture/SKILL.md | grep -oE '[a-z][a-z.:_-]{6,}' | sort -u) \
    <(tr '[:upper:]' '[:lower:]' < "$s/SKILL.md" | grep -oE '[a-z][a-z.:_-]{6,}' | sort -u) \
    | grep -E "^(fastify\.|reply\.|request\.|db\.|z\.|create |alter |select )" || echo "  no API-surface overlap"
done
```

Expected: `no API-surface overlap` for all four. A shared *word* like "repository" or "schema" is fine and expected — a shared API call is the drift this catches. If a hit appears, delete the drifted prose from our SKILL.md; never reword the sibling's.

- [ ] **Step 5: Verify every source link is a real URL and the tables are complete**

```bash
cd .claude/skills/onion-architecture
grep -c "^| [0-9]* |" README.md
grep -oE 'https?://[^)]+' README.md | sort -u | wc -l
```

Expected: 19 numbered source rows; at least 19 unique URLs.

- [ ] **Step 6: Confirm the skill is discoverable and the whole thing still passes**

```bash
ls -R .claude/skills/onion-architecture
head -3 .claude/skills/onion-architecture/SKILL.md
cd server && pnpm arch:check; echo "ARCH_EXIT=$?"
cd server && pnpm typecheck && pnpm exec vitest run --exclude '**/*.it.test.ts'
```

Expected: six files in the right places; frontmatter opens with `---` and `name: onion-architecture`; `ARCH_EXIT=0`; typecheck clean; unit tests pass.

- [ ] **Step 7: Commit**

```bash
git add .claude/skills/onion-architecture/README.md CLAUDE.md
git commit -m "docs(skills): document and wire up onion-architecture

README carries the file table, the boundary with the four sibling
skills, design notes and all 19 sources. Root CLAUDE.md points backend
placement questions at the skill and now distinguishes course-managed
skills from ones authored here."
```

---

## Verification

Run from the repo root after Task 8:

```bash
cd server && pnpm arch:check; echo "ARCH_EXIT=$?"    # 0
cd server && pnpm typecheck                           # clean
cd server && pnpm exec vitest run --exclude '**/*.it.test.ts'   # pass
wc -l .claude/skills/onion-architecture/SKILL.md      # < 500
```

Then confirm the skill actually fires: in a fresh session, ask "where should the GitHub rate-limit retry logic live?" and check that `onion-architecture` is invoked and answers with a ring rather than with Fastify or Drizzle advice.
