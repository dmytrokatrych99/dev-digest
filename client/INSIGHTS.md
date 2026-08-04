# Insights — `client/` (@devdigest/web)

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

## 2026-08-03 — `borderColor` and `borderWidth` are shorthands too
**Rubric:** what-doesnt-work
**What happened:** `FindingCard`'s card style carried a comment claiming
"all-longhand (never mix `border` shorthand with `borderLeft`)" and still tripped
React's *"don't mix shorthand and non-shorthand properties"* warning on every
rerender that moved the focus ring. Avoiding the `border:` shorthand is not
enough: `borderColor` and `borderWidth` are themselves shorthands for the four
sides, and pairing either with `borderLeftColor` / `borderLeftWidth` is the same
conflict.
**Insight:** In an inline-style object that sets any `border<Side><Prop>`, spell
out all four sides — `borderTopColor` / `borderRightColor` / `borderBottomColor` —
never `borderColor`. The warning stays invisible until a rerender actually
*changes* the value, so it can sit latent for months and surface the day a new
feature adds a rerender path; a clean console is not evidence the style object is
sound.
**Evidence:** client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/styles.ts:5

## 2026-08-03 — a counter next to a filter has to skip its own filter
**Rubric:** codebase-pattern
**What happened:** The findings panel gained severity counters ("CRITICAL 3")
beside the pre-existing "hide low confidence" toggle. Deriving the counts from
the raw `findings` prop makes a chip read 5 above a list of 4 as soon as the
toggle is on; deriving them from the fully filtered list makes selecting CRITICAL
zero the other two chips and strand the reader with no way back.
**Insight:** A counter rendered next to the control it drives must be computed
from the set with **every other** filter applied but **not its own**. In this
panel that is one named step — `confidentFindings()` — feeding both
`countBySeverity()` and the list, which is what makes "the number on the chip
equals the rows a click produces" testable as a single invariant.
**Evidence:** client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/helpers.ts:9

## 2026-08-04 — the `@/` alias exists, but the majority import style ignores it
**Rubric:** codebase-pattern
**What happened:** `tsconfig.json` has declared `"@/*": ["./src/*"]` since the
start, yet the tree carries ~50 imports with three or more `../` segments against
only ~22 alias imports. Route-colocated components are the worst case: a
component seven levels under `src/app` reaches `src/lib` through seven `../`.
Nothing lints this, so a new file that copies its neighbours inherits the deep
relative path and silently reinforces the wrong side.
**Insight:** Use `@/…` for every import that leaves the current route subtree
(`@/lib/hooks`, `@/components/app-shell`); keep relative paths only for siblings
inside the same folder (`./helpers`, `./constants`) — and never route a sibling
import through the folder's own `index.ts`. Deep relative chains break on any
route rename, which is exactly what App Router folders do when a URL changes;
the counts above mean "match the surrounding file" is misleading advice here.
**Evidence:** client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/FindingCard.tsx:23 (7 levels) vs client/tsconfig.json:23; `grep -rE 'from "(\.\./){3,}' client/src | wc -l`
