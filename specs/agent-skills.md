
# Agent skills

Reusable review rules, authored once and attached to many agents.

**Status:** in flight · spans `server` + `client` + `e2e`
**Date:** 2026-08-04

---

## Why

An agent today carries exactly one piece of reviewing knowledge: its
`system_prompt`. Two agents that should apply the same rubric each keep their own
copy of it, and improving the rubric means editing every agent that has it.

Everything needed to fix that is already in the repo, unconnected:

- `skills`, `skill_versions` and `agent_skills` exist in the schema and were
  created by the first migration (`server/src/db/migrations/0000_init.sql:308`,
  `:316`, `:19`). All three are empty and nothing reads them.
- The agent side of the link is finished: `GET`/`POST /agents/:id/skills`
  (`server/src/modules/agents/routes.ts:145`, `:152`) and
  `AgentsRepository.linkedSkills` / `setSkills` / `linkSkill` / `unlinkSkill`
  (`server/src/modules/agents/repository.ts:192`).
- The engine already accepts skills: `ReviewInput.skills?: string[]` — *resolved
  bodies, not slugs* (`reviewer-core/src/review/run.ts:55`) — and
  `assemblePrompt` renders them as a `## Skills / rules` section
  (`reviewer-core/src/prompt.ts:109`) and records them on the trace
  (`:131`).
- The contracts `Skill`, `SkillType`, `SkillSource` and `AgentSkillLink` exist in
  both vendor mirrors (`*/src/vendor/shared/contracts/knowledge.ts:114`).
- The UI copy exists: `client/messages/en/skills.json` (list, drawer, preview),
  `agents.json` `editor.tabs.skills` and the `skills.*` block (`:90`),
  `shell.json` `nav.skills`. `activeKeyFor` already maps `/skills` →
  `"skills"` (`client/src/components/app-shell/helpers.ts:33`) and `AgentCard`
  already takes an unused `skillCount` prop.

What is missing is the middle: a skills module, the two screens, and six lines in
the run executor. This spec is that middle.

## Goal

A user can write a rule once, see its edit history, and attach it to any number
of agents — and a review run provably sends that rule's current text to the
model, in the order the user chose.

## Non-goals

- **No import from URL, no community catalog.** `skills.json` ships copy for both
  (`page.menu.fromUrl`, `page.menu.community`, the `url`/`community` blocks). It
  stays unused. A URL fetcher is a server-side network egress with its own
  SSRF/vetting design; the community catalog needs a source of truth we do not
  have. `SkillSource` keeps its four values; this feature only ever writes
  `manual`.
- **No skill Stats tab**, no `GET /skills/:id/stats`. Usage counts per skill and
  findings-by-category need a join through `reviews`/`findings` that only pays off
  once several agents share skills.
- **No per-run pinning of skill versions.** A run records *which* skills an agent
  had (`agent_versions.configJson.skills` holds ids) but not the body text those
  skills had at the time. An eval replayed after a skill edit therefore replays
  today's text, not the text that produced the original findings. Accepted
  trade-off: fixing it means a new `run_skills` table plus trace changes, and
  nothing in the studio replays runs yet.
- **No `message` column on `skill_versions`.** A "what changed" note per version
  is desirable and costs a migration; the Versions tab works without it. Adding
  it later is one `pnpm db:generate`.
- **No skill execution of any kind.** See the invariant below.
- **No new LLM calls, no new dependency.** The Preview tab uses the `Markdown`
  primitive already in `@devdigest/ui`.

---

## The invariant: a skill is text

A skill has no runtime. It cannot call a tool, read a file, fetch a URL, run a
script, or be executed. Its only effect on the world is that its `body` string is
concatenated into the `## Skills / rules` section of the user message.

Consequences that the design must preserve:

- A skill never influences `provider`, `model`, `strategy`, `ci_fail_on` or
  `repo_intel`. Those live on the agent and are untouched by this feature.
- `body` is a `text` column. Exactly one code path reads it for review purposes —
  the executor's `skills: string[]` argument. No `eval`, no template engine, no
  interpolation of DB values into it.
- The body is authored by the user in this workspace, so it is passed as
  instructions, not wrapped as untrusted data. That is deliberate and is the
  difference between a skill and a PR description: `assemblePrompt` wraps the
  diff, the PR body, specs, the repo map and callers in untrusted delimiters, and
  does not wrap skills. If sourcing skills from URLs or the community catalog is
  ever built, that decision must be revisited *there*, together with the
  `needs vetting` affordance `skills.json` already has copy for.

---

## Data model

No migration. The three tables exist with the shape this feature needs:

```ts
// server/src/db/schema/skills.ts
skills        { id, workspaceId, name, description, type, source, body,
                enabled, version, evidenceFiles, createdAt }
skillVersions { skillId, version, body, createdAt }   PK (skillId, version)

// server/src/db/schema/agents.ts:51
agentSkills   { agentId, skillId, order }             PK (agentId, skillId)
```

`skills.body` is the **current** body and `skills.version` is its version number.
`skill_versions` holds **every** version including the current one, so a freshly
created skill already has one row (v1) and the Versions tab is never empty for a
skill that exists.

`evidence_files` stays `null` throughout — it belongs to the convention-extraction
feature that would populate `source: 'extracted'`.

Two rows in `server/src/db/rows.ts`:

```ts
export type SkillRow = typeof t.skills.$inferSelect;
export type SkillVersionRow = typeof t.skillVersions.$inferSelect;
```

### Versioning rules

| Action | `skills.version` | `skill_versions` |
|---|---|---|
| `POST /skills` | `1` | insert v1 with the same body |
| `PUT` changing `body` | `+1` | insert the new version |
| `PUT` changing only `name`/`description`/`type`/`enabled` | unchanged | untouched |
| `PUT` with a `body` equal to the current one | unchanged | untouched |
| `POST /skills/:id/restore` with a body ≠ current | `+1` | insert the new version |
| `POST /skills/:id/restore` with a body = current | unchanged | untouched |

Two invariants follow, and both are tested:

1. **History is append-only.** A restore never rewrites or deletes a version; it
   creates a new one carrying the old text. `skill_versions` rows are immutable.
2. **`skills.version` equals `MAX(skill_versions.version)`** for that skill, at
   all times. Create and every body change happen inside one
   `db.transaction(...)`, so a crash between the two writes cannot break it —
   and on the update path the row is read **inside** that transaction under
   `SELECT … FOR UPDATE`, because a transaction alone does not save an invariant
   whose next version was decided from a read taken before it opened. Two
   concurrent updates to one skill would otherwise both claim the same version
   number, and the loser's snapshot insert would collide with the
   `(skill_id, version)` primary key. That collision must surface, not be
   swallowed: no `onConflictDoNothing` on the snapshot insert.

Version numbers are dense and monotonic (1, 2, 3, …) and never reused, which is
what lets the UI address a version by number alone.

---

## Server

A new module, same anatomy as every other one — `routes → service → repository`,
plus pure `helpers.ts` and `constants.ts`. One import and one line in
`server/src/modules/index.ts`.

```
server/src/modules/skills/
  routes.ts       Fastify plugin: Zod at the edge, no DB access
  service.ts      versioning rules, import parsing, workspace scoping
  repository.ts   skills + skill_versions data access
  helpers.ts      pure: row→DTO, import parsing, name derivation
  constants.ts    INITIAL_SKILL_VERSION, DEFAULT_SKILL_TYPE, size caps
```

### API surface

| Method | Path | Body / params | Returns |
|---|---|---|---|
| `GET` | `/skills` | — | `Skill[]`, workspace-scoped |
| `POST` | `/skills/import` | `{ filename, content }` | `SkillImportPreview` — **persists nothing** |
| `GET` | `/skills/:id` | uuid | `Skill` · 404 |
| `POST` | `/skills` | `{ name?, description?, type?, body, enabled? }` | `Skill` · 201 |
| `PUT` | `/skills/:id` | any subset of the above | `Skill` · 404 |
| `DELETE` | `/skills/:id` | uuid | `{ ok: true }` · 404 |
| `GET` | `/skills/:id/versions` | uuid | `SkillVersion[]`, newest first · 404 |
| `POST` | `/skills/:id/restore` | `{ version }` | `Skill` · 404 |

Notes that are not optional:

- **`POST /skills/import` must be registered before `/skills/:id`.** Fastify
  matches in registration order; declared the other way round, `import` is fed to
  `IdParams` and every import returns 422. Same trap the agents module avoids by
  giving `/providers/:id` its own schema
  (`server/src/modules/agents/routes.ts:11`).
- **Every handler resolves `workspaceId` via `getContext`** and every repository
  method filters on it. A `GET`/`PUT`/`DELETE` for a skill in another workspace is
  a 404, never a 403 — matching `AgentsService.listVersions`
  (`server/src/modules/agents/service.ts:116`).
- **`/versions` returns bodies.** The Versions tab diffs two versions
  client-side, so there is no `/versions/:version` endpoint and no server-side
  diff.
- `name` is optional on `POST /skills`: when it is absent or blank the service
  derives it from the body (see below), which is what `skills.json`
  `file.nameHint` already promises the user.
- Defaults on create: `type: 'custom'`, `source: 'manual'`, `enabled: true`,
  `description: ''`.

### Size caps

In `constants.ts`, enforced by Zod at the route so a bad request is a 422 and
never a truncated prompt:

```ts
export const MAX_SKILL_BODY_CHARS = 32_000;    // one skill
export const MAX_IMPORT_CHARS = 200_000;       // POST /skills/import content
export const MAX_TOTAL_SKILL_CHARS = 60_000;   // injected per review call
```

### Import parsing

`POST /skills/import` is stateless: it parses and returns a preview, and the
client persists it with a normal `POST /skills`. All parsing is pure functions in
`helpers.ts`, unit-tested without a DB:

1. `filename` must end in `.md`, `.markdown` or `.txt` → otherwise
   `ValidationError` (422, `validation_error`).
2. A leading YAML front-matter block (`---` … `---`) is stripped. If it carries
   `name:` or `description:`, those win — that is the `SKILL.md` shape this repo
   uses for its own skills, so a Claude skill file imports cleanly.
3. Otherwise `name` comes from the first ATX heading (`# Foo` → `Foo`), trimmed;
   with no heading, from the filename minus its extension.
4. Otherwise `description` is the first non-empty line that is not a heading,
   truncated to 200 characters.
5. `body` is the content after front-matter removal, trimmed, and truncated to
   `MAX_SKILL_BODY_CHARS`.
6. `type` is always `'custom'` — inferring a type from prose would be a guess
   presented as a fact, and the user picks it in the drawer anyway.
7. Anything the parse had to do to the input is reported in `warnings: string[]`
   (front-matter stripped, body truncated, name derived from filename). The
   drawer shows them; nothing is silently altered.

### Prompt injection

Six lines in `ReviewRunExecutor.runOneAgent`, immediately before the
`reviewPullRequest` call (`server/src/modules/reviews/run-executor.ts:184`):

```ts
// Skills are text, in the order the user linked them. Disabled ones are skipped.
const linked = await this.container.agentsRepo.linkedSkills(agent.id);
const { bodies, dropped } = clampSkillBodies(
  linked.filter((l) => l.skill.enabled).map((l) => ({ name: l.skill.name, body: l.skill.body })),
);
if (bodies.length) runLog.info(`skills: ${bodies.length} attached`);
if (dropped.length) runLog.warn(`skills: dropped over budget — ${dropped.join(', ')}`);
```

and `...(bodies.length ? { skills: bodies } : {})` in the input object.

- `linkedSkills` already orders by `agent_skills.order` ascending
  (`server/src/modules/agents/repository.ts:198`), so link order is prompt order.
- Disabled skills are excluded. Disabling a skill is the kill switch for every
  agent using it.
- `clampSkillBodies` is pure, lives in `modules/reviews/helpers.ts`, and has this
  exact shape:

  ```ts
  export function clampSkillBodies(
    skills: { name: string; body: string }[],
    max = MAX_TOTAL_SKILL_CHARS,
  ): { bodies: string[]; dropped: string[] }
  ```

  It accumulates bodies in order while the running total stays within `max`, and
  returns the names of every skill it had to leave out. Deterministic — no partial
  bodies, no reordering — because a silently truncated rubric is worse than a
  missing one.
- **No container or platform change.** `container.agentsRepo` already exists
  (`server/src/platform/container.ts:96`) and already exposes `linkedSkills`.
- The trace needs no work: the success path already persists
  `prompt_assembly: outcome.assembly` (`run-executor.ts:273`) and
  `assemblePrompt` fills `assembly.skills` with the joined block
  (`reviewer-core/src/prompt.ts:131`). The Run Trace Drawer's SKILLS section
  starts showing real content the moment bodies are passed. The failure paths keep
  `skills: null` (`run-executor.ts:427`) — a run that never assembled a prompt
  injected nothing.

### Agent versioning when links change

`agent_versions.configJson.skills` already snapshots the linked ids
(`server/src/modules/agents/repository.ts:149`), but nothing bumps the version
when only the links change: `isConfigChange` looks at agent columns only
(`server/src/modules/agents/helpers.ts`). The snapshot for v*N* therefore silently
changes meaning when skills are re-linked.

Fix, in `AgentsRepository`:

- Extract the version-bump-and-snapshot step into one private method used by both
  `update` and the link mutations.
- `setSkills` and `linkSkill` (and `unlinkSkill`) become version-bumping: replace
  the links, then `version + 1` and a fresh `agent_versions` row whose
  `configJson.skills` is the new ordered id list. One transaction.
- Re-linking the *same* ordered set is a no-op: compare the resulting id array to
  the previous one and skip the bump. Otherwise every visit to the Skills tab that
  re-saves an unchanged selection inflates the history.

`POST /agents/:id/skills` keeps returning `AgentSkillLink[]`; the client
invalidates the agent query to pick up the new version number.

### Contracts

Additions to `contracts/knowledge.ts`, in **both** mirrors —
`server/src/vendor/shared/` and `client/src/vendor/shared/`. The server copy is a
superset, so each edit is deliberate.

```ts
export const SkillVersion = z.object({
  skill_id: z.string(),
  version: z.number().int(),
  body: z.string(),
  created_at: z.string(),
});

export const SkillImportPreview = z.object({
  name: z.string(),
  description: z.string(),
  type: SkillType,
  body: z.string(),
  warnings: z.array(z.string()),
});
```

And one field on the existing `Agent` schema, which lights up the `skillCount`
prop `AgentCard` already has:

```ts
// contracts/knowledge.ts — Agent
skill_count: z.number().int().default(0),
```

`.default(0)` rather than required: `Agent` is also constructed by the CI runner,
which does not count links. `AgentsRepository.list` and `getById` gain a grouped
`count(agent_skills.skill_id)` — one extra query for the list, not one per agent.

Because `toAgentDto(row)` maps a single row and a row has no count, the count
travels as a second argument with a safe default, and the service passes it:

```ts
// modules/agents/helpers.ts
export function toAgentDto(row: AgentRow, skillCount = 0): Agent
```

Every existing caller keeps compiling and reports `0` until it is updated; the two
callers that matter (`AgentsService.list`, `AgentsService.get`) pass the real
count.

---

## Client

REST only, one hook per endpoint, colocation as in `app/agents/`
(`_components/<Name>/{Name.tsx, constants.ts, styles.ts, helpers.ts, index.ts}`).

```
app/skills/page.tsx                              thin route entry → <SkillsListView/>
app/skills/_components/SkillsListView/           search + list + empty state + drawer trigger
app/skills/_components/SkillCard/                name, type badge, enabled toggle, delete
app/skills/_components/ImportDrawer/             tabs: Create | From file
app/skills/[id]/page.tsx                         → <SkillEditor/>, tab in ?tab=
app/skills/[id]/_components/SkillEditor/         Tabs bar + body
  _components/ConfigTab/                         name, description, type, enabled, body, Save
  _components/PreviewTab/                        <Markdown> of the current body
  _components/VersionsTab/                       history, diff vs current, restore
app/agents/[id]/_components/AgentEditor/_components/SkillsTab/   attach / detach / reorder
lib/hooks/skills.ts                              (+ one line in lib/hooks/index.ts)
```

### Hooks

`lib/hooks/skills.ts`: `useSkills`, `useSkill(id)`, `useCreateSkill`,
`useUpdateSkill`, `useDeleteSkill`, `useSkillVersions(id)`,
`useRestoreSkillVersion`, `useImportSkillPreview` (a mutation — it posts).
`lib/hooks/agents.ts` gains `useAgentSkills(agentId)` and
`useSetAgentSkills(agentId)`.

Cache keys: `["skills"]`, `["skill", id]`, `["skill-versions", id]`,
`["agent-skills", agentId]`. A successful save invalidates `["skills"]`,
`["skill", id]` and `["skill-versions", id]` — the version number in the header
must not lag behind the history list. `useSetAgentSkills` invalidates
`["agent-skills", agentId]`, `["agent", agentId]` and `["agents"]` (the version
and the card counts change).

### Screens

**Skills list** — search over name/description, `SkillCard` per skill with its
type badge, `Enabled`/`Disabled` state and a delete action guarded by
`window.confirm` (the pattern `AgentCard` uses). Empty state and copy come from
`skills.json` `page.empty.*`. The "Add Skill" button opens the drawer.

**Import drawer** — two tabs. *Create* is a name + body form posting straight to
`POST /skills`. *From file* takes a `.md` via a file input (read in the browser)
or pasted text, posts it to `POST /skills/import`, and shows the returned
preview — name, description, type picker, body — plus any `warnings`, with a Save
that posts the (possibly edited) preview to `POST /skills`. Nothing is persisted
until Save.

**Skill editor** — three tabs, state in `?tab=` like the agent editor.
*Config* edits name/description/type/enabled/body with a dirty indicator and a
Save that reports the resulting version (`preview.version`, `"v{version}"`).
*Preview* renders the body through `Markdown` under the caption "rendered as the
reviewing agent receives it" — this is the honest answer to "what does the model
actually get". *Versions* lists versions newest-first with their timestamps, a
`Current` marker on the newest, a Diff toggle per row, and Restore behind a
confirm that spells out the consequence ("this creates a new version with the old
body").

The diff is computed on the client — both bodies are already in the
`/versions` response, so no endpoint and no library is involved.
`VersionsTab/helpers.ts` owns it:

```ts
/** Same vocabulary as the diff viewer's line kinds: context / added / deleted. */
export type SkillDiffLine = { text: string; kind: "ctx" | "add" | "del" };
/** Line-level diff of `from` (an older body) against `to` (the current body). */
export function diffLines(from: string, to: string): SkillDiffLine[]
```

Implemented as a standard LCS over the two line arrays, walked back to emit `del`
for lines only in `from` and `add` for lines only in `to`. Rendered in the `mono`
class with the same CSS variables the diff viewer uses —
`var(--code-add)` / `var(--code-del)` for the row background and
`var(--code-add-text)` / `var(--code-del-text)` for the sign column
(`client/src/components/diff-viewer/styles.ts:80`) — so a skill diff and a code
diff read identically. It is a pure function, so it is unit-tested directly rather
than through the component.

**Agent editor → Skills tab** — `TABS` in
`app/agents/[id]/_components/AgentEditor/constants.ts` gains
`{ key: "skills", labelKey: "editor.tabs.skills", icon: "Sparkles" }`,
`VALID_TABS` in `app/agents/[id]/page.tsx` gains `"skills"`, and
`AgentEditor.tsx` starts switching on `tab` instead of always rendering
`ConfigTab`. The tab lists every workspace skill with a toggle for attached/not,
drag-free reorder via up/down controls on attached rows, and the header count
`"{linked} of {total} enabled"`. Copy is already in `agents.json` `skills.*`
(`:90`), including the order hint. Saving posts the ordered `skill_ids` array to
`POST /agents/:id/skills`.

### Navigation

`client/src/vendor/ui/nav.ts` gains one item in the `WORKSPACE` group:

```ts
{ key: "skills", label: "Skills", icon: "Sparkles", href: "/skills", gKey: "s" },
```

This is a **deliberate exception to the `*/src/vendor/**` do-not-touch rule** in
the root `CLAUDE.md`, taken because `NAV` is a hard-coded const with no injection
point (`ShellContext` has no nav field) and because the rest of the app already
anticipates the item: `shell.json` carries `nav.skills`, `activeKeyFor` maps
`/skills`, and the command palette and `g`-nav are both generated from `NAV`, so
any other route to the screen would leave both without it. `SHORTCUTS` gains the
matching `g s` row so the shortcuts help stays truthful. The exception is recorded
in `INSIGHTS.md` when the work lands.

### i18n

`skills.json` covers the list, drawer and preview. Add a `detail.editor` block
for the editor's tabs, the Config form, the Preview caption and the Versions tab
(labels, `restoreConfirm`, empty state). No new namespace; no inline strings in
JSX.

---

## Seed

`server/src/db/seed-skills.ts`, a sibling of `seed-prompts.ts`, exports the four
bodies plus `TEST_QUALITY_REVIEWER_PROMPT`. `seed.ts` inserts, idempotently by
name (the existing pattern: select by `workspaceId` + `name`, insert when absent):

| Skill | Type | What it rules on |
|---|---|---|
| `test-naming-and-structure` | `rubric` | one behaviour per test, arrange/act/assert, names that state the expectation |
| `assertion-quality` | `rubric` | assert on the observable outcome, not the call log; no assertion-free tests; exact values over `toBeTruthy` |
| `mocking-boundaries` | `convention` | mock only at the process boundary (LLM, GitHub, git — `src/adapters/mocks.ts`); never mock the unit under test |
| `edge-case-coverage` | `rubric` | the error path, the empty case, and the boundary that the happy path hides |

Each body is a short Markdown rubric (≤ 40 lines) and each skill's row also gets
a `skill_versions` v1 row, so the seeded data satisfies the same invariants the
API produces.

Then one agent, on the same provider/model as the other three seeded agents
(`openrouter/deepseek-v4-flash`):

```
Test Quality Reviewer — "Reviews tests: naming, assertions, mocking boundaries, edge cases."
  agent_skills: test-naming-and-structure(0) · assertion-quality(1)
                mocking-boundaries(2) · edge-case-coverage(3)
```

Its `system_prompt` states the agent's job and defers the rules to the skills —
that is the point of the demo: the four rubrics are not in the prompt, they are
attached, and the trace shows them arriving.

---

## Error and edge handling

| Case | Behaviour |
|---|---|
| Skill id from another workspace | 404 `not_found` on every route |
| `POST /skills` with a blank `name` | Name derived from the body's first heading; if the body has no heading, 422 (`POST /skills` has no filename to fall back to) |
| `POST /skills` with an empty `body` | 422 — a skill with no text is not a skill |
| `body` over 32 000 chars | 422 at the route, with the limit in the message |
| Import of a `.pdf`/`.zip` | 422 `validation_error`; nothing is parsed |
| Import whose body exceeds the cap | Preview returns the truncated body plus a `warnings` entry; the user sees it before saving |
| `PUT` that re-sends the identical body | No new version; the response still carries the current version |
| `restore` to a version equal to the current body | No new version; returns the skill unchanged |
| `restore` to a nonexistent version | 404 |
| Delete a skill attached to agents | Deleted; `agent_skills` rows cascade, so the agents simply have one fewer skill. Their `version` is **not** bumped — nothing they were configured with was renamed or rewritten, and bumping versions on N agents from one delete would be a surprising side effect. The Skills tab shows the new set |
| Skill disabled | Excluded from every agent's prompt on the next run; links are preserved |
| Attached skills exceed 60 000 chars total | Bodies are injected in order until the cap; the remainder are dropped and named in one `runLog.warn` on the run |
| Agent with no attached skills | `skills` is omitted from `ReviewInput`; the prompt is byte-identical to today's |
| Review run while a skill is being edited | The run reads `skills.body` once, at assembly time. A save mid-run does not affect the in-flight prompt |

---

## Testing

Per `TESTING.md` — one case per seam that can break, not coverage.

**server-unit** (hermetic, no Docker)
- `test/skills-helpers.test.ts` — the import parser: front-matter `name`/
  `description` win; heading fallback; filename fallback; description extraction;
  truncation emits a warning; unsupported extension throws `ValidationError`.
- `clampSkillBodies`: under the cap passes everything through; over the cap keeps
  the prefix in order and returns the dropped names; never emits a partial body.
- `test/routes-smoke.test.ts` — `/skills` is registered.
- `test/contracts.test.ts` — `SkillVersion` and `SkillImportPreview` round-trip;
  `Agent` still parses without `skill_count`.

**server-integration** (`*.it.test.ts`, real Postgres)
- `test/skills.it.test.ts` — create → v1 row exists and `skills.version === 1`;
  a body edit → v2 and history newest-first; a name-only edit → still v2;
  restore v1 → v3 whose body equals v1's; `skills.version` always equals
  `MAX(skill_versions.version)`; cross-workspace 404; delete cascades
  `skill_versions` and `agent_skills`.
- `test/agents-versions.it.test.ts` (extend) — `POST /agents/:id/skills` bumps the
  agent version and the new snapshot's `skills` array matches the posted order;
  re-posting the same order does not bump.
- `test/reviews.it.test.ts` (extend) — an agent with two linked skills, one
  disabled, runs a review against the mock LLM; the persisted trace's
  `prompt_assembly.skills` contains the enabled body and not the disabled one.
  This is the assertion that proves the feature does anything at all.

**client** (jsdom + RTL, `fetch` mocked)
- `SkillsListView` — renders seeded skills; renders the empty state with no
  skills.
- `SkillEditor/ConfigTab` — editing the body enables Save; saving calls
  `PUT /skills/:id` with the new body and shows the returned version.
- `SkillEditor/VersionsTab` — lists versions newest-first with `Current` on the
  newest; Restore posts `{ version }`.
- `diffLines` unit table — an added line, a removed line, an unchanged body
  (all `ctx`), and an empty `from`.
- `ImportDrawer` — a parsed preview renders its warnings; Save posts to
  `/skills`, not to `/skills/import`.
- `AgentEditor/SkillsTab` — toggling a skill posts the full ordered `skill_ids`;
  the header count reflects attached vs total.

**e2e** (`e2e/specs/08-skills.flow.json`, deterministic, no LLM)
- `/skills` → the seeded `assertion-quality` card is visible → open it → the
  Versions tab shows `v1`.
- `/agents` → open `Test Quality Reviewer` → the Skills tab shows `4 of 4`.

---

## Acceptance criteria

1. A skill created through the UI appears in `GET /skills`, has `version: 1`, and
   has exactly one `skill_versions` row.
2. Editing a skill's body creates a new version; the Versions tab shows both, and
   restoring the older one produces a third version whose body matches the first.
   No version row is ever modified or deleted.
3. Editing only a skill's name, description, type or enabled flag creates no new
   version.
4. A skill attached to two agents is stored once: editing it changes what both
   agents send on their next run.
5. A review run by an agent with attached skills sends their bodies, in link
   order, excluding disabled ones — verifiable in the Run Trace Drawer's prompt
   assembly, which shows the same text the model received.
6. Changing an agent's attached skills bumps its version and records a new
   `agent_versions` snapshot with the new ordered ids; re-saving an unchanged
   selection does not.
7. An agent with no skills produces the same prompt as before this feature.
8. Nothing in the review path executes, fetches or evaluates a skill body: the
   diff adds no adapter, no network call and no dynamic evaluation.
9. `pnpm typecheck` and `pnpm test` pass in `server/` and `client/`;
   `reviewer-core` is untouched.

---

## Files touched

**server**
```
src/modules/skills/{routes,service,repository,helpers,constants}.ts   new module
src/modules/index.ts                        + one import, one entry
src/modules/agents/repository.ts            link mutations bump version + snapshot; skill counts
src/modules/agents/service.ts               skill_count on the DTO path
src/modules/agents/helpers.ts               toAgentDto carries skill_count
src/modules/reviews/run-executor.ts         resolve + inject skill bodies (~6 lines)
src/modules/reviews/helpers.ts              + clampSkillBodies
src/db/rows.ts                              + SkillRow, SkillVersionRow
src/db/seed-skills.ts                       new — four rubric bodies + agent prompt
src/db/seed.ts                              seed four skills, the agent, and the links
src/vendor/shared/contracts/knowledge.ts    + SkillVersion, SkillImportPreview, Agent.skill_count
test/skills-helpers.test.ts                 new
test/skills.it.test.ts                      new
test/{agents-versions,reviews,routes-smoke,contracts}.test.ts   extended
```

**client**
```
src/vendor/shared/contracts/knowledge.ts    mirror of the three contract edits
src/vendor/ui/nav.ts                        + Skills nav item, + "g s" shortcut  (vendor exception)
src/lib/hooks/skills.ts                     new
src/lib/hooks/{index,agents}.ts             barrel entry; agent-skills hooks
src/app/skills/page.tsx                     new route
src/app/skills/_components/{SkillsListView,SkillCard,ImportDrawer}/   new
src/app/skills/[id]/page.tsx                new route
src/app/skills/[id]/_components/SkillEditor/                          new (+ 3 tabs)
src/app/agents/[id]/page.tsx                VALID_TABS + "skills"; skillCount on the left list
src/app/agents/[id]/_components/AgentEditor/{AgentEditor.tsx,constants.ts}   tab switch + entry
src/app/agents/[id]/_components/AgentEditor/_components/SkillsTab/    new
src/app/agents/_components/AgentsListView/AgentsListView.tsx          pass skillCount
messages/en/skills.json                     + detail.editor block
```

**e2e**
```
specs/08-skills.flow.json                   new deterministic flow
```
