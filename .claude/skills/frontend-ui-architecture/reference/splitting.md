# Splitting components and extracting logic

## Contents

- The component folder, file by file
- Splitting triggers and non-triggers
- Recipe 1: pull data out into a hook
- Recipe 2: pull pure logic out of the render
- Recipe 3: split by state ownership (push state down)
- Recipe 4: compose instead of configuring
- Extraction anti-patterns
- Naming

## The component folder, file by file

```
ReviewPanel/
  ReviewPanel.tsx        the component; default + named export match the filename
  index.ts               public API: `export { ReviewPanel } from './ReviewPanel'`
  use-review-panel.ts    data + orchestration hook (only if there is any)
  helpers.ts             pure functions, no React import
  constants.ts           values used by 2+ files in this folder
  styles.ts              style objects / class maps
  ReviewPanel.test.tsx   test beside the thing tested
  _components/           sub-components with exactly one consumer: this folder
```

Add a file the moment it has content — not preemptively. A one-file component is
`ReviewPanel.tsx`, full stop.

Inside the folder, import siblings directly (`./helpers`), never through
`./index.ts`.

## Splitting triggers and non-triggers

**Split when:**

| Trigger | Why |
|---|---|
| ~200+ lines, or 3+ nested conditional branches in JSX | nobody holds it in their head |
| A JSX block owns state nothing else reads | that state re-renders the whole parent for nothing |
| Fetching + orchestration + markup in one body | the markup cannot be tested without network mocks |
| The same shape appears a third time | now the abstraction is informed |
| 5+ props, or props that only exist to be forwarded | the component is doing two jobs |

**Do not split when:**

- only to hit a line target — a 220-line component with one clear job is fine;
- the extracted piece would have one consumer, one prop, and no logic;
- it produces a wrapper that just forwards props;
- the "reusable" component would need a flag argument per caller — that is two
  components wearing a trench coat.

Prefer duplication until the third occurrence. A wrong abstraction costs more than
the copy it replaced.

## Recipe 1: pull data out into a hook

Before — fetching, deriving and rendering in one body:

```tsx
export function ReviewPanel({ prId }: { prId: string }) {
  const { data, isLoading, error } = useQuery({ /* … */ });
  const [severity, setSeverity] = useState<Severity | null>(null);
  const visible = (data?.findings ?? []).filter(f => !severity || f.severity === severity);
  const counts = /* …tally… */;
  if (isLoading) return <Spinner />;
  return (/* 150 lines of JSX */);
}
```

After — a hook owns "what the panel knows", the component owns "what it looks like":

```ts
// use-review-panel.ts
export function useReviewPanel(prId: string) {
  const query = useFindings(prId);              // one hook per endpoint
  const [severity, setSeverity] = useState<Severity | null>(null);
  const findings = query.data?.findings ?? [];
  return {
    ...query,
    severity,
    setSeverity,
    counts: tallyBySeverity(findings),           // pure, from helpers.ts
    visible: filterBySeverity(findings, severity),
  };
}
```

```tsx
// ReviewPanel.tsx
export function ReviewPanel({ prId }: { prId: string }) {
  const { isLoading, error, visible, counts, severity, setSeverity } = useReviewPanel(prId);
  if (isLoading) return <Spinner />;
  if (error) return <ErrorState error={error} />;
  return <FindingsList items={visible} counts={counts} active={severity} onSelect={setSeverity} />;
}
```

What this buys: `FindingsList` is testable with props alone, the hook is testable
with `renderHook`, and the transport can change without touching JSX. This is the
container/presentational split minus the wrapper component — the separation
survived, the extra component did not.

Keep the hook in the component's folder until a second component needs it.

## Recipe 2: pull pure logic out of the render

Anything expressible as input → output leaves the component entirely:

```ts
// helpers.ts — no React import, no props, trivially testable
export function lineLabel(f: Pick<Finding, 'start_line' | 'end_line'>): string {
  return f.start_line === f.end_line ? `${f.start_line}` : `${f.start_line}-${f.end_line}`;
}
```

A `switch` over domain values, a formatting rule, a sort comparator, a mapping
table — none of them belong in a component body. If the function needs no hooks,
it must not be a hook and must not start with `use`.

## Recipe 3: split by state ownership (push state down)

If a subtree owns state that the parent never reads, extracting that subtree makes
the update local:

```tsx
// 🔴 typing in the composer re-renders the whole file list
function FileCard() {
  const [draft, setDraft] = useState('');
  return <><DiffLines … /><textarea value={draft} onChange={…} /></>;
}

// ✅ state lives where it is used
function FileCard() {
  return <><DiffLines … /><CommentComposer onSubmit={…} /></>;
}
```

The mirror rule: state read by two siblings moves up to their closest common
parent — no higher. Lift for correctness, colocate back for everything else.

## Recipe 4: compose instead of configuring

When a component grows flags (`showHeader`, `variant`, `withFooter`), it is being
configured, not used. Take children instead:

```tsx
// 🔴 grows a flag per caller
<Card title="Findings" showBadge badgeCount={3} collapsible dense />

// ✅ callers assemble what they need
<Card>
  <Card.Header>Findings <Badge>{3}</Badge></Card.Header>
  <Card.Body>…</Card.Body>
</Card>
```

Composition also kills prop drilling: pass a rendered subtree down as `children`
instead of threading the data three levels to build it at the bottom.

## Extraction anti-patterns

| Anti-pattern | Do instead |
|---|---|
| `useMount`, `useUpdateEffect`, `useFetchData` — generic lifecycle wrappers | name the hook for the use case: `useChatRoom`, `useReviewRun` |
| A hook that returns another hook's result renamed | delete it, call the hook |
| Extracting to `src/utils/` on first reuse | keep it colocated until the third consumer |
| A "shared" hook with a hardcoded field name | it is not shared — parameterize or leave it local |
| Component that only calls a hook and returns `null` | call the hook where it is needed |
| Splitting one component into six files that are always read together | one file, clear sections |

## Naming

- Component file = component name, PascalCase (`FindingCard.tsx`). One component
  per file; small private helpers in the same file are fine.
- Folders kebab-case; non-component modules kebab-case (`use-review-panel.ts`,
  `github-urls.ts`).
- Hooks: `use` + concrete use case. If it calls no hooks, it is not a hook.
- Never `data`, `manager`, `processor`, `helper` as a *module* name — say what
  domain it serves.
