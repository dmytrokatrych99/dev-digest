# Insights — `server/` (@devdigest/api)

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

## 2026-08-05 — this codebase's first `db.transaction` needed the deciding read moved inside it
**Rubric:** what-doesnt-work
**What happened:** `SkillsRepository.update()` — the first use of `db.transaction`
anywhere in `server/` — originally read the skill's current row (to decide
whether the body changed and compute `nextVersion`) *before* opening the
transaction, then wrote inside it. Two concurrent `PUT /skills/:id` calls both
read the same starting version, both computed the same `nextVersion`, and raced:
Postgres has no compare-and-swap on a plain `UPDATE`, so the second transaction's
write to `skills.version`/`body` won unconditionally while its `skill_versions`
insert collided on the `(skill_id, version)` primary key — and was silently
dropped under `.onConflictDoNothing()`. Nothing failed loudly; `skills.body` and
the "current" `skill_versions` snapshot just quietly disagreed. TypeScript,
Drizzle's types and the linter all accept this code as written — a
read-then-transact split compiles fine and passes any test that doesn't fire two
updates concurrently.
**Insight:** When a transaction's write depends on a value read from the same
row, take that read **inside** the transaction under a row lock
(`.for('update')` in Drizzle — `SELECT ... FOR UPDATE`), never before
`db.transaction()` opens. The lock serializes concurrent callers: the second one
blocks until the first commits, then reads the *committed* value and computes
its own bump from there. Also drop `.onConflictDoNothing()` on any insert that a
correct lock should make impossible to collide — under the lock, a PK collision
can only mean a real bug, and it should abort the transaction instead of
vanishing. Apply this to every future `db.transaction` in this codebase, not
just this one.
**Evidence:** server/src/modules/skills/repository.ts:82-135 (commit e4bfb0d); server/test/skills.it.test.ts (concurrent-update test)
