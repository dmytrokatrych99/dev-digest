# FINDINGS column in the PR list

Break each PR's findings down by severity in the PR list, and let a click on a
level open that PR filtered to it.

**Status:** in flight · `server` + `client`
**Date:** 2026-08-04

---

## Why

The design's PR-list artboard carries a **FINDINGS** column between SCORE and
STATUS (`⊙2 ⚠2 💡2`). The app never had it: `COLUMN_KEYS` listed seven columns
and `PrMeta` had no findings field at all.

That was a deliberate narrowing at the time, recorded in two places — the panel
spec's non-goals (`client/specs/findings-severity-filter.md`, "No PR-wide
aggregate") and a matching comment in `server/src/modules/pulls/routes.ts`. This
spec supersedes both: the aggregate is the feature.

The reader's problem is that the list answers "how bad is this PR?" with a single
score ring. A 41 could be one critical or five warnings, and the only way to find
out is to open the PR and scroll each run.

## Goal

Per row: one pill per non-empty severity, carrying that level's count. Clicking a
pill opens the PR's findings tab with that severity preselected.

## Non-goals

- **No hover popover.** The design also shows a findings preview on hover. The
  contract already carries the rows to build it; the component does not exist
  yet. Separate feature.
- **No change to COST.** The reference implementation on
  `origin/lesson-2-lab/skills` also re-based cost on the batch window. That is a
  behaviour change to a shipped column and does not belong here.
- **No new LLM call.** Everything is read from `reviews` + `findings`.

---

## The counting window

A "Review all" fans out N agents within seconds, each writing its own `reviews`
row. Counting only the newest row would show one agent's findings and
under-report the PR.

There is no batch id in the schema, so the batch is approximated by a
`BATCH_WINDOW_MS = 120_000` window anchored on the PR's most recent review:
that review supplies the score, and every review within the window joins it.
Swap for exact grouping if a review-session id is ever added.

This keeps the row coherent — the score ring and the pills describe the same
batch. It is the shape the reference implementation settled on.

## Wire

`PrMeta` gains `findings: z.array(Finding).nullish()` — the findings themselves,
not counts. Counts are derived client-side, which means one implementation
(`client/src/lib/findings.ts`) serves both this column and the PR detail panel,
and the hover popover needs no second contract change. The list is small/capped,
so the payload stays modest.

Both vendor mirrors must be edited: the client copy is a trimmed mirror of the
server's and does not inherit the change.

## Behaviour

**Only non-empty levels get a pill.** A pill reading 0 is a control that filters
into an empty list — the same rule the detail panel's chips follow.

**A PR with no findings reads `—`.** Never reviewed and reviewed-clean are both
`—`; the score ring already distinguishes them (`—` vs a number).

**A pill click must not also follow the row.** The whole row is a click target,
so the pill stops propagation — otherwise the row's navigation races the pill's
and lands on the PR unfiltered.

**A deep-link that a run cannot satisfy degrades to "all".** `?severity=` is
applied to *every* run's panel on the PR, including runs that found nothing at
that level. The panel's existing "vanished level clears the filter" effect
already handles this, so such a run shows its full list rather than an empty one.

## Acceptance criteria

1. A PR whose latest batch has 1 critical + 2 warnings shows two pills, `1` and
   `2`, and no SUGGESTION pill.
2. A PR with no findings shows `—`.
3. Clicking the CRITICAL pill opens `?tab=findings&severity=CRITICAL` and the
   panel lists only critical findings.
4. The pill counts equal the counts on the chips of the PR's findings panel.
5. The row's own navigation does not fire when a pill is clicked.
6. Loading the list and clicking pills issues no LLM call — `agent_runs` gains
   no row.
