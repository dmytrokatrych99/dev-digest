# Insights — across DevDigest (cross-cutting)

Lessons learned that span more than one module. Written by the **Engineering
Insights** skill, read by the agent before it starts work.

Module-specific lessons go in that module's `INSIGHTS.md`, not here.

## Rules

- **Append-only.** Add new entries at the bottom. Never edit, reorder or delete
  an existing entry — a superseded insight gets a new entry that says so.
- **Read before writing.** If the insight is already here, do not restate it.
- **Only what is non-obvious.** Something the code, the README or the linter
  would have told us anyway does not belong here.
- **Keep it small.** This file is read every session; if it outgrows ~150 lines,
  fold the settled parts into `docs/` and leave a pointer.

## Entry format

```markdown
## YYYY-MM-DD — short title
**Rubric:** what-doesnt-work
**What happened:** one or two sentences of context.
**Insight:** the durable lesson, phrased so it applies next time.
**Evidence:** path/to/file.ts:42
```

One rubric per entry: `what-works` · `what-doesnt-work` · `codebase-pattern` ·
`tool-quirk` · `recurring-error` · `open-question`. What each one is for, and the
bar an entry has to clear, live in the Engineering Insights skill.

---

<!-- entries below this line -->

## 2026-08-02 — `skills-lock.json` is not the list of installed skills
**Rubric:** codebase-pattern
**What happened:** Authoring a skill under `.claude/skills/` collides with the
do-not-touch rule for `.claude/skills/**`. Reading the lock file to see what that
rule actually covers: it names two skills absent from disk
(`architecture-patterns`, `github-workflow-automation`) and omits four that are
present (`mermaid-diagram`, `security`, `react-best-practices`,
`react-testing-library`).
**Insight:** "Course-managed" guards the *vendored* skills — the ones carrying a
`source` + `computedHash` in the lock — not the directory itself. A skill authored
in this repo is a plain directory plus a row in `.claude/skills/README.md`, and
takes **no** lock entry: an entry there asserts the file is mirrored from a GitHub
repo at a known hash, which an authored skill is not. To see what is installed,
run `ls .claude/skills/`; the lock file will lie to you in both directions.
**Evidence:** CLAUDE.md:43; `python3 -c "import json;print(json.load(open('skills-lock.json'))['skills'].keys())"` vs `ls -d .claude/skills/*/`

## 2026-08-03 — one-off DB scripts must live inside the package
**Rubric:** tool-quirk
**What happened:** Poking the local dev DB with a throwaway `tsx` script written
to a scratch directory failed twice for reasons that had nothing to do with the
script: outside a package with `"type": "module"` esbuild compiles it as CJS and
rejects every top-level `await`, and even as `.mts` the imports resolve against
the scratch dir, so the server's `drizzle-orm` / `postgres` are
`ERR_MODULE_NOT_FOUND`. Copying the same file to `server/src/db/` ran first try.
**Insight:** Write throwaway DB/maintenance scripts *inside* the package whose
deps they use (`server/src/db/<name>.local.ts`), run them with `npx tsx`, and
delete after — a scratch path is not a working directory for anything that
imports a workspace's dependencies. Note `createDb()` returns a `{ db, sql, close }`
handle, not a `Db`; under `tsx` there is no typecheck to catch `db.select is not
a function`.
**Evidence:** server/src/db/client.ts:17; `ERROR: Top-level await is currently not supported with the "cjs" output format`

## 2026-08-04 — the design "source of truth" is not in the repo
**Rubric:** what-doesnt-work
**What happened:** Root `CLAUDE.md` points at `design/devdigest-design.html` as
the source of truth for all 35 screens and tells you to open it in a browser. The
file does not exist, was never committed (`git log --all -- 'design/*'` is empty)
and is not gitignored — the `design/` directory is absent entirely. A findings
feature was built against the spec alone and silently shipped without the
FINDINGS column the artboard shows, because there was no macet to check against.
**Insight:** Do not treat that `CLAUDE.md` pointer as a promise the file is there
— check `ls design/` first. When it is missing, the design intent has to come
from the user (screenshots) or from a sibling branch, and a UI feature built
without either **will** miss columns/affordances that only the artboard shows.
Say so up front rather than discovering it at review time.
**Evidence:** CLAUDE.md:38 vs `ls design/` → "No such file or directory"

## 2026-08-04 — course branches carry reference implementations; grep them first
**Rubric:** what-works
**What happened:** Planning the PR-list FINDINGS column looked like greenfield
work: `PrMeta` had no findings field and the list had no such column. A
`git log -p --all -S'cost_usd'` run for an unrelated reason surfaced commit
`3b442b6` on `origin/lesson-2-lab/skills` — a complete implementation of that
exact column, with the contract shape, the server aggregation and the reasoning
for its counting window already worked out.
**Insight:** `origin/lesson-*` branches are not just future course material; they
contain finished versions of features the current branch is missing. Before
designing a feature here, run `git log --all --oneline -S'<field-or-symbol>'` and
`git branch -a --contains <sha>` — a reference implementation found this way both
saves the design and keeps the wire contract compatible with later lessons.
Copying its *shape* is right; wholesale-merging the branch is not, since those
commits carry unrelated lesson features.
**Evidence:** `git log -p --all -S'cost_usd' -- server/src/vendor/shared/contracts/platform.ts` → 3b442b6
