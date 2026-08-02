# Insights — `reviewer-core/` (@devdigest/reviewer-core)

Lessons learned while working in this module. Written by the **Engineering
Insights** skill, read by the agent before it starts work here.

Cross-module lessons go in the root `../INSIGHTS.md`.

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
