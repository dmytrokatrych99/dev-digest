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
