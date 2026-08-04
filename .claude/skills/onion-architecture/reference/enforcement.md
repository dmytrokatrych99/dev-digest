# Enforcing the rings

`server/.dependency-cruiser.json` turns the rules in [../SKILL.md](../SKILL.md)
into a command. Adds no dependency: `dependency-cruiser` is already here as the
repo-intel depgraph adapter, and its CLI ships in the same package.

## Contents

- [Running it](#running-it)
- [The eight rules](#the-eight-rules)
- [The graduation list](#the-graduation-list)
- [Trap 1: an anchored package path](#trap-1-an-anchored-package-path)
- [Trap 2: `type-only`](#trap-2-type-only)
- [Trap 3: excluding what a rule reads from](#trap-3-excluding-what-a-rule-reads-from)
- [The tsconfig caveat](#the-tsconfig-caveat)
- [Adding a rule](#adding-a-rule)
- [If `pnpm arch:check` never reaches depcruise](#if-pnpm-archcheck-never-reaches-depcruise)

## Running it

```bash
cd server && pnpm arch:check
```

Exits **1** when any `error`-severity rule matches, **0** when only `warn`s do.
The current baseline is 0 errors and 20 documented warnings, so the command is
CI-usable as-is. It is deliberately **not** wired into `pnpm test` — that is a
separate decision about which lane should fail.

## The eight rules

| Rule | Forbids | Severity | Enforces |
|---|---|---|---|
| `core-not-to-server` | `reviewer-core/src/**` → `src/**`, except `src/vendor/shared/**` | error | rule 2 |
| `domain-not-to-infra` | `src/vendor/shared/**` → `adapters/`, `db/`, `platform/`, `modules/` | error | rule 1 |
| `service-not-to-orm` | `modules/*/{service,helpers}.ts` → `db/schema`, `drizzle-orm`, excluding `type-only` | error | rule 4 |
| `service-not-to-fastify` | `modules/*/{service,helpers}.ts` → `fastify` | error | rule 5 |
| `routes-not-to-db` | `modules/*/routes.ts` → `db/schema`, `drizzle-orm` | **warn** | rule 6 |
| `service-not-to-composition-root` | `modules/*/service.ts` → `platform/container.ts` | **warn** | rule 7 |
| `no-inter-module` | `modules/A/**` → `modules/B/**`, `_shared` exempt | **warn** | rule 3 |
| `only-root-constructs-adapters` | anything but `platform/container.ts` → `adapters/**`, excluding `type-only` | **warn** | rule 15 |

`no-inter-module` uses the documented back-reference form: the same capture group
appears in `from.path` and in `to.pathNot`, so `$1` means "a different module".

## The graduation list

Each `warn` exists because the codebase already violates it. Every rule's
`comment` field names the files holding it open, so graduating one is a grep, not
an investigation.

| Rule | Held open by | To graduate |
|---|---|---|
| `routes-not-to-db` | `modules/{pulls,settings,workspace,polling}/routes.ts` | move each handler's SQL into that module's repository |
| `service-not-to-composition-root` | `modules/{repos,reviews,agents,repo-intel}/service.ts` | convert each to explicit port parameters |
| `no-inter-module` | `repos/service.ts` → `repo-intel/constants.ts` | move the shared job-kind constant somewhere both may read, or pass it in |
| `only-root-constructs-adapters` | `repo-intel/service.ts`, `repo-intel/pipeline/{full,incremental}.ts`, `reviews/diff-loader.ts` — 7 edges, all pure functions | move those three modules (`codeindex/extract`, `astgrep/index`, `git/diff-parser`) inward; rule 15 |

Procedure: fix the last holder, flip `severity` to `"error"`, re-run, and commit
the fix and the flip together. A `warn` that outlives its holders is noise, and a
`warn` nobody plans to graduate should be deleted rather than left to rot.

## Trap 1: an anchored package path

**Never anchor an npm package path with `^`.**

pnpm resolves a package to `node_modules/<pkg>/` when the linker is hoisted
(`node-linker=hoisted` in `server/.npmrc`) but to
`node_modules/.pnpm/<pkg>@<version>/node_modules/<pkg>/` otherwise. The layout
differs between a fresh worktree and a long-lived checkout of the same repo.

An anchored `"^node_modules/drizzle-orm"` therefore matches one layout and
**silently matches nothing** in the other. The rule stays green, reports no
violations, and looks healthy while being unable to fire.

Write it unanchored:

```json
"to": { "path": "(^src/db/schema|node_modules/drizzle-orm/)" }
```

This is not hypothetical. `service-not-to-orm` and `service-not-to-fastify` both
shipped anchored in the first draft and were caught only by the fire-test below.

## Trap 2: `type-only`

Two rules carry `"dependencyTypesNot": ["type-only"]`, for the same underlying
reason: **a type import ships nothing.** It is erased at compile time, so it
cannot load a schema, construct an adapter, or create a runtime coupling of any
kind. A rule about runtime dependencies that counts type imports reports things
that are not violations.

**`service-not-to-orm`.** Without the exclusion, every service that names a row
type from `src/db/rows.ts` is flagged. Several do, legitimately — that module is
the repository's public type contract by design. With it, the rule still catches
the case that matters: a **value** import of the schema used only in type
positions, which the emitted JS loads at runtime anyway.

**`only-root-constructs-adapters`.** Without the exclusion,
`repo-intel/pipeline/repo-map.ts:12` is flagged for
`import type { Tokenizer } from '../../../adapters/tokenizer/index.js'`. But
`Tokenizer` is the **port** — declared at `adapters/tokenizer/index.ts:16`, with
`TiktokenTokenizer` implementing it at `:25`. Depending on a port is the rule
working, not failing. (That the port sits next to its implementation instead of in
`vendor/shared/adapters.ts` is a tidiness wart, not a violation.)

The general lesson is worth more than either instance: **a rule with false
positives gets deleted rather than narrowed**, and a deleted rule is how a
codebase ends up with no enforcement at all. Narrowing on the first false
positive is cheaper than re-earning trust in the rule set later.

## Trap 3: excluding what a rule reads from

`options.exclude` is `^clones/` and nothing else. Do **not** add `src/vendor/`.

It is tempting — vendor is a mirrored do-not-touch copy — but excluded modules
are not analysed at all, and `domain-not-to-infra` reads *from*
`src/vendor/shared/`. Excluding vendor turns that rule into one that can never
match. Measured: 141 modules cruised with vendor excluded, 153 with it included.

## The tsconfig caveat

```json
"options": { "tsConfig": { "fileName": "tsconfig.json" }, "tsPreCompilationDeps": true }
```

This repo is **not** a pnpm workspace. `@devdigest/shared` and
`@devdigest/reviewer-core` resolve through tsconfig `paths`, not `node_modules`.
Without `options.tsConfig`, every aliased import reads as unresolvable and
`core-not-to-server` silently passes.

`tsPreCompilationDeps: true` is what makes `type-only` visible; without it,
type-only imports are erased before dependency-cruiser sees them and Trap 2's
exclusion has nothing to act on.

Run the command from inside `server/`. The `tsConfig` path and the `src` argument
are both relative to the working directory.

## Adding a rule

1. Write it at `severity: "warn"`.
2. Run `pnpm arch:check` and **read every violation it reports.** A rule whose
   output you have not read is a rule you do not understand.
3. Put the current holders in the rule's `comment` field, by path.
4. Either fix the holders and flip to `"error"`, or leave it documented at
   `"warn"` with the graduation entry above.
5. **Fire-test it.** If the rule reports zero violations, prove it can report
   one: append an offending import to a real file, confirm the rule names it,
   then restore the file **from a copy** — never `git checkout`, which discards
   every uncommitted change to that path, not just your line.

A zero-violation rule that has never fired is indistinguishable from a rule that
cannot.

Rule syntax — `from`/`to`, `pathNot`, `dependencyTypes`, back-references:
see the dependency-cruiser rules reference linked from [../README.md](../README.md).

## If `pnpm arch:check` never reaches depcruise

Symptom: the failure mentions `pnpm install`, `ERR_PNPM_IGNORED_BUILDS` and
`runDepsStatusCheck`, and never mentions your script.

Cause: pnpm 11 runs a deps-status check before any script. On a fresh worktree it
writes `server/pnpm-workspace.yaml` containing literal
`set this to true or false` placeholders, and until those are real booleans
**every** `pnpm run` in that directory fails — `typecheck` and `test` included.
The file is gitignored, so a worktree never inherits a filled-in copy.

Fix by setting each entry to `true` (`cpu-features`, `esbuild`, `protobufjs`,
`ssh2`), matching the main checkout.
