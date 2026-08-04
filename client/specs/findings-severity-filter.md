# Findings severity counters + filter

Show the severity breakdown of a review run's findings, and let a click on a
level narrow the list to it.

**Status:** in flight · `client` only
**Date:** 2026-08-03

---

## Why

Findings on the PR page are grouped by run: each `ReviewRunAccordion` renders its
own `FindingsPanel`, and that panel's toolbar carries exactly one control — the
"Hide low confidence" toggle (`FindingsPanel.tsx:50`). The accordion header
summarises a run as `N findings · M blockers`
(`ReviewRunAccordion.tsx:100-103`), which answers "is anything blocking?" but not
"what is the shape of this run?".

To learn that a run is 3 critical / 5 warning / 2 suggestion, a reader has to
scroll the whole list and count severity badges by eye. And having counted, there
is no way to act on it: a reader who only wants the criticals still scrolls past
everything else.

## Goal

Above each run's finding list: `All 10 · 3 CRITICAL · 5 WARNING · 2 SUGGESTION`.
Clicking a level leaves only that level's findings in the list; clicking it again
(or `All`) restores the full list.

## Non-goals

- **No new data.** Every number is derived from `review.findings`, which the
  panel already receives as a prop. No new endpoint, no contract change, no
  server work — and emphatically no new LLM call.
- **No PR-wide aggregate.** The counters describe one run. A row summing every
  run on the PR would sit above accordions whose contents it cannot filter
  without lifting state into `FindingsTab`; that is a separate feature.
  *(Superseded 2026-08-04 by `../../specs/findings-list-column.md`, which builds
  the aggregate in the PR **list** rather than above the accordions, and reaches
  the panel through an `initialSeverity` prop instead of lifted state.)*
- **No URL persistence.** The filter is view state, like `hideLow` beside it. It
  resets when the accordion unmounts, and does not survive a reload.
- **No new severity levels.** The contract enumerates exactly three
  (`Severity`, `contracts/findings.ts:11`). `INFO` appears in the UI tokens and
  in `SEVERITY_ORDER`, but no finding can carry it — it gets no chip.

---

## UI

The chips go on the left of the existing toolbar; the "Hide low confidence"
toggle keeps its place on the right (it is pushed there by `marginLeft: auto`,
so it needs no change).

```
┌ security-reviewer · request changes · 10 findings · 3 blockers ─────────┐
│                                                                         │
│  [All 10] [⛔ CRITICAL 3] [⚠ WARNING 5] [💡 SUGGESTION 2]  Hide low ( )  │
│  ─────────────────────────────────────────────────────────────────────  │
│  ▎CRITICAL   Hardcoded secret                        src/config.ts:11   │
│  ▎CRITICAL   SQL injection via string concat         src/db.ts:42       │
└─────────────────────────────────────────────────────────────────────────┘
```

Rendered with the existing `Chip` primitive
(`src/vendor/ui/primitives/Chip.tsx`), which already takes `active`, `onClick`,
`count`, `icon` and `color`; colour and icon per level come from the `SEV`
tokens (`src/vendor/ui/primitives/tokens.ts:6`). Nothing is added to `vendor/`.

## Behaviour

**Counters are computed after "hide low confidence", before the severity
filter.** This is the whole correctness story of the feature: with the toggle on,
a WARNING chip reading 5 above a list of 4 rows is a bug, so the confidence
filter has to be applied to the counting set too. The severity filter, by
contrast, must *not* feed back into the counts — otherwise selecting CRITICAL
would zero the other two chips and strand the reader with no way back.

**Only non-empty levels get a chip.** A chip reading 0 is a control that filters
into an empty list. `All` is always present and carries the total.

**Dismissed findings count.** They stay in the list (struck through, dimmed —
`FindingCard`), so excluding them from the counters would break the
counter-equals-list guarantee. This is deliberately a different number from the
accordion header's `blockers`, which does exclude dismissed
(`ReviewRunAccordion.tsx:60`) because it answers a different question.

**Selecting resets keyboard focus.** `j`/`k` navigation indexes into the shown
list (`FindingsPanel.tsx:38`); after a filter narrows that list the old index can
point past its end, so choosing a level resets the focus to the first card.

**A vanished level clears the filter.** If "hide low confidence" is switched on
while a level is selected and it removes the last finding of that level, the
filter falls back to `All` rather than leaving an empty list under a chip that is
no longer rendered.

## Acceptance criteria

1. A run with 3 critical / 5 warning / 2 suggestion findings shows `All 10`,
   `CRITICAL 3`, `WARNING 5`, `SUGGESTION 2`.
2. Clicking `CRITICAL` leaves exactly 3 cards, all of them critical.
3. Clicking the active chip again, or `All`, restores all 10.
4. With "hide low confidence" on, every chip's number equals the number of cards
   a click on it produces.
5. A severity with no findings in the run renders no chip.
6. No network request and no LLM call is issued by any of the above — the server
   log stays silent while the chips are clicked.
