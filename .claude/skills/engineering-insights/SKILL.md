---
name: engineering-insights
description: Captures a durable engineering lesson into the INSIGHTS.md of the module the work touched (client, server, reviewer-core, e2e, or root for cross-cutting). Use at the end of any session that hit a problem, made a decision, or turned up something non-obvious, and immediately mid-task when something surprising happens — a failure whose cause was not where it looked, a convention discovered the hard way, a tool behaving unlike its docs. Also use when asked to record, capture or write up a lesson, learning, insight or gotcha.
---

# Engineering Insights

Write down what this session learned, so the next session starts knowing it.

The read side of this loop already exists: every module's `CLAUDE.md` tells the
agent to read that module's `INSIGHTS.md` before starting work. This skill is the
write side.

## Where the entry goes

One entry, one file — never copies in two.

| Work touched                                          | File                        |
|-------------------------------------------------------|-----------------------------|
| `client/**`                                            | `client/INSIGHTS.md`        |
| `server/**`                                            | `server/INSIGHTS.md`        |
| `reviewer-core/**`                                     | `reviewer-core/INSIGHTS.md` |
| `e2e/**`                                               | `e2e/INSIGHTS.md`           |
| two or more modules, **or** anything outside those four dirs — `scripts/`, `docs/`, `design/`, `specs/`, `.github/`, `.claude/`, `docker-compose*.yml`, root docs | `INSIGHTS.md` (root) |

When one module clearly owns the lesson, it goes there even if the fix spanned
files elsewhere. Root is for lessons that stay true no matter which module you
are in.

## Rubrics

Every entry carries exactly one:

| Rubric             | For                                                        |
|--------------------|------------------------------------------------------------|
| `what-works`       | an approach that worked and should be reused here           |
| `what-doesnt-work` | a dead end or antipattern — **the most valuable rubric, and the one that gets skipped** |
| `codebase-pattern` | a convention or architectural decision, with the *why*      |
| `tool-quirk`       | a dependency, script or environment behaving unlike its docs |
| `recurring-error`  | an error hit twice or more, plus the fix                    |
| `open-question`    | unresolved; what the next session should pick up            |

## Where the lessons come from

Scan the session in this order — the top of the list is where the real signal is:

1. **Corrections from the user.** Every "no, do it this way" is a rule this repo
   holds and the codebase never stated. Highest value, easiest to forget.
2. **The fix that was not where the symptom was.** A CORS error caused by a port
   mismatch, a missing PR caused by an absent token — record the causal link.
3. **The same error hit twice**, and what finally cleared it.
4. **An approach that was tried and abandoned**, plus why it could not work here.
5. **A convention discovered by breaking it** — a rule the code assumes silently.

## Workflow

1. **Draft the candidates.** One lesson per candidate. Two candidates that share a
   root cause are one lesson — merge them before going further, or the same fact
   lands in the file twice under two titles. **At most three entries per run** —
   if more survive the tests, keep the three strongest and drop the rest; they
   were the weakest for a reason.
2. **Apply the two tests** below. Most candidates fail them; that is the point.
3. **Route** each survivor to exactly one file, per the table above.
4. **Check for duplicates** — see *Never write the same thing twice*. Read the
   files before deciding, never from memory of what "should" be in them.
5. **Append** — see *Never overwrite*. The command there cannot damage existing
   content; nothing else may be used.
6. **Verify** the file only grew, with the check below. If anything was removed,
   restore it immediately (`git checkout -- <file>` for tracked files) and retry.
7. **Report** what was written and where, in one line, so it can be spot-checked.
   These entries are a draft under review, not a verified record.

## Never overwrite

Every `INSIGHTS.md` is append-only. Existing entries are other sessions' work —
including sessions on other branches, whose entries must survive a merge.

**Append with a quoted heredoc.** It touches no existing byte:

```bash
cat >> server/INSIGHTS.md <<'ENTRY'

## 2026-08-02 — short title
**Rubric:** tool-quirk
**What happened:** ...
**Insight:** ...
**Evidence:** server/src/platform/config.ts:31
ENTRY
```

The blank first line inside the heredoc separates the entry from what precedes it.
Quote the `ENTRY` delimiter so backticks and `$` in the text stay literal.

**Never** use `Write` on an `INSIGHTS.md` — it replaces the whole file, and a file
that already holds twenty entries comes back holding one. **Never** use `Edit` to
insert above an existing entry, renumber, reword, tidy or delete one, however
outdated it looks — a superseded lesson is corrected by a *new* entry, never by
editing the old one.

Verify before reporting:

```bash
git diff --numstat -- server/INSIGHTS.md   # must read "N	0	server/INSIGHTS.md"
```

A non-zero deletion count means something was overwritten — restore and retry. If
the file is untracked, compare `wc -l` before and after instead: it must only grow.

## Never write the same thing twice

Before appending, read the **target file and the root `INSIGHTS.md`** (a lesson
already recorded as cross-cutting must not be repeated inside a module, and the
reverse). Then grep both for the concrete nouns in the candidate — the symbol,
file, command or error string, not the prose:

```bash
grep -in "vendor/shared\|testcontainers" INSIGHTS.md server/INSIGHTS.md
```

Judge by the actionable rule, not the wording — two entries that tell the next
session to do the same thing are duplicates even if they share no vocabulary.

| What you find                                    | What to do                                                   |
|--------------------------------------------------|--------------------------------------------------------------|
| Same rule, already there                          | Write nothing. Say it was already recorded, and where.       |
| Same area, but a genuinely new rule               | New entry. Name the earlier one in `What happened` so both read as a pair. |
| Old entry is now wrong or too narrow              | New entry, `Insight` opening with `Supersedes "<old title>":` — the old entry stays untouched. |
| Same lesson, but it belongs in another file       | Write only in the file the routing table picks. Never both.  |

Within one run: after routing, compare the candidates against each other one last
time. Same evidence line in two entries is a duplicate you have not merged yet.

## Entry format

```markdown
## YYYY-MM-DD — short title
**Rubric:** what-doesnt-work
**What happened:** one or two sentences of context.
**Insight:** the durable lesson, phrased so it applies next time.
**Evidence:** server/src/modules/pulls/routes.ts:41
```

`Evidence` is mandatory — a `file:line`, a command, or an error string. An entry
nobody can check is an entry nobody will trust.

## The two tests

**Cold-read:** an agent that reads this entry with no other context knows what to
do or avoid, without asking a follow-up.

**Non-obvious:** if `CLAUDE.md`, a README, the types or the linter already say it,
it does not go here.

✗ "Careful with the vendored files."
✓ "`client/src/vendor/shared` is a trimmed subset of `server/src/vendor/shared`,
not a mirror — adding a field to the server contract does not surface it in the
client. Copy it across by hand and re-run the client typecheck.
(`client/src/vendor/shared/adapters.ts:1`)"

✗ "Tests can be flaky."
✓ "`*.it.test.ts` boot a real Postgres via testcontainers and will not run in the
same pass as the hermetic suite — a mixed run fails at container startup, not at
an assertion. Run one kind at a time (`TESTING.md`)."

## Do not write

- Trivial edits — a renamed variable, a bumped patch version, a config tweak that
  worked first try.
- Anything `CLAUDE.md` already states. Restating it doubles the maintenance and
  halves the signal.
- Generic language or framework advice ("prefer async/await", "Promises can be
  tricky"). If it were true in any repo, it belongs in a blog post.
- Session narration ("today we refactored the diff viewer"). Entries are lessons,
  not a log.

Volume is not the goal. A session that produced nothing non-obvious writes nothing.

## When to run

- **At wrap-up** — end of any session past ~30 minutes that involved a problem, a
  decision or a discovery.
- **As you go** — the moment something surprises you, while the detail is still
  exact. Do not save it for the end and reconstruct it from memory.

Auto-triggering from the description alone is not reliable; invoking
`/engineering-insights` by hand is the dependable path until a Stop-hook fires it
automatically.

## Upkeep

Each `INSIGHTS.md` is read every session, so it has to stay short. Past ~150 lines,
fold the settled parts into that module's `docs/` and leave a pointer in their
place. Delete nothing that is still true.
