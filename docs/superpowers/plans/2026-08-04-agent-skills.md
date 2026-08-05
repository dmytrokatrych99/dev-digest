# Agent skills Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user author a review rule once, version it, attach it to any number of agents, and have a review run send that rule's text to the model in the chosen order.

**Architecture:** A new `skills` module in the Fastify server (`routes → service → repository` + pure `helpers`) owns the `skills`/`skill_versions` tables that already exist in the schema. The review executor resolves an agent's linked, enabled skills and passes their bodies to `reviewer-core`, which already renders them as a `## Skills / rules` section. The Next.js client gets a skills library screen, a three-tab skill editor, and a Skills tab in the agent editor — all over REST.

**Tech Stack:** Node 22 · TypeScript 5.7 · Fastify 5 + `fastify-type-provider-zod` · Drizzle 0.38 / Postgres 16 · Zod 3 · Next 15 (App Router) · React 19 · TanStack Query · next-intl · Vitest 2 + React Testing Library

**Spec:** `specs/agent-skills.md` — read it before Task 1. Every decision below traces to it.

## Global Constraints

- **No migration.** `skills`, `skill_versions` and `agent_skills` already exist (`server/src/db/migrations/0000_init.sql`). Do not add one; do not edit an applied one.
- **No new dependency** in any package. The Markdown renderer (`Markdown` from `@devdigest/ui`) and everything else needed is already installed.
- **`reviewer-core` is not modified.** It already accepts `skills?: string[]`.
- **Contracts live in two mirrors.** Every contract edit is applied to *both* `server/src/vendor/shared/contracts/knowledge.ts` and `client/src/vendor/shared/contracts/knowledge.ts`. The server copy is a superset; editing one does not change the other.
- **Test file naming decides the lane.** `*.it.test.ts` boots a real Postgres via testcontainers; everything else must be hermetic. Unit lane: `cd server && pnpm exec vitest run --exclude '**/*.it.test.ts'`. Integration lane: `cd server && pnpm exec vitest run .it.test`.
- **A route never touches the DB.** `routes.ts` validates with Zod and calls the service; the service calls the repository.
- **Every skills query is workspace-scoped.** A row in another workspace is a 404 (`NotFoundError`), never a 403.
- **User-facing strings go in `client/messages/en/*.json`** via `next-intl`. No inline English in JSX.
- **Types come from `@devdigest/shared`.** Do not redeclare `Skill`, `SkillVersion`, `Agent`.
- **Size caps** (`server/src/modules/skills/constants.ts`): `MAX_SKILL_BODY_CHARS = 32_000`, `MAX_IMPORT_CHARS = 200_000`, `MAX_TOTAL_SKILL_CHARS = 60_000`.
- **Skills are text.** No code path may fetch, execute, or template a skill body. The only consumer is the executor's `skills: string[]` argument.
- Commit after every task. Conventional-commit subjects, `feat(skills):` / `test(skills):` / `docs(skills):`.

---

### Task 1: Contracts and row types

**Files:**
- Modify: `server/src/vendor/shared/contracts/knowledge.ts:141` (after `CommunitySkill`)
- Modify: `client/src/vendor/shared/contracts/knowledge.ts` (same place — the client mirror)
- Modify: `server/src/db/rows.ts:16`
- Test: `server/test/contracts.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `SkillVersion { skill_id: string; version: number; body: string; created_at: string }`, `SkillImportPreview { name: string; description: string; type: SkillType; body: string; warnings: string[] }`, `Agent.skill_count: number` (defaulted to `0`), `SkillRow`, `SkillVersionRow`.

- [ ] **Step 1: Write the failing test**

Append to `server/test/contracts.test.ts`:

```ts
import { SkillVersion, SkillImportPreview, Agent } from '@devdigest/shared';

describe('skills contracts', () => {
  it('SkillVersion round-trips a snapshot', () => {
    const v = {
      skill_id: '11111111-1111-1111-1111-111111111111',
      version: 2,
      body: '# Rule\nDo the thing.',
      created_at: '2026-08-04T10:00:00.000Z',
    };
    expect(SkillVersion.parse(v)).toEqual(v);
  });

  it('SkillImportPreview requires a warnings array', () => {
    const p = {
      name: 'pr-quality-rubric',
      description: 'How we judge PR quality',
      type: 'custom' as const,
      body: '# Rubric',
      warnings: ['front-matter stripped'],
    };
    expect(SkillImportPreview.parse(p)).toEqual(p);
    expect(() => SkillImportPreview.parse({ ...p, warnings: undefined })).toThrow();
  });

  it('Agent.skill_count defaults to 0 so the CI runner keeps parsing', () => {
    const parsed = Agent.parse({
      id: 'ag1',
      name: 'General Reviewer',
      description: '',
      provider: 'openai',
      model: 'gpt-4o-mini',
      system_prompt: 'Review the diff.',
      enabled: true,
      version: 1,
    });
    expect(parsed.skill_count).toBe(0);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd server && pnpm exec vitest run test/contracts.test.ts`
Expected: FAIL — `SkillVersion`/`SkillImportPreview` are not exported from `@devdigest/shared`.

- [ ] **Step 3: Add the contracts (both mirrors)**

In `server/src/vendor/shared/contracts/knowledge.ts`, directly after the `CommunitySkill` block:

```ts
/** One immutable body snapshot of a skill. `version` is dense and never reused. */
export const SkillVersion = z.object({
  skill_id: z.string(),
  version: z.number().int(),
  body: z.string(),
  created_at: z.string(),
});
export type SkillVersion = z.infer<typeof SkillVersion>;

/**
 * The result of parsing an uploaded/pasted skill file. Nothing is persisted:
 * the client shows this, the user edits it, and a normal POST /skills saves it.
 * `warnings` names every fixup the parse had to make (front-matter stripped,
 * body truncated, name derived from the filename) so nothing changes silently.
 */
export const SkillImportPreview = z.object({
  name: z.string(),
  description: z.string(),
  type: SkillType,
  body: z.string(),
  warnings: z.array(z.string()),
});
export type SkillImportPreview = z.infer<typeof SkillImportPreview>;
```

In the same file, add one field to the existing `Agent` object (after `repo_intel`):

```ts
  // Number of skills linked to this agent. Defaulted, not required: the CI
  // runner builds Agent objects without counting links.
  skill_count: z.number().int().default(0),
```

Copy both edits verbatim into `client/src/vendor/shared/contracts/knowledge.ts`.

- [ ] **Step 4: Add the row types**

In `server/src/db/rows.ts`, next to the existing exports:

```ts
export type SkillRow = typeof t.skills.$inferSelect;
export type SkillVersionRow = typeof t.skillVersions.$inferSelect;
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd server && pnpm exec vitest run test/contracts.test.ts && pnpm typecheck`
Expected: PASS, and typecheck clean in `server/`. Then `cd client && pnpm typecheck` — also clean (the new `skill_count` is defaulted, so no client call site breaks).

- [ ] **Step 6: Commit**

```bash
git add server/src/vendor/shared/contracts/knowledge.ts client/src/vendor/shared/contracts/knowledge.ts server/src/db/rows.ts server/test/contracts.test.ts
git commit -m "feat(contracts): add SkillVersion, SkillImportPreview and Agent.skill_count"
```

---

### Task 2: Pure skills helpers — DTO mapping and import parsing

**Files:**
- Create: `server/src/modules/skills/constants.ts`
- Create: `server/src/modules/skills/helpers.ts`
- Test: `server/test/skills-helpers.test.ts`

**Interfaces:**
- Consumes: `SkillRow`, `SkillVersionRow` (Task 1); `ValidationError` from `server/src/platform/errors.js`.
- Produces:
  - `INITIAL_SKILL_VERSION = 1`, `DEFAULT_SKILL_TYPE = 'custom'`, `DEFAULT_SKILL_SOURCE = 'manual'`, `MAX_SKILL_BODY_CHARS`, `MAX_IMPORT_CHARS`, `MAX_TOTAL_SKILL_CHARS`, `MAX_DESCRIPTION_CHARS = 200`, `IMPORT_EXTENSIONS`
  - `toSkillDto(row: SkillRow): Skill`
  - `toSkillVersionDto(row: SkillVersionRow): SkillVersion`
  - `stripFrontMatter(content: string): { body: string; meta: Record<string, string> }`
  - `deriveSkillNameFromBody(body: string): string | undefined`
  - `firstProseLine(body: string): string`
  - `parseImport(filename: string, content: string): SkillImportPreview`

- [ ] **Step 1: Write the failing test**

Create `server/test/skills-helpers.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import {
  toSkillDto,
  stripFrontMatter,
  deriveSkillNameFromBody,
  firstProseLine,
  parseImport,
} from '../src/modules/skills/helpers.js';
import { MAX_SKILL_BODY_CHARS } from '../src/modules/skills/constants.js';

describe('stripFrontMatter', () => {
  it('removes a leading YAML block and returns its keys', () => {
    const r = stripFrontMatter('---\nname: my-skill\ndescription: Does a thing\n---\n# Body\ntext');
    expect(r.meta).toEqual({ name: 'my-skill', description: 'Does a thing' });
    expect(r.body).toBe('# Body\ntext');
  });

  it('leaves content without front-matter untouched', () => {
    const r = stripFrontMatter('# Body\ntext');
    expect(r.meta).toEqual({});
    expect(r.body).toBe('# Body\ntext');
  });

  it('does not treat a horizontal rule mid-document as front-matter', () => {
    const r = stripFrontMatter('# Body\n\n---\n\nmore');
    expect(r.meta).toEqual({});
    expect(r.body).toBe('# Body\n\n---\n\nmore');
  });
});

describe('deriveSkillNameFromBody', () => {
  it('takes the first ATX heading', () => {
    expect(deriveSkillNameFromBody('## Ignored?\nno')).toBe('Ignored?');
    expect(deriveSkillNameFromBody('# Assertion quality\n\ntext')).toBe('Assertion quality');
  });

  it('returns undefined when there is no heading', () => {
    expect(deriveSkillNameFromBody('just prose\nmore prose')).toBeUndefined();
  });
});

describe('firstProseLine', () => {
  it('skips headings and blank lines', () => {
    expect(firstProseLine('# Title\n\nThe rule is this.\nmore')).toBe('The rule is this.');
  });

  it('truncates to 200 characters', () => {
    expect(firstProseLine('x'.repeat(500)).length).toBe(200);
  });

  it('returns an empty string for a heading-only body', () => {
    expect(firstProseLine('# Title')).toBe('');
  });
});

describe('parseImport', () => {
  it('prefers front-matter name and description', () => {
    const p = parseImport('SKILL.md', '---\nname: test-naming\ndescription: Names state expectations\n---\n# Body\nrule');
    expect(p.name).toBe('test-naming');
    expect(p.description).toBe('Names state expectations');
    expect(p.body).toBe('# Body\nrule');
    expect(p.type).toBe('custom');
    expect(p.warnings).toContain('front-matter stripped');
  });

  it('falls back to the first heading, then to the filename', () => {
    expect(parseImport('whatever.md', '# Heading name\ntext').name).toBe('Heading name');
    const p = parseImport('my-rubric.md', 'no heading here');
    expect(p.name).toBe('my-rubric');
    expect(p.warnings).toContain('name derived from the filename');
  });

  it('truncates an oversized body and says so', () => {
    const p = parseImport('big.md', '# H\n' + 'x'.repeat(MAX_SKILL_BODY_CHARS + 100));
    expect(p.body.length).toBe(MAX_SKILL_BODY_CHARS);
    expect(p.warnings.some((w) => w.includes('truncated'))).toBe(true);
  });

  it('rejects an unsupported extension with a 422', () => {
    expect(() => parseImport('rules.pdf', 'anything')).toThrowError(/\.md/);
    try {
      parseImport('rules.pdf', 'anything');
    } catch (e) {
      expect((e as { statusCode: number }).statusCode).toBe(422);
    }
  });

  it('rejects an empty body', () => {
    expect(() => parseImport('empty.md', '   \n  ')).toThrowError(/empty/i);
  });
});

describe('toSkillDto', () => {
  it('maps a row to the wire shape, normalising evidence_files to null', () => {
    const dto = toSkillDto({
      id: 's1',
      workspaceId: 'w1',
      name: 'assertion-quality',
      description: 'Assert on outcomes',
      type: 'rubric',
      source: 'manual',
      body: '# Rule',
      enabled: true,
      version: 3,
      evidenceFiles: null,
      createdAt: new Date('2026-08-04T10:00:00.000Z'),
    });
    expect(dto).toEqual({
      id: 's1',
      name: 'assertion-quality',
      description: 'Assert on outcomes',
      type: 'rubric',
      source: 'manual',
      body: '# Rule',
      enabled: true,
      version: 3,
      evidence_files: null,
    });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd server && pnpm exec vitest run test/skills-helpers.test.ts`
Expected: FAIL — cannot resolve `../src/modules/skills/helpers.js`.

- [ ] **Step 3: Write the constants**

Create `server/src/modules/skills/constants.ts`:

```ts
/** Extracted magic values for the skills module. */

/** Every skill starts at v1 and its body snapshot is written with it. */
export const INITIAL_SKILL_VERSION = 1;

/** A hand-authored skill; the other SkillSource values belong to features we do not ship here. */
export const DEFAULT_SKILL_SOURCE = 'manual' as const;

/** Type is a user choice; imports never guess it. */
export const DEFAULT_SKILL_TYPE = 'custom' as const;

/** One skill body. Enforced at the route so an oversized body is a 422, not a truncated prompt. */
export const MAX_SKILL_BODY_CHARS = 32_000;

/** Upload/paste size for POST /skills/import. */
export const MAX_IMPORT_CHARS = 200_000;

/** Total skill text injected into one review call. See clampSkillBodies. */
export const MAX_TOTAL_SKILL_CHARS = 60_000;

/** Derived descriptions are a one-liner, not a paragraph. */
export const MAX_DESCRIPTION_CHARS = 200;

/** Text formats we can parse. Anything else is a 422 rather than a garbled body. */
export const IMPORT_EXTENSIONS = ['.md', '.markdown', '.txt'] as const;
```

- [ ] **Step 4: Write the helpers**

Create `server/src/modules/skills/helpers.ts`:

```ts
import type { Skill, SkillImportPreview, SkillVersion } from '@devdigest/shared';
import type { SkillRow, SkillVersionRow } from '../../db/rows.js';
import { ValidationError } from '../../platform/errors.js';
import {
  DEFAULT_SKILL_TYPE,
  IMPORT_EXTENSIONS,
  MAX_DESCRIPTION_CHARS,
  MAX_SKILL_BODY_CHARS,
} from './constants.js';

/**
 * Pure helpers for the skills module — row ⇄ DTO mapping and import parsing.
 * No I/O, no DB, no fs: `parseImport` receives the file's text, never a path.
 */

/** Map a persisted skill row to the public `Skill` DTO. */
export function toSkillDto(row: SkillRow): Skill {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    type: row.type as Skill['type'],
    source: row.source as Skill['source'],
    body: row.body,
    enabled: row.enabled,
    version: row.version,
    evidence_files: row.evidenceFiles ?? null,
  };
}

/** Map a persisted skill_versions row to the public `SkillVersion` DTO. */
export function toSkillVersionDto(row: SkillVersionRow): SkillVersion {
  return {
    skill_id: row.skillId,
    version: row.version,
    body: row.body,
    created_at: row.createdAt.toISOString(),
  };
}

const FRONT_MATTER = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?/;

/**
 * Strip a leading YAML front-matter block and return its scalar keys. Only a
 * block at the very start counts — a `---` further down is a horizontal rule.
 */
export function stripFrontMatter(content: string): {
  body: string;
  meta: Record<string, string>;
} {
  const match = FRONT_MATTER.exec(content);
  if (!match) return { body: content, meta: {} };
  const meta: Record<string, string> = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const sep = line.indexOf(':');
    if (sep <= 0) continue;
    const key = line.slice(0, sep).trim();
    const value = line.slice(sep + 1).trim().replace(/^['"]|['"]$/g, '');
    if (key) meta[key] = value;
  }
  return { body: content.slice(match[0].length), meta };
}

/** The first ATX heading's text, or undefined when the body has no heading. */
export function deriveSkillNameFromBody(body: string): string | undefined {
  for (const line of body.split(/\r?\n/)) {
    const m = /^#{1,6}\s+(.*\S)\s*$/.exec(line);
    if (m) return m[1];
  }
  return undefined;
}

/** The first non-empty, non-heading line, capped for use as a description. */
export function firstProseLine(body: string): string {
  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    return trimmed.slice(0, MAX_DESCRIPTION_CHARS);
  }
  return '';
}

/**
 * Parse an uploaded/pasted skill file into a preview. Persists nothing.
 * Every fixup is reported in `warnings` so the user sees it before saving.
 */
export function parseImport(filename: string, content: string): SkillImportPreview {
  const lower = filename.toLowerCase();
  if (!IMPORT_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    throw new ValidationError(
      `Unsupported file type. Import a text file (${IMPORT_EXTENSIONS.join(', ')}).`,
    );
  }

  const warnings: string[] = [];
  const { body: stripped, meta } = stripFrontMatter(content);
  if (stripped !== content) warnings.push('front-matter stripped');

  let body = stripped.trim();
  if (!body) throw new ValidationError('The file is empty — a skill needs a body.');
  if (body.length > MAX_SKILL_BODY_CHARS) {
    body = body.slice(0, MAX_SKILL_BODY_CHARS);
    warnings.push(`body truncated to ${MAX_SKILL_BODY_CHARS} characters`);
  }

  let name = meta.name?.trim() || deriveSkillNameFromBody(body);
  if (!name) {
    name = filename.replace(/\.[^.]+$/, '');
    warnings.push('name derived from the filename');
  }

  const description = (meta.description?.trim() || firstProseLine(body)).slice(
    0,
    MAX_DESCRIPTION_CHARS,
  );

  return { name, description, type: DEFAULT_SKILL_TYPE, body, warnings };
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd server && pnpm exec vitest run test/skills-helpers.test.ts`
Expected: PASS (16 assertions).

- [ ] **Step 6: Commit**

```bash
git add server/src/modules/skills/constants.ts server/src/modules/skills/helpers.ts server/test/skills-helpers.test.ts
git commit -m "feat(skills): pure helpers for DTO mapping and import parsing"
```

---

### Task 3: Repository and service — the versioning rules

**Files:**
- Create: `server/src/modules/skills/repository.ts`
- Create: `server/src/modules/skills/service.ts`
- Test: `server/test/skills.it.test.ts` (real Postgres — note the `.it.` infix)

**Interfaces:**
- Consumes: helpers and constants from Task 2; `Db` from `server/src/db/client.js`; `Container` from `server/src/platform/container.js`.
- Produces:
  - `SkillsRepository` with `list`, `getById`, `insert`, `update`, `deleteById`, `listVersions`, `getVersion`
  - `SkillsService` with `list(workspaceId)`, `get(workspaceId, id)`, `create(workspaceId, input)`, `update(workspaceId, id, patch)`, `delete(workspaceId, id)`, `listVersions(workspaceId, id)`, `restore(workspaceId, id, version)`, `importPreview(filename, content)`
  - `CreateSkillInput { name?: string; description?: string; type?: SkillType; body: string; enabled?: boolean }`
  - `UpdateSkillInput { name?: string; description?: string; type?: SkillType; body?: string; enabled?: boolean }`

- [ ] **Step 1: Write the failing test**

Create `server/test/skills.it.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, eq, max } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { SkillsRepository } from '../src/modules/skills/repository.js';
import { SkillsService } from '../src/modules/skills/service.js';
import type { Container } from '../src/platform/container.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[skills] Docker not available — skipping integration tests.');
}

/**
 * Skills versioning against a real Postgres. The rule under test: skills.body is
 * the current body, skill_versions holds every version including the current
 * one, and skills.version always equals MAX(skill_versions.version).
 */
d('SkillsService versioning', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let service: SkillsService;
  let repo: SkillsRepository;

  beforeAll(async () => {
    pg = await startPg();
    const seeded = await seed(pg.handle.db);
    workspaceId = seeded.workspaceId;
    repo = new SkillsRepository(pg.handle.db);
    service = new SkillsService({ db: pg.handle.db } as unknown as Container);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function maxVersion(skillId: string): Promise<number | null> {
    const [row] = await pg.handle.db
      .select({ v: max(t.skillVersions.version) })
      .from(t.skillVersions)
      .where(eq(t.skillVersions.skillId, skillId));
    return row?.v ?? null;
  }

  it('create writes v1 and one matching snapshot', async () => {
    const skill = await service.create(workspaceId, { name: 'v-test', body: '# One' });
    expect(skill.version).toBe(1);
    expect(skill.source).toBe('manual');
    expect(skill.type).toBe('custom');

    const versions = await service.listVersions(workspaceId, skill.id);
    expect(versions).toHaveLength(1);
    expect(versions![0]).toMatchObject({ version: 1, body: '# One' });
    expect(await maxVersion(skill.id)).toBe(1);
  });

  it('a body change bumps the version; a name change does not', async () => {
    const skill = await service.create(workspaceId, { name: 'bump-test', body: '# One' });

    const v2 = await service.update(workspaceId, skill.id, { body: '# Two' });
    expect(v2!.version).toBe(2);

    const renamed = await service.update(workspaceId, skill.id, { name: 'bump-test-2' });
    expect(renamed!.version).toBe(2);

    const same = await service.update(workspaceId, skill.id, { body: '# Two' });
    expect(same!.version).toBe(2);

    const versions = await service.listVersions(workspaceId, skill.id);
    expect(versions!.map((v) => v.version)).toEqual([2, 1]); // newest first
    expect(await maxVersion(skill.id)).toBe(2);
  });

  it('restore appends a version carrying the old body', async () => {
    const skill = await service.create(workspaceId, { name: 'restore-test', body: '# One' });
    await service.update(workspaceId, skill.id, { body: '# Two' });

    const restored = await service.restore(workspaceId, skill.id, 1);
    expect(restored!.version).toBe(3);
    expect(restored!.body).toBe('# One');

    const versions = await service.listVersions(workspaceId, skill.id);
    expect(versions!.map((v) => v.version)).toEqual([3, 2, 1]);
    expect(versions!.find((v) => v.version === 1)!.body).toBe('# One'); // history immutable
    expect(await maxVersion(skill.id)).toBe(3);
  });

  it('restoring the current body is a no-op', async () => {
    const skill = await service.create(workspaceId, { name: 'noop-test', body: '# One' });
    const same = await service.restore(workspaceId, skill.id, 1);
    expect(same!.version).toBe(1);
    expect(await maxVersion(skill.id)).toBe(1);
  });

  it('derives the name from the body when none is given, and rejects a nameless body', async () => {
    const derived = await service.create(workspaceId, { body: '# Derived name\ntext' });
    expect(derived.name).toBe('Derived name');
    await expect(service.create(workspaceId, { body: 'no heading' })).rejects.toThrow(/name/i);
  });

  it('is workspace-scoped: another workspace cannot read or restore', async () => {
    const [other] = await pg.handle.db
      .insert(t.workspaces)
      .values({ name: 'other-ws' })
      .returning();
    const skill = await service.create(workspaceId, { name: 'scoped', body: '# One' });

    expect(await service.get(other!.id, skill.id)).toBeUndefined();
    expect(await service.listVersions(other!.id, skill.id)).toBeUndefined();
    expect(await service.restore(other!.id, skill.id, 1)).toBeUndefined();
    expect(await service.delete(other!.id, skill.id)).toBe(false);
  });

  it('delete cascades versions and agent links', async () => {
    const skill = await service.create(workspaceId, { name: 'cascade', body: '# One' });
    const [agent] = await pg.handle.db
      .select()
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.name, 'General Reviewer')));
    await pg.handle.db
      .insert(t.agentSkills)
      .values({ agentId: agent!.id, skillId: skill.id, order: 0 });

    expect(await service.delete(workspaceId, skill.id)).toBe(true);
    expect(await maxVersion(skill.id)).toBeNull();
    const links = await pg.handle.db
      .select()
      .from(t.agentSkills)
      .where(eq(t.agentSkills.skillId, skill.id));
    expect(links).toHaveLength(0);
  });

  it('restoring an unknown version returns undefined', async () => {
    const skill = await service.create(workspaceId, { name: 'unknown-version', body: '# One' });
    expect(await service.restore(workspaceId, skill.id, 99)).toBeUndefined();
  });

  it('the repository reads only its own workspace', async () => {
    const skill = await service.create(workspaceId, { name: 'repo-scope', body: '# One' });
    expect(await repo.getById(workspaceId, skill.id)).toBeDefined();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd server && pnpm exec vitest run test/skills.it.test.ts`
Expected: FAIL — cannot resolve `../src/modules/skills/repository.js`. (If Docker is not running the suite self-skips and reports 0 tests — start Docker first, otherwise this task has no gate.)

- [ ] **Step 3: Write the repository**

Create `server/src/modules/skills/repository.ts`:

```ts
import { and, asc, desc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { SkillType } from '@devdigest/shared';
import type { SkillRow, SkillVersionRow } from '../../db/rows.js';
import {
  DEFAULT_SKILL_SOURCE,
  DEFAULT_SKILL_TYPE,
  INITIAL_SKILL_VERSION,
} from './constants.js';

export type { SkillRow, SkillVersionRow };

/**
 * Skills data-access. Owns `skills` and `skill_versions`; the `agent_skills`
 * link table belongs to the agents module. Workspace-scoped throughout.
 *
 * Invariant, held by both write paths: `skills.version` equals
 * MAX(`skill_versions.version`) for that skill. The row and its snapshot are
 * written in one transaction, so a crash cannot leave them disagreeing.
 */

export interface InsertSkill {
  workspaceId: string;
  name: string;
  description?: string;
  type?: SkillType;
  body: string;
  enabled?: boolean;
}

export interface UpdateSkill {
  name?: string;
  description?: string;
  type?: SkillType;
  body?: string;
  enabled?: boolean;
}

export class SkillsRepository {
  constructor(private db: Db) {}

  async list(workspaceId: string): Promise<SkillRow[]> {
    return this.db
      .select()
      .from(t.skills)
      .where(eq(t.skills.workspaceId, workspaceId))
      .orderBy(asc(t.skills.name));
  }

  async getById(workspaceId: string, id: string): Promise<SkillRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)));
    return row;
  }

  /** Insert a skill AND its v1 body snapshot, atomically. */
  async insert(values: InsertSkill): Promise<SkillRow> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(t.skills)
        .values({
          workspaceId: values.workspaceId,
          name: values.name,
          description: values.description ?? '',
          type: values.type ?? DEFAULT_SKILL_TYPE,
          source: DEFAULT_SKILL_SOURCE,
          body: values.body,
          enabled: values.enabled ?? true,
          version: INITIAL_SKILL_VERSION,
        })
        .returning();
      await tx
        .insert(t.skillVersions)
        .values({ skillId: row!.id, version: INITIAL_SKILL_VERSION, body: row!.body });
      return row!;
    });
  }

  /**
   * Patch a skill. A body that actually differs bumps the version and appends an
   * immutable snapshot; every other field is a plain update.
   */
  async update(
    workspaceId: string,
    id: string,
    patch: UpdateSkill,
  ): Promise<SkillRow | undefined> {
    return this.db.transaction(async (tx) => {
      // The row is locked before the version is decided. Deciding it from a read
      // taken outside the transaction let two concurrent updates share a version
      // number: the loser's snapshot insert hit the (skill_id, version) primary
      // key and was dropped, leaving skills.body disagreeing with its own
      // snapshot. Under FOR UPDATE the second caller blocks, then reads the
      // committed version.
      const [existing] = await tx
        .select()
        .from(t.skills)
        .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
        .for('update');
      if (!existing) return undefined;

      const bodyChanged = patch.body !== undefined && patch.body !== existing.body;
      const nextVersion = bodyChanged ? existing.version + 1 : existing.version;

      const [row] = await tx
        .update(t.skills)
        .set({
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.description !== undefined ? { description: patch.description } : {}),
          ...(patch.type !== undefined ? { type: patch.type } : {}),
          ...(patch.body !== undefined ? { body: patch.body } : {}),
          ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
          ...(bodyChanged ? { version: nextVersion } : {}),
        })
        .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
        .returning();
      if (bodyChanged && row) {
        // No onConflictDoNothing: under the row lock a legitimate collision
        // cannot happen, so swallowing one would only hide a real bug.
        await tx
          .insert(t.skillVersions)
          .values({ skillId: id, version: nextVersion, body: row.body });
      }
      return row;
    });
  }

  /** Delete a skill. Versions and agent links cascade (FKs in 0000_init.sql). */
  async deleteById(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
      .returning({ id: t.skills.id });
    return rows.length > 0;
  }

  /** All body snapshots for a skill, newest version first. */
  async listVersions(skillId: string): Promise<SkillVersionRow[]> {
    return this.db
      .select()
      .from(t.skillVersions)
      .where(eq(t.skillVersions.skillId, skillId))
      .orderBy(desc(t.skillVersions.version));
  }

  async getVersion(skillId: string, version: number): Promise<SkillVersionRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.skillVersions)
      .where(and(eq(t.skillVersions.skillId, skillId), eq(t.skillVersions.version, version)));
    return row;
  }
}
```

- [ ] **Step 4: Write the service**

Create `server/src/modules/skills/service.ts`:

```ts
import type { Container } from '../../platform/container.js';
import type { Skill, SkillImportPreview, SkillType, SkillVersion } from '@devdigest/shared';
import { ValidationError } from '../../platform/errors.js';
import { SkillsRepository } from './repository.js';
import {
  deriveSkillNameFromBody,
  parseImport,
  toSkillDto,
  toSkillVersionDto,
} from './helpers.js';

/**
 * Skills business logic: the versioning rules, workspace scoping, and import
 * parsing. A skill is text — nothing here fetches, executes or templates a body.
 */

export { toSkillDto } from './helpers.js';

export interface CreateSkillInput {
  name?: string;
  description?: string;
  type?: SkillType;
  body: string;
  enabled?: boolean;
}

export interface UpdateSkillInput {
  name?: string;
  description?: string;
  type?: SkillType;
  body?: string;
  enabled?: boolean;
}

export class SkillsService {
  private repo: SkillsRepository;

  constructor(container: Container) {
    this.repo = new SkillsRepository(container.db);
  }

  async list(workspaceId: string): Promise<Skill[]> {
    const rows = await this.repo.list(workspaceId);
    return rows.map(toSkillDto);
  }

  async get(workspaceId: string, id: string): Promise<Skill | undefined> {
    const row = await this.repo.getById(workspaceId, id);
    return row ? toSkillDto(row) : undefined;
  }

  /**
   * Create a skill. `name` is optional: a blank one is derived from the body's
   * first heading, which is what the import drawer's hint promises. A body with
   * no heading and no name is a 422 — we do not invent a name from nothing.
   */
  async create(workspaceId: string, input: CreateSkillInput): Promise<Skill> {
    const name = (input.name ?? '').trim() || deriveSkillNameFromBody(input.body);
    if (!name) {
      throw new ValidationError(
        'A skill needs a name, or a body whose first line is a heading to derive one from.',
      );
    }
    const row = await this.repo.insert({
      workspaceId,
      name,
      body: input.body,
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
    });
    return toSkillDto(row);
  }

  async update(
    workspaceId: string,
    id: string,
    patch: UpdateSkillInput,
  ): Promise<Skill | undefined> {
    const row = await this.repo.update(workspaceId, id, patch);
    return row ? toSkillDto(row) : undefined;
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    return this.repo.deleteById(workspaceId, id);
  }

  /**
   * Version history, newest first. Undefined when the skill is not in this
   * workspace, so snapshots cannot be read across tenants (route → 404).
   */
  async listVersions(workspaceId: string, id: string): Promise<SkillVersion[] | undefined> {
    const skill = await this.repo.getById(workspaceId, id);
    if (!skill) return undefined;
    const rows = await this.repo.listVersions(id);
    return rows.map(toSkillVersionDto);
  }

  /**
   * Restore a past body as a NEW version — history is append-only. Restoring a
   * version whose body already matches the current one changes nothing.
   */
  async restore(
    workspaceId: string,
    id: string,
    version: number,
  ): Promise<Skill | undefined> {
    const skill = await this.repo.getById(workspaceId, id);
    if (!skill) return undefined;
    const snapshot = await this.repo.getVersion(id, version);
    if (!snapshot) return undefined;
    if (snapshot.body === skill.body) return toSkillDto(skill);
    const row = await this.repo.update(workspaceId, id, { body: snapshot.body });
    return row ? toSkillDto(row) : undefined;
  }

  /** Parse an uploaded/pasted file into a preview. Persists nothing. */
  importPreview(filename: string, content: string): SkillImportPreview {
    return parseImport(filename, content);
  }
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd server && pnpm exec vitest run test/skills.it.test.ts`
Expected: PASS (9 tests). Docker must be running.

- [ ] **Step 6: Commit**

```bash
git add server/src/modules/skills/repository.ts server/src/modules/skills/service.ts server/test/skills.it.test.ts
git commit -m "feat(skills): repository and service with append-only body versioning"
```

---

### Task 4: Routes and module registration

**Files:**
- Create: `server/src/modules/skills/routes.ts`
- Modify: `server/src/modules/index.ts`
- Test: `server/test/skills-routes.it.test.ts`
- Test: `server/test/routes-smoke.test.ts`

**Interfaces:**
- Consumes: `SkillsService` (Task 3), `getContext` from `modules/_shared/context.js`, `IdParams` from `modules/_shared/schemas.js`, `NotFoundError`.
- Produces: the eight HTTP routes listed in the spec, registered under the `skills` key of the module registry.

- [ ] **Step 1: Write the failing test**

Create `server/test/skills-routes.it.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[skills-routes] Docker not available — skipping integration tests.');
}

/** The HTTP surface of the skills module: status codes, ordering, and 422s. */
d('/skills routes', () => {
  let pg: PgFixture;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp() {
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    return buildApp({
      config,
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });
  }

  it('creates, reads, lists, updates and deletes a skill', async () => {
    const app = await makeApp();

    const created = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: 'route-skill', body: '# Rule\ntext' },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id as string;
    expect(created.json().version).toBe(1);

    const one = await app.inject({ method: 'GET', url: `/skills/${id}` });
    expect(one.statusCode).toBe(200);
    expect(one.json().name).toBe('route-skill');

    const list = await app.inject({ method: 'GET', url: '/skills' });
    expect(list.json().some((s: { id: string }) => s.id === id)).toBe(true);

    const updated = await app.inject({
      method: 'PUT',
      url: `/skills/${id}`,
      payload: { body: '# Rule\nchanged' },
    });
    expect(updated.json().version).toBe(2);

    const versions = await app.inject({ method: 'GET', url: `/skills/${id}/versions` });
    expect(versions.json().map((v: { version: number }) => v.version)).toEqual([2, 1]);

    const restored = await app.inject({
      method: 'POST',
      url: `/skills/${id}/restore`,
      payload: { version: 1 },
    });
    expect(restored.json()).toMatchObject({ version: 3, body: '# Rule\ntext' });

    const removed = await app.inject({ method: 'DELETE', url: `/skills/${id}` });
    expect(removed.json()).toEqual({ ok: true });
    expect((await app.inject({ method: 'GET', url: `/skills/${id}` })).statusCode).toBe(404);
  });

  it('POST /skills/import previews without persisting', async () => {
    const app = await makeApp();
    const before = (await app.inject({ method: 'GET', url: '/skills' })).json().length;

    const preview = await app.inject({
      method: 'POST',
      url: '/skills/import',
      payload: { filename: 'imported.md', content: '# Imported rule\nBe careful.' },
    });
    expect(preview.statusCode).toBe(200);
    expect(preview.json()).toMatchObject({
      name: 'Imported rule',
      description: 'Be careful.',
      type: 'custom',
    });

    const after = (await app.inject({ method: 'GET', url: '/skills' })).json().length;
    expect(after).toBe(before);
  });

  // Every validation failure in this app is a 422, not a 400: the error handler
  // maps both fastify-type-provider-zod's schema errors and raw ZodErrors to 422
  // (server/src/app.ts:116-152), and ValidationError carries statusCode 422 too.
  it('rejects a bad import, an empty body and an oversized body', async () => {
    const app = await makeApp();

    const badType = await app.inject({
      method: 'POST',
      url: '/skills/import',
      payload: { filename: 'rules.pdf', content: 'x' },
    });
    expect(badType.statusCode).toBe(422);

    const empty = await app.inject({ method: 'POST', url: '/skills', payload: { body: '' } });
    expect(empty.statusCode).toBe(422);

    const huge = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: 'huge', body: 'x'.repeat(32_001) },
    });
    expect(huge.statusCode).toBe(422);
  });

  it('rejects an empty patch instead of failing downstream', async () => {
    const app = await makeApp();
    const created = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: 'empty-patch', body: '# One' },
    });
    const res = await app.inject({
      method: 'PUT',
      url: `/skills/${created.json().id}`,
      payload: {},
    });
    // Without the refine this reaches the repository as `.set({})`, which Drizzle
    // throws on — a 500 for what is really a bad request.
    expect(res.statusCode).toBe(422);
  });

  it('404s an unknown id and 422s a non-uuid id', async () => {
    const app = await makeApp();
    const unknown = '11111111-1111-1111-1111-111111111111';
    expect((await app.inject({ method: 'GET', url: `/skills/${unknown}` })).statusCode).toBe(404);
    expect(
      (await app.inject({ method: 'GET', url: `/skills/${unknown}/versions` })).statusCode,
    ).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/skills/not-a-uuid' })).statusCode).toBe(422);
  });
});
```

And in `server/test/routes-smoke.test.ts`, extend the registered-routes assertion with the two new paths (follow the file's existing style — it prints/asserts the route tree):

```ts
  it('registers the skills module', () => {
    expect(app.hasRoute({ method: 'GET', url: '/skills' })).toBe(true);
    expect(app.hasRoute({ method: 'POST', url: '/skills/import' })).toBe(true);
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd server && pnpm exec vitest run test/skills-routes.it.test.ts test/routes-smoke.test.ts`
Expected: FAIL — `/skills` is not registered (404s everywhere), and the smoke assertions fail.

- [ ] **Step 3: Write the routes**

Create `server/src/modules/skills/routes.ts`:

```ts
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { SkillType } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { NotFoundError } from '../../platform/errors.js';
import { MAX_IMPORT_CHARS, MAX_SKILL_BODY_CHARS } from './constants.js';
import { SkillsService } from './service.js';

/**
 * Skills module — the reusable review rules an agent can link.
 *   GET    /skills                 → list (workspace-scoped)
 *   POST   /skills/import          → parse a file into a preview (persists nothing)
 *   GET    /skills/:id             → one skill
 *   POST   /skills                 → create (writes v1)
 *   PUT    /skills/:id             → update; a changed body appends a version
 *   DELETE /skills/:id             → delete (versions + agent links cascade)
 *   GET    /skills/:id/versions    → history, newest first, with bodies
 *   POST   /skills/:id/restore     → { version } → new version with the old body
 */

const SkillBody = z.string().min(1).max(MAX_SKILL_BODY_CHARS);

const CreateSkillBody = z.object({
  // Optional: derived from the body's first heading when blank.
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  type: SkillType.optional(),
  body: SkillBody,
  enabled: z.boolean().optional(),
});

// Every field is optional, so an empty object would validate and reach the
// repository as `.set({})` — which Drizzle throws on, turning a bad request into
// a 500. Require at least one field at the edge instead.
const UpdateSkillBody = z
  .object({
    name: z.string().min(1).optional(),
    description: z.string().optional(),
    type: SkillType.optional(),
    body: SkillBody.optional(),
    enabled: z.boolean().optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, {
    message: 'Provide at least one field to update',
  });

const ImportBody = z.object({
  filename: z.string().min(1),
  content: z.string().min(1).max(MAX_IMPORT_CHARS),
});

const RestoreBody = z.object({ version: z.number().int().positive() });

export default async function skillsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new SkillsService(app.container);

  app.get('/skills', async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.list(workspaceId);
  });

  // MUST precede /skills/:id — Fastify matches in registration order, and the
  // other way round "import" is validated as a uuid and every import 400s.
  app.post('/skills/import', { schema: { body: ImportBody } }, async (req) => {
    await getContext(app.container, req);
    return service.importPreview(req.body.filename, req.body.content);
  });

  app.get('/skills/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const skill = await service.get(workspaceId, req.params.id);
    if (!skill) throw new NotFoundError('Skill not found');
    return skill;
  });

  app.post('/skills', { schema: { body: CreateSkillBody } }, async (req, reply) => {
    const { workspaceId } = await getContext(app.container, req);
    const skill = await service.create(workspaceId, req.body);
    reply.status(201);
    return skill;
  });

  app.put('/skills/:id', { schema: { params: IdParams, body: UpdateSkillBody } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const skill = await service.update(workspaceId, req.params.id, req.body);
    if (!skill) throw new NotFoundError('Skill not found');
    return skill;
  });

  app.delete('/skills/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const ok = await service.delete(workspaceId, req.params.id);
    if (!ok) throw new NotFoundError('Skill not found');
    return { ok: true };
  });

  app.get('/skills/:id/versions', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const versions = await service.listVersions(workspaceId, req.params.id);
    if (!versions) throw new NotFoundError('Skill not found');
    return versions;
  });

  app.post(
    '/skills/:id/restore',
    { schema: { params: IdParams, body: RestoreBody } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      const skill = await service.restore(workspaceId, req.params.id, req.body.version);
      if (!skill) throw new NotFoundError('Skill or version not found');
      return skill;
    },
  );
}
```

- [ ] **Step 4: Register the module**

In `server/src/modules/index.ts` — one import and one entry, touching nothing else:

```ts
import skills from './skills/routes.js';
```

```ts
export const modules: Record<string, FastifyPluginAsync> = {
  settings,
  repos,
  pulls,
  polling,
  workspace,
  agents,
  reviews,
  repoIntel,
  skills,
};
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd server && pnpm exec vitest run test/skills-routes.it.test.ts test/routes-smoke.test.ts`
Expected: PASS (4 route tests + the smoke assertion).

- [ ] **Step 6: Commit**

```bash
git add server/src/modules/skills/routes.ts server/src/modules/index.ts server/test/skills-routes.it.test.ts server/test/routes-smoke.test.ts
git commit -m "feat(skills): HTTP routes and module registration"
```

---

### Task 5: Inject skill bodies into the review prompt

**Files:**
- Modify: `server/src/modules/reviews/helpers.ts`
- Modify: `server/src/modules/reviews/run-executor.ts:184`
- Test: `server/test/reviews-helpers.test.ts`
- Test: `server/test/reviews.it.test.ts`

**Interfaces:**
- Consumes: `AgentsRepository.linkedSkills(agentId)` (already exists, ordered by `agent_skills.order`), `MAX_TOTAL_SKILL_CHARS` from `modules/skills/constants.js`.
- Produces: `clampSkillBodies(skills: { name: string; body: string }[], max?: number): { bodies: string[]; dropped: string[] }`.

- [ ] **Step 1: Write the failing unit test**

Append to `server/test/reviews-helpers.test.ts`:

```ts
import { clampSkillBodies } from '../src/modules/reviews/helpers.js';

describe('clampSkillBodies', () => {
  const s = (name: string, len: number) => ({ name, body: 'x'.repeat(len) });

  it('passes everything through when the total fits', () => {
    const r = clampSkillBodies([s('a', 10), s('b', 10)], 100);
    expect(r.bodies).toHaveLength(2);
    expect(r.dropped).toEqual([]);
  });

  it('keeps the ordered prefix and names what it dropped', () => {
    const r = clampSkillBodies([s('a', 60), s('b', 60), s('c', 10)], 100);
    expect(r.bodies).toEqual(['x'.repeat(60)]);
    expect(r.dropped).toEqual(['b', 'c']);
  });

  it('never emits a partial body', () => {
    const r = clampSkillBodies([s('too-big', 500)], 100);
    expect(r.bodies).toEqual([]);
    expect(r.dropped).toEqual(['too-big']);
  });

  it('handles the empty case', () => {
    expect(clampSkillBodies([], 100)).toEqual({ bodies: [], dropped: [] });
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd server && pnpm exec vitest run test/reviews-helpers.test.ts`
Expected: FAIL — `clampSkillBodies` is not exported.

- [ ] **Step 3: Implement the clamp**

Append to `server/src/modules/reviews/helpers.ts`:

```ts
import { MAX_TOTAL_SKILL_CHARS } from '../skills/constants.js';

/**
 * Fit attached skill bodies into one prompt. Bodies are taken in link order
 * while the running total stays within `max`; anything that does not fit is
 * dropped whole and named, because a silently truncated rubric reads as a
 * complete rule the model then applies wrongly.
 */
export function clampSkillBodies(
  skills: { name: string; body: string }[],
  max: number = MAX_TOTAL_SKILL_CHARS,
): { bodies: string[]; dropped: string[] } {
  const bodies: string[] = [];
  const dropped: string[] = [];
  let total = 0;
  for (const skill of skills) {
    // Prefix semantics, not best-fit: once one body does not fit, everything
    // after it is dropped too. Skipping the oversized one and squeezing in a
    // later, smaller one would silently reorder the rubric the user arranged.
    if (dropped.length === 0 && total + skill.body.length <= max) {
      bodies.push(skill.body);
      total += skill.body.length;
    } else {
      dropped.push(skill.name);
    }
  }
  return { bodies, dropped };
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd server && pnpm exec vitest run test/reviews-helpers.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing integration test**

Add to `server/test/reviews.it.test.ts` (inside the existing describe that already runs a review against the mock LLM — reuse its app/seed setup and its helper for triggering a run):

```ts
  it('injects enabled linked skills into the prompt, in link order', async () => {
    const app = await makeApp();

    // Two skills; the second is disabled and must not reach the prompt.
    const enabled = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: 'inject-me', body: '# Injected rule\nAlways cite file:line.' },
    });
    const disabled = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: 'skip-me', body: '# Skipped rule', enabled: false },
    });

    const agents = (await app.inject({ method: 'GET', url: '/agents' })).json();
    const agentId = agents[0].id as string;
    await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/skills`,
      payload: { skill_ids: [enabled.json().id, disabled.json().id] },
    });

    const runId = await runReviewAndWait(app, agentId); // existing helper in this file
    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();

    expect(trace.prompt_assembly.skills).toContain('# Injected rule');
    expect(trace.prompt_assembly.skills).not.toContain('# Skipped rule');
    expect(trace.prompt_assembly.user).toContain('## Skills / rules');
  });
```

If `reviews.it.test.ts` has no reusable "run a review and wait" helper, extract one from the existing run-lifecycle test in the same file *first*, in this step, and use it in both places.

- [ ] **Step 6: Run it to verify it fails**

Run: `cd server && pnpm exec vitest run test/reviews.it.test.ts`
Expected: FAIL — `prompt_assembly.skills` is `null`; nothing resolves the links.

- [ ] **Step 7: Inject in the executor**

In `server/src/modules/reviews/run-executor.ts`, immediately after `const task = taskLine(pull) + rankNote;`:

```ts
      // Skills are text: their bodies are the only thing that reaches the model,
      // in the order the user linked them. Disabled skills are the kill switch.
      const linked = await this.container.agentsRepo.linkedSkills(agent.id);
      const { bodies: skillBodies, dropped: droppedSkills } = clampSkillBodies(
        linked
          .filter((l) => l.skill.enabled)
          .map((l) => ({ name: l.skill.name, body: l.skill.body })),
      );
      if (skillBodies.length) runLog.info(`skills: ${skillBodies.length} attached`);
      if (droppedSkills.length) {
        // RunLogger exposes info/tool/result/error/event — there is no `warn`.
        runLog.info(`skills: over budget, dropped ${droppedSkills.join(', ')}`);
      }
```

and inside the `reviewPullRequest({ ... })` argument object, next to the other conditional spreads:

```ts
        ...(skillBodies.length ? { skills: skillBodies } : {}),
```

Import `clampSkillBodies` from `./helpers.js` at the top of the file.

- [ ] **Step 8: Run both suites to verify they pass**

Run: `cd server && pnpm exec vitest run test/reviews.it.test.ts test/reviews-helpers.test.ts`
Expected: PASS. An agent with no links still produces `skills: null` in the trace — the conditional spread keeps the old prompt byte-identical.

- [ ] **Step 9: Commit**

```bash
git add server/src/modules/reviews/helpers.ts server/src/modules/reviews/run-executor.ts server/test/reviews-helpers.test.ts server/test/reviews.it.test.ts
git commit -m "feat(reviews): inject linked skill bodies into the review prompt"
```

---

### Task 6: Version-bumping skill links and `skill_count`

**Files:**
- Modify: `server/src/modules/agents/repository.ts:148` (`snapshotVersion`), `:207` (`linkSkill`), `:229` (`setSkills`)
- Modify: `server/src/modules/agents/service.ts:139` (`skillLinks`, `setSkills`, `linkSkill`, `list`, `get`)
- Modify: `server/src/modules/agents/helpers.ts` (`toAgentDto`)
- Test: `server/test/agents-versions.it.test.ts`

**Interfaces:**
- Consumes: `Agent.skill_count` (Task 1).
- Produces:
  - `toAgentDto(row: AgentRow, skillCount?: number): Agent`
  - `AgentsRepository.setSkillsVersioned(workspaceId, agentId, skillIds): Promise<AgentRow | undefined>`
  - `AgentsRepository.skillCounts(agentIds: string[]): Promise<Map<string, number>>`

- [ ] **Step 1: Write the failing test**

Append to `server/test/agents-versions.it.test.ts`, inside the existing describe:

```ts
  it('linking skills bumps the agent version and snapshots the new order', async () => {
    const app = await makeApp();
    const created = await app.inject({ method: 'POST', url: '/agents', payload: createBody });
    const agentId = created.json().id as string;
    expect(created.json().skill_count).toBe(0);

    const a = await app.inject({ method: 'POST', url: '/skills', payload: { name: 'sk-a', body: '# A' } });
    const b = await app.inject({ method: 'POST', url: '/skills', payload: { name: 'sk-b', body: '# B' } });

    await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/skills`,
      payload: { skill_ids: [a.json().id, b.json().id] },
    });

    const agent = (await app.inject({ method: 'GET', url: `/agents/${agentId}` })).json();
    expect(agent.version).toBe(2);
    expect(agent.skill_count).toBe(2);

    const versions = (
      await app.inject({ method: 'GET', url: `/agents/${agentId}/versions` })
    ).json();
    expect(versions[0].version).toBe(2);
    expect(versions[0].config.skills).toEqual([a.json().id, b.json().id]);
  });

  it('re-saving the same ordered set does not bump the version', async () => {
    const app = await makeApp();
    const created = await app.inject({ method: 'POST', url: '/agents', payload: createBody });
    const agentId = created.json().id as string;
    const s = await app.inject({ method: 'POST', url: '/skills', payload: { name: 'sk-same', body: '# S' } });

    await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/skills`,
      payload: { skill_ids: [s.json().id] },
    });
    const afterFirst = (await app.inject({ method: 'GET', url: `/agents/${agentId}` })).json();

    await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/skills`,
      payload: { skill_ids: [s.json().id] },
    });
    const afterSecond = (await app.inject({ method: 'GET', url: `/agents/${agentId}` })).json();

    expect(afterSecond.version).toBe(afterFirst.version);
  });

  it('deleting a skill does not bump the versions of the agents that used it', async () => {
    const app = await makeApp();
    const created = await app.inject({ method: 'POST', url: '/agents', payload: createBody });
    const agentId = created.json().id as string;
    const s = await app.inject({ method: 'POST', url: '/skills', payload: { name: 'sk-doomed', body: '# D' } });

    await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/skills`,
      payload: { skill_ids: [s.json().id] },
    });
    const linked = (await app.inject({ method: 'GET', url: `/agents/${agentId}` })).json();

    await app.inject({ method: 'DELETE', url: `/skills/${s.json().id}` });
    const after = (await app.inject({ method: 'GET', url: `/agents/${agentId}` })).json();

    // The cascade removes the link, but nothing the agent was configured with was
    // renamed or rewritten — a delete must not fan out N version bumps.
    expect(after.version).toBe(linked.version);
    expect(after.skill_count).toBe(0);
  });

  it('reordering the same skills does bump the version', async () => {
    const app = await makeApp();
    const created = await app.inject({ method: 'POST', url: '/agents', payload: createBody });
    const agentId = created.json().id as string;
    const a = await app.inject({ method: 'POST', url: '/skills', payload: { name: 'ord-a', body: '# A' } });
    const b = await app.inject({ method: 'POST', url: '/skills', payload: { name: 'ord-b', body: '# B' } });

    await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/skills`,
      payload: { skill_ids: [a.json().id, b.json().id] },
    });
    const before = (await app.inject({ method: 'GET', url: `/agents/${agentId}` })).json().version;

    await app.inject({
      method: 'POST',
      url: `/agents/${agentId}/skills`,
      payload: { skill_ids: [b.json().id, a.json().id] },
    });
    const after = (await app.inject({ method: 'GET', url: `/agents/${agentId}` })).json();

    expect(after.version).toBe(before + 1);
    const versions = (
      await app.inject({ method: 'GET', url: `/agents/${agentId}/versions` })
    ).json();
    expect(versions[0].config.skills).toEqual([b.json().id, a.json().id]);
  });
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd server && pnpm exec vitest run test/agents-versions.it.test.ts`
Expected: FAIL — the version stays at 1 after linking, and `skill_count` is absent from the response.

- [ ] **Step 3: Make the snapshot shape shareable**

In `server/src/modules/agents/repository.ts`, replace the body of `snapshotVersion` so the config shape lives in one pure place and the skill ids can be supplied by the caller (the transaction that just wrote them):

```ts
  /** The immutable config shape stored in agent_versions. */
  private configJsonFor(row: AgentRow, skillIds: string[]) {
    return {
      provider: row.provider,
      model: row.model,
      system_prompt: row.systemPrompt,
      output_schema: row.outputSchema,
      strategy: row.strategy,
      ci_fail_on: row.ciFailOn,
      repo_intel: row.repoIntel,
      skills: skillIds,
    };
  }

  private async snapshotVersion(row: AgentRow, version: number): Promise<void> {
    const skills = await this.skillIdsForAgent(row.id);
    await this.db
      .insert(t.agentVersions)
      .values({ agentId: row.id, version, configJson: this.configJsonFor(row, skills) })
      .onConflictDoNothing();
  }
```

- [ ] **Step 4: Add the versioned link write**

Also in `server/src/modules/agents/repository.ts`:

```ts
  /**
   * Replace an agent's linked skills and record the change as a new config
   * version. The linked set is part of the agent's configuration, so a snapshot
   * that did not move when the links did would misreport what version N was.
   * An identical ordered set is a no-op — visiting the Skills tab and saving
   * without changing anything must not inflate the history.
   */
  async setSkillsVersioned(
    workspaceId: string,
    agentId: string,
    skillIds: string[],
  ): Promise<AgentRow | undefined> {
    return this.db.transaction(async (tx) => {
      // Same rule as SkillsRepository.update: the row is locked before its next
      // version is decided. Deciding from a read taken outside the transaction
      // lets two concurrent writers claim one version number.
      const [agent] = await tx
        .select()
        .from(t.agents)
        .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, agentId)))
        .for('update');
      if (!agent) return undefined;

      const before = await this.skillIdsForAgent(agentId);
      const unchanged =
        before.length === skillIds.length && before.every((id, i) => id === skillIds[i]);
      if (unchanged) return agent;

      const nextVersion = agent.version + 1;
      await tx.delete(t.agentSkills).where(eq(t.agentSkills.agentId, agentId));
      if (skillIds.length > 0) {
        await tx
          .insert(t.agentSkills)
          .values(skillIds.map((skillId, i) => ({ agentId, skillId, order: i })));
      }
      const [row] = await tx
        .update(t.agents)
        .set({ version: nextVersion })
        .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, agentId)))
        .returning();
      // No onConflictDoNothing: under the row lock a duplicate version cannot
      // legitimately happen, so swallowing one would hide a real bug.
      await tx.insert(t.agentVersions).values({
        agentId,
        version: nextVersion,
        configJson: this.configJsonFor(row!, skillIds),
      });
      return row;
    });
  }

  /** Linked-skill counts for a page of agents — one grouped query, not one per agent. */
  async skillCounts(agentIds: string[]): Promise<Map<string, number>> {
    if (agentIds.length === 0) return new Map();
    const rows = await this.db
      .select({
        agentId: t.agentSkills.agentId,
        n: sql<number>`cast(count(*) as int)`,
      })
      .from(t.agentSkills)
      .where(inArray(t.agentSkills.agentId, agentIds))
      .groupBy(t.agentSkills.agentId);
    return new Map(rows.map((r) => [r.agentId, r.n]));
  }
```

Extend the file's drizzle import to `import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';`.

- [ ] **Step 5: Carry the count through the DTO and service**

`server/src/modules/agents/helpers.ts` — widen `toAgentDto`:

```ts
/**
 * Map an agent row to the public DTO. `skillCount` comes from a separate grouped
 * query (a row cannot know it), and defaults to 0 so every existing caller keeps
 * compiling and simply reports no skills.
 */
export function toAgentDto(row: AgentRow, skillCount = 0): Agent {
  return {
    // ...existing fields unchanged...
    skill_count: skillCount,
  };
}
```

`server/src/modules/agents/service.ts` — use it in the two read paths and route the link writes through the versioned method:

```ts
  async list(workspaceId: string): Promise<Agent[]> {
    const rows = await this.repo.list(workspaceId);
    const counts = await this.repo.skillCounts(rows.map((r) => r.id));
    return rows.map((row) => toAgentDto(row, counts.get(row.id) ?? 0));
  }

  async get(workspaceId: string, id: string): Promise<Agent | undefined> {
    const row = await this.repo.getById(workspaceId, id);
    if (!row) return undefined;
    const counts = await this.repo.skillCounts([row.id]);
    return toAgentDto(row, counts.get(row.id) ?? 0);
  }

  async setSkills(
    workspaceId: string,
    agentId: string,
    skillIds: string[],
  ): Promise<AgentSkillLink[] | undefined> {
    const row = await this.repo.setSkillsVersioned(workspaceId, agentId, skillIds);
    if (!row) return undefined;
    return this.skillLinks(agentId);
  }

  /** Append one skill (or move it) — expressed as a full ordered set so the
   *  version bump and the snapshot follow the same single path. */
  async linkSkill(
    workspaceId: string,
    agentId: string,
    skillId: string,
    order?: number,
  ): Promise<AgentSkillLink[] | undefined> {
    const agent = await this.repo.getById(workspaceId, agentId);
    if (!agent) return undefined;
    const current = await this.repo.skillIdsForAgent(agentId);
    const without = current.filter((id) => id !== skillId);
    const at = order ?? without.length;
    const next = [...without.slice(0, at), skillId, ...without.slice(at)];
    const row = await this.repo.setSkillsVersioned(workspaceId, agentId, next);
    if (!row) return undefined;
    return this.skillLinks(agentId);
  }
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `cd server && pnpm exec vitest run test/agents-versions.it.test.ts && pnpm exec vitest run --exclude '**/*.it.test.ts'`
Expected: PASS, including the pre-existing version-history tests (a config edit still bumps by one) and the whole hermetic suite.

- [ ] **Step 7: Commit**

```bash
git add server/src/modules/agents/ server/test/agents-versions.it.test.ts
git commit -m "feat(agents): version skill-link changes and expose skill_count"
```

---

### Task 7: Seed the Test Quality Reviewer and its four skills

**Files:**
- Create: `server/src/db/seed-skills.ts`
- Modify: `server/src/db/seed.ts` (after the built-in agents block, before `return`)
- Test: `server/test/seed-skills.it.test.ts`

**Interfaces:**
- Consumes: `SkillsRepository`-shaped inserts (plain drizzle here, as the rest of `seed.ts` does).
- Produces: `TEST_QUALITY_REVIEWER_PROMPT`, `SEED_SKILLS: { name, description, type, body }[]` (four entries, in link order), and the seeded `Test Quality Reviewer` agent with four ordered links.

- [ ] **Step 1: Write the failing test**

Create `server/test/seed-skills.it.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, asc, eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { SEED_SKILLS } from '../src/db/seed-skills.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[seed-skills] Docker not available — skipping integration tests.');
}

/** The demo data the studio boots with: four skills, one agent, four links. */
d('seed: skills + Test Quality Reviewer', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    const seeded = await seed(pg.handle.db);
    workspaceId = seeded.workspaceId;
    await seed(pg.handle.db); // idempotency: a second run must not duplicate
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('seeds exactly four skills, each with a v1 snapshot', async () => {
    const rows = await pg.handle.db
      .select()
      .from(t.skills)
      .where(eq(t.skills.workspaceId, workspaceId));
    expect(rows).toHaveLength(SEED_SKILLS.length);
    for (const row of rows) {
      expect(row.version).toBe(1);
      expect(row.source).toBe('manual');
      const versions = await pg.handle.db
        .select()
        .from(t.skillVersions)
        .where(eq(t.skillVersions.skillId, row.id));
      expect(versions).toHaveLength(1);
      expect(versions[0]!.body).toBe(row.body);
    }
  });

  it('links all four to Test Quality Reviewer in order', async () => {
    const [agent] = await pg.handle.db
      .select()
      .from(t.agents)
      .where(
        and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.name, 'Test Quality Reviewer')),
      );
    expect(agent).toBeDefined();

    const links = await pg.handle.db
      .select({ skillId: t.agentSkills.skillId, order: t.agentSkills.order, name: t.skills.name })
      .from(t.agentSkills)
      .innerJoin(t.skills, eq(t.agentSkills.skillId, t.skills.id))
      .where(eq(t.agentSkills.agentId, agent!.id))
      .orderBy(asc(t.agentSkills.order));

    expect(links.map((l) => l.name)).toEqual(SEED_SKILLS.map((s) => s.name));
    expect(links.map((l) => l.order)).toEqual([0, 1, 2, 3]);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd server && pnpm exec vitest run test/seed-skills.it.test.ts`
Expected: FAIL — cannot resolve `../src/db/seed-skills.js`.

- [ ] **Step 3: Write the seed content**

Create `server/src/db/seed-skills.ts`:

```ts
import type { SkillType } from '@devdigest/shared';

/**
 * Demo skills for the Test Quality Reviewer. Bodies are the text the model
 * receives verbatim under "## Skills / rules" — keep them short, imperative,
 * and about one topic each. The agent's own prompt deliberately carries no
 * rules: they arrive as skills, which is what the demo shows.
 */

export const TEST_QUALITY_REVIEWER_PROMPT = `You review the tests in a pull request, not the production code.

Judge the diff only against the rules supplied to you under "## Skills / rules".
Report at most 5 findings, each citing an exact file:line from the diff. If the
diff changes no test files, say so and return no findings.`;

const TEST_NAMING = `# Test naming and structure

- One behaviour per test. A test that needs "and" in its name is two tests.
- The name states the expectation, not the mechanics: "rejects an expired token",
  not "test token 2".
- Arrange, act, assert — in that order, visibly separated. A test that asserts
  between two acts is hiding a second test.
- No branching (\`if\`, \`try\`) inside a test body: a conditional assertion can
  pass by not running.
- Setup shared by every test belongs in a fixture; setup used by one test belongs
  in that test, where the reader can see it.`;

const ASSERTION_QUALITY = `# Assertion quality

- Assert on the observable outcome, not on the call log. \`expect(rows).toEqual([...])\`
  beats \`expect(insert).toHaveBeenCalled()\`.
- Every test asserts something. A test whose body only calls the unit is a
  smoke test at best — flag it as assertion-free.
- Prefer exact values to truthiness. \`toBeTruthy()\` passes for \`"unexpected"\`,
  \`42\` and \`{}\` alike.
- Assert the whole shape when the shape is the contract; assert one field when
  the rest is noise. Do not assert on a snapshot nobody reads.
- An expected error is asserted by type or message, never by "it threw".`;

const MOCKING_BOUNDARIES = `# Mocking boundaries

- Mock at the process boundary only: the LLM provider, GitHub, git, the clock,
  the filesystem. In this repo those doubles already exist in
  \`server/src/adapters/mocks.ts\` — a hand-rolled duplicate is a finding.
- Never mock the unit under test, or a pure function. A test that mocks the thing
  it is testing asserts that the mock works.
- Do not mock the database to test SQL. Data-backed behaviour belongs in a
  \`*.it.test.ts\` against a real Postgres.
- A mock that returns a value the real implementation cannot return makes the
  test lie. Match the real contract, including error shapes.
- More than three mocks in one test usually means the unit has too many
  collaborators — say so.`;

const EDGE_CASE_COVERAGE = `# Edge-case coverage

For each behaviour the diff adds, check that the tests cover:

- The error path. If the code has a \`throw\`, a rejected promise or a non-2xx
  branch, one test must reach it.
- The empty case: zero items, empty string, \`null\`, an absent optional field.
- The boundary the happy path hides: off-by-one on a limit, the exact value of a
  cap, the first and last element.
- Ordering, when order is part of the contract.

A new branch in the diff with no test that reaches it is a finding, and the
finding names the branch.`;

export const SEED_SKILLS: {
  name: string;
  description: string;
  type: SkillType;
  body: string;
}[] = [
  {
    name: 'test-naming-and-structure',
    description: 'One behaviour per test, arrange/act/assert, names that state the expectation.',
    type: 'rubric',
    body: TEST_NAMING,
  },
  {
    name: 'assertion-quality',
    description: 'Assert on outcomes, never on the call log; no assertion-free tests.',
    type: 'rubric',
    body: ASSERTION_QUALITY,
  },
  {
    name: 'mocking-boundaries',
    description: 'Mock only at the process boundary; never mock the unit under test.',
    type: 'convention',
    body: MOCKING_BOUNDARIES,
  },
  {
    name: 'edge-case-coverage',
    description: 'The error path, the empty case, and the boundary the happy path hides.',
    type: 'rubric',
    body: EDGE_CASE_COVERAGE,
  },
];
```

- [ ] **Step 4: Wire it into the seed**

In `server/src/db/seed.ts`, add the import next to the existing prompt import:

```ts
import { SEED_SKILLS, TEST_QUALITY_REVIEWER_PROMPT } from './seed-skills.js';
```

and insert this block after the `for (const a of seedAgents)` loop, before `return { workspaceId, userId };`:

```ts
  // ---- demo skills + the agent that uses them ----
  // Idempotent by name, like the agents above. Each skill gets its v1 snapshot
  // so seeded rows satisfy the same invariant the API maintains.
  const skillIds: string[] = [];
  for (const s of SEED_SKILLS) {
    let [existing] = await db
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.name, s.name)));
    if (!existing) {
      [existing] = await db
        .insert(t.skills)
        .values({
          workspaceId,
          name: s.name,
          description: s.description,
          type: s.type,
          source: 'manual',
          body: s.body,
          enabled: true,
          version: 1,
        })
        .returning();
      await db
        .insert(t.skillVersions)
        .values({ skillId: existing!.id, version: 1, body: s.body });
    }
    skillIds.push(existing!.id);
  }

  let [testAgent] = await db
    .select()
    .from(t.agents)
    .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.name, 'Test Quality Reviewer')));
  if (!testAgent) {
    [testAgent] = await db
      .insert(t.agents)
      .values({
        workspaceId,
        name: 'Test Quality Reviewer',
        description: 'Reviews tests: naming, assertions, mocking boundaries, edge cases.',
        provider: DEFAULT_PROVIDER,
        model: DEFAULT_MODEL,
        systemPrompt: TEST_QUALITY_REVIEWER_PROMPT,
        enabled: true,
        version: 1,
        createdBy: userId,
      })
      .returning();
  }
  await db
    .insert(t.agentSkills)
    .values(skillIds.map((skillId, i) => ({ agentId: testAgent!.id, skillId, order: i })))
    .onConflictDoNothing();
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd server && pnpm exec vitest run test/seed-skills.it.test.ts`
Expected: PASS — four skills, four v1 snapshots, four ordered links, and no duplication after a second `seed()`.

- [ ] **Step 6: Commit**

```bash
git add server/src/db/seed-skills.ts server/src/db/seed.ts server/test/seed-skills.it.test.ts
git commit -m "feat(seed): Test Quality Reviewer with four attached rubric skills"
```

---

### Task 8: Client data layer — skills hooks

**Files:**
- Create: `client/src/lib/hooks/skills.ts`
- Modify: `client/src/lib/hooks/index.ts`
- Modify: `client/src/lib/hooks/agents.ts`
- Test: `client/src/lib/hooks/skills.test.tsx`

**Interfaces:**
- Consumes: `api` from `client/src/lib/api.ts`; `Skill`, `SkillVersion`, `SkillImportPreview`, `AgentSkillLink` from `@devdigest/shared`.
- Produces: `useSkills`, `useSkill`, `useCreateSkill`, `useUpdateSkill`, `useDeleteSkill`, `useSkillVersions`, `useRestoreSkillVersion`, `useImportSkillPreview`, `useAgentSkills`, `useSetAgentSkills`, plus `CreateSkillInput` and `UpdateSkillPatch` (the name the code below uses).

- [ ] **Step 1: Write the failing test**

Create `client/src/lib/hooks/skills.test.tsx`:

```tsx
import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { useSkills, useUpdateSkill, useRestoreSkillVersion } from "./skills";

afterEach(cleanup);

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const SKILL = {
  id: "s1",
  name: "assertion-quality",
  description: "Assert on outcomes",
  type: "rubric",
  source: "manual",
  body: "# Rule",
  enabled: true,
  version: 2,
  evidence_files: null,
};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => (init?.method ? SKILL : [SKILL]),
    })),
  );
});

describe("skills hooks", () => {
  it("useSkills GETs /skills", async () => {
    const { result } = renderHook(() => useSkills(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual([SKILL]));
    expect(vi.mocked(fetch).mock.calls[0]![0]).toContain("/skills");
  });

  it("useUpdateSkill PUTs the patch to /skills/:id", async () => {
    const { result } = renderHook(() => useUpdateSkill(), { wrapper });
    result.current.mutate({ id: "s1", patch: { body: "# Changed" } });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const [url, init] = vi.mocked(fetch).mock.calls.at(-1)!;
    expect(url).toContain("/skills/s1");
    expect(init!.method).toBe("PUT");
    expect(JSON.parse(init!.body as string)).toEqual({ body: "# Changed" });
  });

  it("useRestoreSkillVersion POSTs the version to /skills/:id/restore", async () => {
    const { result } = renderHook(() => useRestoreSkillVersion(), { wrapper });
    result.current.mutate({ id: "s1", version: 1 });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const [url, init] = vi.mocked(fetch).mock.calls.at(-1)!;
    expect(url).toContain("/skills/s1/restore");
    expect(JSON.parse(init!.body as string)).toEqual({ version: 1 });
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd client && pnpm exec vitest run src/lib/hooks/skills.test.tsx`
Expected: FAIL — `./skills` does not exist.

- [ ] **Step 3: Write the hooks**

Create `client/src/lib/hooks/skills.ts`:

```ts
/* hooks/skills.ts — React Query hooks for the Skills library and skill editor. */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { Skill, SkillImportPreview, SkillType, SkillVersion } from "@devdigest/shared";

export interface CreateSkillInput {
  /** Optional — the server derives it from the body's first heading when blank. */
  name?: string;
  description?: string;
  type?: SkillType;
  body: string;
  enabled?: boolean;
}

export type UpdateSkillPatch = Partial<
  Pick<Skill, "name" | "description" | "type" | "body" | "enabled">
>;

export function useSkills() {
  return useQuery({ queryKey: ["skills"], queryFn: () => api.get<Skill[]>("/skills") });
}

export function useSkill(id: string | null | undefined) {
  return useQuery({
    queryKey: ["skill", id],
    queryFn: () => api.get<Skill>(`/skills/${id}`),
    enabled: !!id,
  });
}

export function useSkillVersions(id: string | null | undefined) {
  return useQuery({
    queryKey: ["skill-versions", id],
    queryFn: () => api.get<SkillVersion[]>(`/skills/${id}/versions`),
    enabled: !!id,
  });
}

export function useCreateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSkillInput) => api.post<Skill>("/skills", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["skills"] }),
  });
}

export function useUpdateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateSkillPatch }) =>
      api.put<Skill>(`/skills/${id}`, patch),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["skills"] });
      qc.setQueryData(["skill", data.id], data);
      // The header's version and the history list must not disagree.
      qc.invalidateQueries({ queryKey: ["skill-versions", data.id] });
    },
  });
}

export function useDeleteSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/skills/${id}`),
    onSuccess: (_d, id) => {
      qc.invalidateQueries({ queryKey: ["skills"] });
      qc.removeQueries({ queryKey: ["skill", id] });
      qc.removeQueries({ queryKey: ["skill-versions", id] });
    },
  });
}

export function useRestoreSkillVersion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      api.post<Skill>(`/skills/${id}/restore`, { version }),
    onSuccess: (data) => {
      qc.setQueryData(["skill", data.id], data);
      qc.invalidateQueries({ queryKey: ["skill-versions", data.id] });
      qc.invalidateQueries({ queryKey: ["skills"] });
    },
  });
}

/** Parse a pasted/uploaded file server-side. Persists nothing — Save does that. */
export function useImportSkillPreview() {
  return useMutation({
    mutationFn: ({ filename, content }: { filename: string; content: string }) =>
      api.post<SkillImportPreview>("/skills/import", { filename, content }),
  });
}
```

Append to `client/src/lib/hooks/agents.ts`:

```ts
import type { AgentSkillLink } from "@devdigest/shared";

/** Skills linked to an agent, ordered — the Skills tab's source of truth. */
export function useAgentSkills(agentId: string | null | undefined) {
  return useQuery({
    queryKey: ["agent-skills", agentId],
    queryFn: () => api.get<AgentSkillLink[]>(`/agents/${agentId}/skills`),
    enabled: !!agentId,
  });
}

/** Replace the agent's ordered skill set. Bumps the agent's version server-side. */
export function useSetAgentSkills(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (skillIds: string[]) =>
      api.post<AgentSkillLink[]>(`/agents/${agentId}/skills`, { skill_ids: skillIds }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agent-skills", agentId] });
      qc.invalidateQueries({ queryKey: ["agent", agentId] });
      qc.invalidateQueries({ queryKey: ["agents"] });
    },
  });
}
```

Add one line to `client/src/lib/hooks/index.ts`:

```ts
export * from "./skills";
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd client && pnpm exec vitest run src/lib/hooks/skills.test.tsx && pnpm typecheck`
Expected: PASS, typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add client/src/lib/hooks/
git commit -m "feat(skills): React Query hooks for skills and agent links"
```

---

### Task 9: Skills library screen, card, and the sidebar entry

**Files:**
- Create: `client/src/app/skills/page.tsx`
- Create: `client/src/app/skills/_components/SkillCard/{SkillCard.tsx,styles.ts,index.ts,SkillCard.test.tsx}`
- Create: `client/src/app/skills/_components/SkillsListView/{SkillsListView.tsx,helpers.ts,styles.ts,index.ts,SkillsListView.test.tsx}`
- Modify: `client/src/vendor/ui/nav.ts`

**Interfaces:**
- Consumes: `useSkills`, `useDeleteSkill` (Task 8); `skills.json` copy under `page.*` and `listItem.*`.
- Produces: `<SkillsListView/>`, `<SkillCard skill onClick/>`, `filterSkills(skills, query)`.

- [ ] **Step 1: Write the failing tests**

`client/src/app/skills/_components/SkillCard/SkillCard.test.tsx`:

```tsx
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import { SkillCard } from "./SkillCard";

afterEach(cleanup);

const SKILL: Skill = {
  id: "s1",
  name: "assertion-quality",
  description: "Assert on outcomes",
  type: "rubric",
  source: "manual",
  body: "# Rule",
  enabled: true,
  version: 2,
  evidence_files: null,
};

function renderCard(skill: Skill) {
  const qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
        <SkillCard skill={skill} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("SkillCard", () => {
  it("renders the name, type and enabled state", () => {
    renderCard(SKILL);
    expect(screen.getByText("assertion-quality")).toBeInTheDocument();
    expect(screen.getByText("rubric")).toBeInTheDocument();
    expect(screen.getByText("Enabled")).toBeInTheDocument();
  });

  it("shows Disabled for a disabled skill", () => {
    renderCard({ ...SKILL, enabled: false });
    expect(screen.getByText("Disabled")).toBeInTheDocument();
  });
});
```

`client/src/app/skills/_components/SkillsListView/SkillsListView.test.tsx`:

```tsx
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import shellMessages from "../../../../../messages/en/shell.json";
import { filterSkills } from "./helpers";

const SKILLS: Skill[] = [
  { id: "s1", name: "assertion-quality", description: "Assert on outcomes", type: "rubric", source: "manual", body: "#", enabled: true, version: 1, evidence_files: null },
  { id: "s2", name: "mocking-boundaries", description: "Mock at the boundary", type: "convention", source: "manual", body: "#", enabled: true, version: 1, evidence_files: null },
];

vi.mock("../../../../lib/hooks/skills", () => ({
  useSkills: () => ({ data: SKILLS, isLoading: false, isError: false, refetch: vi.fn() }),
  useDeleteSkill: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateSkill: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useImportSkillPreview: () => ({ mutateAsync: vi.fn(), isPending: false, data: undefined }),
}));

import { SkillsListView } from "./SkillsListView";

afterEach(cleanup);

function renderView() {
  const qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ skills: messages, shell: shellMessages }}>
        <SkillsListView />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("filterSkills", () => {
  it("matches name and description, case-insensitively", () => {
    expect(filterSkills(SKILLS, "MOCK").map((s) => s.id)).toEqual(["s2"]);
    expect(filterSkills(SKILLS, "outcomes").map((s) => s.id)).toEqual(["s1"]);
    expect(filterSkills(SKILLS, "  ")).toHaveLength(2);
  });
});

describe("SkillsListView", () => {
  it("renders the heading and every skill", () => {
    renderView();
    // The sidebar renders a "Skills" nav link too, so query the page heading
    // by role rather than by text.
    expect(screen.getByRole("heading", { name: "Skills" })).toBeInTheDocument();
    expect(screen.getByText("assertion-quality")).toBeInTheDocument();
    expect(screen.getByText("mocking-boundaries")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd client && pnpm exec vitest run src/app/skills`
Expected: FAIL — none of the modules exist.

- [ ] **Step 3: Write the card**

`client/src/app/skills/_components/SkillCard/styles.ts`:

```ts
import type React from "react";

export const s = {
  card: (active: boolean, enabled: boolean): React.CSSProperties => ({
    padding: "12px 14px",
    marginBottom: 8,
    borderRadius: 10,
    border: `1px solid ${active ? "var(--accent)" : "var(--border)"}`,
    background: "var(--bg-primary)",
    opacity: enabled ? 1 : 0.6,
    cursor: "pointer",
  }),
  headerRow: { display: "flex", alignItems: "center", gap: 8, marginBottom: 6 } as React.CSSProperties,
  name: { fontSize: 13, fontWeight: 650, flex: 1 } as React.CSSProperties,
  description: { fontSize: 12, color: "var(--text-secondary)", marginBottom: 8 } as React.CSSProperties,
  metaRow: { display: "flex", alignItems: "center", gap: 8 } as React.CSSProperties,
  state: { fontSize: 11, color: "var(--text-muted)" } as React.CSSProperties,
};
```

`client/src/app/skills/_components/SkillCard/SkillCard.tsx`:

```tsx
/* SkillCard — one row in the Skills library: name, type, enabled state, delete. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useDeleteSkill } from "../../../../lib/hooks/skills";
import { s } from "./styles";

export function SkillCard({
  skill,
  active,
  onClick,
}: {
  skill: Skill;
  active?: boolean;
  onClick?: () => void;
}) {
  const t = useTranslations("skills");
  const del = useDeleteSkill();
  return (
    <div onClick={onClick} style={s.card(!!active, skill.enabled)}>
      <div style={s.headerRow}>
        <Icon.Sparkles size={14} />
        <span style={s.name}>{skill.name}</span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (window.confirm(t("page.deleteConfirm", { name: skill.name }))) del.mutate(skill.id);
          }}
          disabled={del.isPending}
          aria-label={t("page.deleteSkill")}
          style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)" }}
        >
          <Icon.Trash size={13} />
        </button>
      </div>
      <div style={s.description}>{skill.description}</div>
      <div style={s.metaRow}>
        <Badge color="var(--text-secondary)">{t(`listItem.type.${skill.type}`)}</Badge>
        <span style={s.state}>
          {skill.enabled ? t("preview.enabled") : t("preview.disabled")}
        </span>
      </div>
    </div>
  );
}
```

Add the two missing keys to `client/messages/en/skills.json` under `page`:

```json
    "deleteSkill": "Delete skill",
    "deleteConfirm": "Delete skill \"{name}\"? This cannot be undone.",
```

- [ ] **Step 4: Write the list view and the route**

`client/src/app/skills/_components/SkillsListView/helpers.ts`:

```ts
import type { Skill } from "@devdigest/shared";

/** Case-insensitive match over name + description. A blank query matches all. */
export function filterSkills(skills: Skill[], query: string): Skill[] {
  const q = query.trim().toLowerCase();
  if (!q) return skills;
  return skills.filter(
    (s) => s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q),
  );
}
```

`client/src/app/skills/_components/SkillsListView/styles.ts`:

```ts
import type React from "react";

export const s = {
  wrap: { padding: "20px 28px", maxWidth: 920 } as React.CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 12, marginBottom: 16 } as React.CSSProperties,
  h1: { fontSize: 18, fontWeight: 700, flex: 1 } as React.CSSProperties,
  search: { marginBottom: 14, maxWidth: 320 } as React.CSSProperties,
};
```

`client/src/app/skills/_components/SkillsListView/SkillsListView.tsx`:

```tsx
/* SkillsListView — the Skills library: search, cards, empty state, import drawer. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton, TextInput } from "@devdigest/ui";
import { AppShell } from "../../../../components/app-shell";
import { useSkills } from "../../../../lib/hooks/skills";
import { SkillCard } from "../SkillCard";
import { ImportDrawer } from "../ImportDrawer";
import { filterSkills } from "./helpers";
import { s } from "./styles";

export function SkillsListView() {
  const t = useTranslations("skills");
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const { data, isLoading, isError, refetch } = useSkills();

  const crumb = [{ label: t("page.crumbLab") }, { label: t("page.crumbSkills") }];

  if (isError) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState fullScreen title={t("page.loadError")} onRetry={() => refetch()} />
      </AppShell>
    );
  }

  const skills = filterSkills(data ?? [], query);

  return (
    <AppShell crumb={crumb}>
      <div style={s.wrap}>
        <div style={s.header}>
          <h1 style={s.h1}>{t("page.heading")}</h1>
          <Button kind="primary" size="sm" icon="Plus" onClick={() => setDrawerOpen(true)}>
            {t("page.addSkill")}
          </Button>
        </div>
        <div style={s.search}>
          <TextInput value={query} onChange={setQuery} placeholder={t("page.searchPlaceholder")} />
        </div>
        {isLoading ? (
          <Skeleton height={140} />
        ) : skills.length === 0 ? (
          <EmptyState
            title={t("page.empty.title")}
            body={t("page.empty.body")}
            cta={t("page.addSkill")}
            onCta={() => setDrawerOpen(true)}
          />
        ) : (
          skills.map((skill) => (
            <SkillCard
              key={skill.id}
              skill={skill}
              onClick={() => router.push(`/skills/${skill.id}`)}
            />
          ))
        )}
      </div>
      <ImportDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </AppShell>
  );
}
```

`client/src/app/skills/_components/SkillsListView/index.ts` and `.../SkillCard/index.ts`:

```ts
export * from "./SkillsListView"; // and: export * from "./SkillCard";
```

`client/src/app/skills/page.tsx`:

```tsx
import { SkillsListView } from "./_components/SkillsListView";

/* Route: /skills (Skills library). Thin route entry — the view, its drawer,
   styles, helpers and i18n are colocated under _components/SkillsListView. */
export default function SkillsPage() {
  return <SkillsListView />;
}
```

- [ ] **Step 5: Add the sidebar entry**

In `client/src/vendor/ui/nav.ts`, one item in the `WORKSPACE` group (after `agents`) and one shortcut row:

```ts
      { key: "skills", label: "Skills", icon: "Sparkles", href: "/skills", gKey: "s" },
```

```ts
  { keys: "g s", label: "Go to Skills", group: "Navigation" },
```

This is a deliberate exception to the `*/src/vendor/**` do-not-touch rule, argued in `specs/agent-skills.md` — `NAV` is a hard-coded const with no injection point, and the command palette and `g`-nav are both generated from it. Note it in the commit body.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `cd client && pnpm exec vitest run src/app/skills && pnpm typecheck`
Expected: PASS. (`ImportDrawer` is written in Task 10 — until then, create it as a stub that renders `null` so this task's tests compile, and replace it there. Write the stub in this step, not later:
`client/src/app/skills/_components/ImportDrawer/ImportDrawer.tsx` exporting
`export function ImportDrawer(_: { open: boolean; onClose: () => void }) { return null; }`
plus its `index.ts`. Note `Drawer` from `@devdigest/ui` takes no `open` prop — the
real component in Task 10 returns `null` when closed.)

- [ ] **Step 7: Commit**

```bash
git add client/src/app/skills client/src/vendor/ui/nav.ts client/messages/en/skills.json
git commit -m "feat(skills): skills library screen, card and sidebar entry

The NAV entry edits the vendored design system, which the root CLAUDE.md marks
do-not-touch. Taken deliberately: NAV is a hard-coded const with no injection
point, and the command palette and g-nav are generated from it, so any other
route to /skills would leave both without it. Argued in specs/agent-skills.md."
```

---

### Task 10: Import drawer

**Files:**
- Modify: `client/src/app/skills/_components/ImportDrawer/ImportDrawer.tsx` (replaces the Task 9 stub)
- Create: `client/src/app/skills/_components/ImportDrawer/{styles.ts,ImportDrawer.test.tsx}`
- Modify: `client/messages/en/skills.json`

**Interfaces:**
- Consumes: `useImportSkillPreview`, `useCreateSkill` (Task 8).
- Produces: `<ImportDrawer open onClose/>` — two tabs (`create`, `file`), preview state, Save.

- [ ] **Step 1: Write the failing test**

`client/src/app/skills/_components/ImportDrawer/ImportDrawer.test.tsx`:

```tsx
import { describe, it, expect, afterEach, vi } from "vitest";
// `@testing-library/user-event` is deliberately NOT used anywhere in this repo —
// it is not a dependency. Interaction goes through `fireEvent`, which ships with
// @testing-library/react. Note the semantic difference: fireEvent.change REPLACES
// the value, so pass the full intended text rather than the delta.
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/skills.json";

const importPreview = vi.fn(async () => ({
  name: "Imported rule",
  description: "Be careful.",
  type: "custom" as const,
  body: "# Imported rule\nBe careful.",
  warnings: ["front-matter stripped"],
}));
const createSkill = vi.fn(async () => ({ id: "s9" }));

vi.mock("../../../../lib/hooks/skills", () => ({
  useImportSkillPreview: () => ({ mutateAsync: importPreview, isPending: false }),
  useCreateSkill: () => ({ mutateAsync: createSkill, isPending: false }),
}));

import { ImportDrawer } from "./ImportDrawer";

afterEach(cleanup);

function renderDrawer() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ImportDrawer open onClose={() => {}} />
    </NextIntlClientProvider>,
  );
}

describe("ImportDrawer", () => {
  it("parses pasted content and shows the warnings", async () => {
    renderDrawer();
    fireEvent.click(screen.getByText("From file"));
    fireEvent.change(screen.getByPlaceholderText("# Rule\nDescribe the rule…"), {
      target: { value: "# Imported rule" },
    });
    fireEvent.click(screen.getByText("Import skill"));

    expect(await screen.findByText("front-matter stripped")).toBeInTheDocument();
    expect(importPreview).toHaveBeenCalledWith(
      expect.objectContaining({ content: "# Imported rule" }),
    );
  });

  it("saves the preview through POST /skills, not the import endpoint", async () => {
    renderDrawer();
    fireEvent.click(screen.getByText("From file"));
    fireEvent.change(screen.getByPlaceholderText("# Rule\nDescribe the rule…"), {
      target: { value: "# Imported rule" },
    });
    fireEvent.click(screen.getByText("Import skill"));
    fireEvent.click(await screen.findByText("Save"));

    expect(createSkill).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Imported rule", body: "# Imported rule\nBe careful." }),
    );
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd client && pnpm exec vitest run src/app/skills/_components/ImportDrawer`
Expected: FAIL — the stub renders nothing.

- [ ] **Step 3: Write the drawer**

`client/src/app/skills/_components/ImportDrawer/styles.ts`:

```ts
import type React from "react";

export const s = {
  body: { padding: "16px 20px", display: "flex", flexDirection: "column", gap: 12 } as React.CSSProperties,
  warnings: { fontSize: 12, color: "var(--sev-warning, var(--text-secondary))" } as React.CSSProperties,
  actions: { display: "flex", gap: 8, marginTop: 8 } as React.CSSProperties,
};
```

`client/src/app/skills/_components/ImportDrawer/ImportDrawer.tsx`:

```tsx
/* ImportDrawer — add a skill by writing it or by importing a text file.
   The file tab parses server-side (POST /skills/import) into a preview; nothing
   is persisted until Save, which is a normal POST /skills. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Drawer, FormField, Tabs, TextInput, Textarea } from "@devdigest/ui";
import type { SkillImportPreview } from "@devdigest/shared";
import { useCreateSkill, useImportSkillPreview } from "../../../../lib/hooks/skills";
import { s } from "./styles";

export function ImportDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations("skills");
  const [tab, setTab] = React.useState("create");
  const [name, setName] = React.useState("");
  const [body, setBody] = React.useState("");
  const [filename, setFilename] = React.useState("pasted.md");
  const [preview, setPreview] = React.useState<SkillImportPreview | null>(null);

  const importPreview = useImportSkillPreview();
  const create = useCreateSkill();

  const reset = () => {
    setName("");
    setBody("");
    setPreview(null);
    setFilename("pasted.md");
  };

  const parse = async () => setPreview(await importPreview.mutateAsync({ filename, content: body }));

  const saveCreated = async () => {
    await create.mutateAsync({ ...(name ? { name } : {}), body });
    reset();
    onClose();
  };

  const savePreview = async () => {
    if (!preview) return;
    await create.mutateAsync({
      name: preview.name,
      description: preview.description,
      type: preview.type,
      body: preview.body,
    });
    reset();
    onClose();
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFilename(file.name);
    setBody(await file.text());
  };

  // `Drawer` has no `open` prop — it renders a fixed overlay unconditionally, so
  // the caller's open state is gated here.
  if (!open) return null;

  return (
    <Drawer onClose={onClose} title={t("drawer.title")} subtitle={t("drawer.subtitle")}>
      <Tabs
        tabs={[
          // NOT t("file.import"): that is the submit button's label ("Import
          // skill"), and Tabs renders every tab button regardless of selection, so
          // reusing it puts the same text on a tab and on the primary button at
          // once — ambiguous to a test and confusing to a reader.
          { key: "create", label: t("drawer.tabs.create") },
          { key: "file", label: t("drawer.tabs.file") },
        ]}
        value={tab}
        onChange={setTab}
        pad="0 20px"
      />
      <div style={s.body}>
        <FormField label={t("file.nameLabel")} hint={t("file.nameHint")}>
          {/* Once a preview exists it owns both the value AND the setter. Reading
              from preview.name while writing to setName would freeze the field:
              the input is controlled by a value that never changes, so every
              keystroke is discarded and Save quietly sends the parsed name. */}
          <TextInput
            value={preview ? preview.name : name}
            onChange={preview ? (v) => setPreview({ ...preview, name: v }) : setName}
            placeholder={t("file.namePlaceholder")}
          />
        </FormField>

        {tab === "file" && <input type="file" accept=".md,.markdown,.txt" onChange={onFile} />}

        <FormField label={t("file.bodyLabel")} hint={t("file.bodyHint")}>
          <Textarea
            value={preview?.body ?? body}
            onChange={preview ? (v) => setPreview({ ...preview, body: v }) : setBody}
            rows={12}
            placeholder={t("file.bodyPlaceholder")}
          />
        </FormField>

        {preview?.warnings.map((w) => (
          <div key={w} style={s.warnings}>
            {w}
          </div>
        ))}

        <div style={s.actions}>
          {tab === "file" && !preview && (
            <Button kind="primary" onClick={parse} disabled={!body || importPreview.isPending}>
              {importPreview.isPending ? t("file.importing") : t("file.import")}
            </Button>
          )}
          {(tab === "create" || preview) && (
            <Button
              kind="primary"
              onClick={preview ? savePreview : saveCreated}
              disabled={!(preview?.body ?? body) || create.isPending}
            >
              {create.isPending ? t("file.importing") : t("preview.save")}
            </Button>
          )}
          <Button kind="secondary" onClick={onClose}>
            {t("detail.editor.config.cancel")}
          </Button>
        </div>
      </div>
    </Drawer>
  );
}
```

Two i18n keys are this task's to add, because nothing else in `skills.json` covers them:

```json
// under "drawer" → "tabs", beside the existing file/url/community entries
"create": "Create",
// under a new "detail" → "editor" → "config" object (Task 11 extends this same
// block, so keep it mergeable rather than replacing it later)
"cancel": "Cancel",
```

- [ ] **Step 4: Run it to verify it passes**

Run: `cd client && pnpm exec vitest run src/app/skills`
Expected: PASS — both drawer tests plus Task 9's.

- [ ] **Step 5: Commit**

```bash
git add client/src/app/skills/_components/ImportDrawer client/messages/en/skills.json
git commit -m "feat(skills): import drawer with a server-parsed, non-persisted preview"
```

---

### Task 11: Skill editor — Config and Preview tabs

**Files:**
- Create: `client/src/app/skills/[id]/page.tsx`
- Create: `client/src/app/skills/[id]/_components/SkillEditor/{SkillEditor.tsx,constants.ts,styles.ts,index.ts}`
- Create: `client/src/app/skills/[id]/_components/SkillEditor/_components/ConfigTab/{ConfigTab.tsx,styles.ts,index.ts,ConfigTab.test.tsx}`
- Create: `client/src/app/skills/[id]/_components/SkillEditor/_components/PreviewTab/{PreviewTab.tsx,styles.ts,index.ts}`
- Modify: `client/messages/en/skills.json`

**Interfaces:**
- Consumes: `useSkill`, `useUpdateSkill` (Task 8); `Markdown`, `Tabs` from `@devdigest/ui`.
- Produces: `<SkillEditor skill tab onTab/>`, `EDITOR_TABS`, `<ConfigTab skill/>`, `<PreviewTab skill/>`.

- [ ] **Step 1: Add the i18n block**

In `client/messages/en/skills.json`, inside `detail`, add:

```json
    "editor": {
      "tabs": { "config": "Config", "preview": "Preview", "versions": "Versions" },
      "config": {
        "title": "Configuration",
        "enabled": "Enabled",
        "name": "Name",
        "description": "Description",
        "descriptionHint": "Write it as a directive — what this skill instructs the agent to do.",
        "type": "Type",
        "body": "Skill body",
        "bodyHint": "Saving a changed body creates a new immutable version.",
        "unsaved": "unsaved",
        "save": "Save",
        "saving": "Saving…",
        "savedToast": "Skill saved (v{version})",
        "cancel": "Cancel"
      },
      "preview": { "caption": "Rendered as the reviewing agent receives it" },
      "versions": {
        "title": "Version history",
        "subtitle": "{count} versions",
        "current": "Current",
        "diff": "Diff",
        "hideDiff": "Hide diff",
        "restore": "Restore",
        "restoreConfirm": "Restore v{version}? This creates a new version with the old body.",
        "restoredToast": "Restored to v{version}'s body (now v{newVersion})",
        "noneYet": "No version history yet."
      }
    }
```

- [ ] **Step 2: Write the failing test**

`.../ConfigTab/ConfigTab.test.tsx`:

```tsx
import { describe, it, expect, afterEach, vi } from "vitest";
// No `@testing-library/user-event` in this repo — use fireEvent, and remember it
// REPLACES an input's value rather than appending to it.
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
// 8 levels, not 7: `messages/` sits beside `src/`, one above it, while the
// sibling `lib/` imports in this file legitimately take 7.
import messages from "../../../../../../../../messages/en/skills.json";
import { ToastProvider } from "../../../../../../../lib/toast";

const mutate = vi.fn();
vi.mock("../../../../../../../lib/hooks/skills", () => ({
  useUpdateSkill: () => ({ mutate, isPending: false }),
}));

import { ConfigTab } from "./ConfigTab";

afterEach(() => {
  cleanup();
  mutate.mockReset();
});

const SKILL: Skill = {
  id: "s1",
  name: "assertion-quality",
  description: "Assert on outcomes",
  type: "rubric",
  source: "manual",
  body: "# Rule",
  enabled: true,
  version: 2,
  evidence_files: null,
};

function renderTab(skill: Skill = SKILL) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ToastProvider>
        <ConfigTab skill={skill} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("Skill ConfigTab", () => {
  it("marks the form unsaved once the body changes", () => {
    renderTab();
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue("# Rule"), { target: { value: "# Rule more" } });
    expect(screen.getByText("unsaved")).toBeInTheDocument();
  });

  it("saves the edited body through the update hook", () => {
    renderTab();
    fireEvent.change(screen.getByDisplayValue("# Rule"), { target: { value: "# Rule more" } });
    fireEvent.click(screen.getByText("Save"));
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ id: "s1", patch: expect.objectContaining({ body: "# Rule more" }) }),
      expect.anything(),
    );
  });
});
```

- [ ] **Step 3: Run it to verify it fails**

Run: `cd client && pnpm exec vitest run "src/app/skills/[id]"`
Expected: FAIL — `./ConfigTab` does not exist.

- [ ] **Step 4: Write the tabs and the editor shell**

`.../SkillEditor/constants.ts`:

```ts
import type { IconName } from "@devdigest/ui";

/** Editor tab descriptor. `labelKey` resolves under the `skills` namespace. */
export interface SkillEditorTab {
  key: string;
  labelKey: string;
  icon: IconName;
}

export const EDITOR_TABS: readonly SkillEditorTab[] = [
  { key: "config", labelKey: "detail.editor.tabs.config", icon: "Settings" },
  { key: "preview", labelKey: "detail.editor.tabs.preview", icon: "Eye" },
  { key: "versions", labelKey: "detail.editor.tabs.versions", icon: "Clock" },
];

export const VALID_SKILL_TABS = EDITOR_TABS.map((t) => t.key);

/** The four SkillType values, for the Type select. */
export const SKILL_TYPE_VALUES = ["rubric", "convention", "security", "custom"] as const;
```

`Eye` and `Clock` are both in the icon registry (`client/src/vendor/ui/icons.tsx`) — verified. Do not add icons to that vendored file.

`.../SkillEditor/styles.ts`:

```ts
import type React from "react";

export const s = {
  wrap: { display: "flex", flexDirection: "column", minHeight: 0 } as React.CSSProperties,
  tabsBar: { borderBottom: "1px solid var(--border)" } as React.CSSProperties,
  body: { padding: "20px 28px", overflow: "auto" } as React.CSSProperties,
};
```

`.../SkillEditor/SkillEditor.tsx`:

```tsx
/* SkillEditor — Config / Preview / Versions over one skill. Tab state lives in
   ?tab= so a version link can be shared. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Tabs } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { ConfigTab } from "./_components/ConfigTab";
import { PreviewTab } from "./_components/PreviewTab";
import { VersionsTab } from "./_components/VersionsTab";
import { EDITOR_TABS } from "./constants";
import { s } from "./styles";

export function SkillEditor({
  skill,
  tab,
  onTab,
}: {
  skill: Skill;
  tab: string;
  onTab: (t: string) => void;
}) {
  const t = useTranslations("skills");
  const tabs = EDITOR_TABS.map((tb) => ({ key: tb.key, label: t(tb.labelKey), icon: tb.icon }));
  return (
    <div style={s.wrap}>
      <div style={s.tabsBar}>
        <Tabs tabs={tabs} value={tab} onChange={onTab} pad="0 24px" />
      </div>
      <div style={s.body}>
        {tab === "preview" && <PreviewTab skill={skill} />}
        {tab === "versions" && <VersionsTab skill={skill} />}
        {tab === "config" && <ConfigTab skill={skill} />}
      </div>
    </div>
  );
}
```

`VersionsTab` lands in Task 12; create it now as a stub returning `null` (plus `index.ts`) so this compiles, and replace it there.

- [ ] **Step 5: Write ConfigTab and PreviewTab**

`.../ConfigTab/styles.ts`:

```ts
import type React from "react";

export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 12, maxWidth: 780 } as React.CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 10 } as React.CSSProperties,
  h2: { fontSize: 15, fontWeight: 700, flex: 1 } as React.CSSProperties,
  unsaved: { fontSize: 11, color: "var(--text-muted)" } as React.CSSProperties,
  enabledLabel: { display: "flex", alignItems: "center", gap: 8, fontSize: 12 } as React.CSSProperties,
};
```

`.../ConfigTab/ConfigTab.tsx`:

```tsx
/* ConfigTab — edit a skill's name, description, type, enabled flag and body.
   A changed body creates a new immutable version server-side. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, FormField, SelectInput, Textarea, TextInput, Toggle } from "@devdigest/ui";
import type { Skill, SkillType } from "@devdigest/shared";
import { useUpdateSkill } from "../../../../../../../lib/hooks/skills";
import { useToast } from "../../../../../../../lib/toast";
import { SKILL_TYPE_VALUES } from "../../constants";
import { s } from "./styles";

export function ConfigTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const update = useUpdateSkill();

  const [name, setName] = React.useState(skill.name);
  const [description, setDescription] = React.useState(skill.description);
  const [type, setType] = React.useState<SkillType>(skill.type);
  const [body, setBody] = React.useState(skill.body);
  const [enabled, setEnabled] = React.useState(skill.enabled);

  // Reset the local form when switching skills.
  React.useEffect(() => {
    setName(skill.name);
    setDescription(skill.description);
    setType(skill.type);
    setBody(skill.body);
    setEnabled(skill.enabled);
  }, [skill.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty =
    name !== skill.name ||
    description !== skill.description ||
    type !== skill.type ||
    body !== skill.body ||
    enabled !== skill.enabled;

  const typeOptions = SKILL_TYPE_VALUES.map((v) => ({ value: v, label: t(`listItem.type.${v}`) }));

  const save = () =>
    update.mutate(
      { id: skill.id, patch: { name, description, type, body, enabled } },
      {
        onSuccess: (data) =>
          toast.success(t("detail.editor.config.savedToast", { version: data.version })),
      },
    );

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("detail.editor.config.title")}</h2>
        {dirty && <span style={s.unsaved}>{t("detail.editor.config.unsaved")}</span>}
        <label style={s.enabledLabel}>
          {t("detail.editor.config.enabled")}
          <Toggle on={enabled} onChange={setEnabled} size={16} />
        </label>
      </div>
      <FormField label={t("detail.editor.config.name")} required>
        <TextInput value={name} onChange={setName} />
      </FormField>
      <FormField
        label={t("detail.editor.config.description")}
        hint={t("detail.editor.config.descriptionHint")}
      >
        <TextInput value={description} onChange={setDescription} />
      </FormField>
      <FormField label={t("detail.editor.config.type")}>
        <SelectInput value={type} onChange={(v) => setType(v as SkillType)} options={typeOptions} />
      </FormField>
      <FormField label={t("detail.editor.config.body")} hint={t("detail.editor.config.bodyHint")}>
        <Textarea value={body} onChange={setBody} rows={18} />
      </FormField>
      <div>
        <Button kind="primary" onClick={save} disabled={!dirty || update.isPending}>
          {update.isPending ? t("detail.editor.config.saving") : t("detail.editor.config.save")}
        </Button>
      </div>
    </div>
  );
}
```

`.../PreviewTab/styles.ts` and `.../PreviewTab/PreviewTab.tsx`:

```ts
import type React from "react";

export const s = {
  caption: { fontSize: 11, color: "var(--text-muted)", marginBottom: 10 } as React.CSSProperties,
  body: { fontSize: 13, maxWidth: 780 } as React.CSSProperties,
};
```

```tsx
/* PreviewTab — the skill body as the reviewing agent receives it. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Markdown } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { s } from "./styles";

export function PreviewTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  return (
    <div>
      <div style={s.caption}>{t("detail.editor.preview.caption")}</div>
      <div style={s.body}>
        <Markdown>{skill.body}</Markdown>
      </div>
    </div>
  );
}
```

- [ ] **Step 6: Write the route entry**

`client/src/app/skills/[id]/page.tsx`:

```tsx
/* /skills/:id — Skill editor. Left: the skills list; right: Config / Preview /
   Versions for the selected skill. Tab state lives in ?tab=. */
"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { AppShell } from "../../../components/app-shell";
import { SkillEditor } from "./_components/SkillEditor";
import { VALID_SKILL_TABS } from "./_components/SkillEditor/constants";
import { useSkill } from "../../../lib/hooks/skills";

export default function SkillEditorPage() {
  const t = useTranslations("skills");
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { data: skill, isLoading, isError, refetch } = useSkill(id);

  const requested = search.get("tab") ?? "";
  const tab = VALID_SKILL_TABS.includes(requested) ? requested : "config";
  const setTab = (next: string) => {
    const sp = new URLSearchParams(search.toString());
    sp.set("tab", next);
    router.replace(`/skills/${id}?${sp.toString()}`);
  };

  const crumb = [
    { label: t("page.crumbLab") },
    { label: t("page.crumbSkills"), href: "/skills" },
    { label: skill?.name ?? t("detail.crumbSkill") },
  ];

  if (isError || (!isLoading && !skill)) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState
          fullScreen
          title={t("detail.notFound.title")}
          body={t("detail.notFound.body")}
          onRetry={() => refetch()}
        />
      </AppShell>
    );
  }

  return (
    <AppShell crumb={crumb}>
      {isLoading || !skill ? (
        <div style={{ padding: 28, display: "flex", flexDirection: "column", gap: 16 }}>
          <Skeleton height={24} width={240} />
          <Skeleton height={200} />
        </div>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 28px 0" }}>
            <Icon.Sparkles size={18} style={{ color: "var(--accent)" }} />
            <h1 style={{ fontSize: 18, fontWeight: 700 }}>{skill.name}</h1>
            <Badge color="var(--text-secondary)" mono>
              {t("preview.version", { version: skill.version })}
            </Badge>
            {!skill.enabled && <Badge color="var(--text-muted)">{t("preview.disabled")}</Badge>}
          </div>
          <SkillEditor skill={skill} tab={tab} onTab={setTab} />
        </>
      )}
    </AppShell>
  );
}
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `cd client && pnpm exec vitest run src/app/skills && pnpm typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add "client/src/app/skills/[id]" client/messages/en/skills.json
git commit -m "feat(skills): skill editor with Config and Preview tabs"
```

---

### Task 12: Versions tab and the line diff

**Files:**
- Modify: `client/src/app/skills/[id]/_components/SkillEditor/_components/VersionsTab/VersionsTab.tsx` (replaces the Task 11 stub)
- Create: `.../VersionsTab/{helpers.ts,styles.ts,helpers.test.ts,VersionsTab.test.tsx}`

**Interfaces:**
- Consumes: `useSkillVersions`, `useRestoreSkillVersion` (Task 8).
- Produces: `diffLines(from: string, to: string): SkillDiffLine[]` where `SkillDiffLine = { text: string; kind: "ctx" | "add" | "del" }`; `<VersionsTab skill/>`.

- [ ] **Step 1: Write the failing tests**

`.../VersionsTab/helpers.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { diffLines } from "./helpers";

describe("diffLines", () => {
  it("marks every line ctx when the bodies match", () => {
    expect(diffLines("a\nb", "a\nb")).toEqual([
      { text: "a", kind: "ctx" },
      { text: "b", kind: "ctx" },
    ]);
  });

  it("marks an added line", () => {
    expect(diffLines("a", "a\nb")).toEqual([
      { text: "a", kind: "ctx" },
      { text: "b", kind: "add" },
    ]);
  });

  it("marks a removed line", () => {
    expect(diffLines("a\nb", "a")).toEqual([
      { text: "a", kind: "ctx" },
      { text: "b", kind: "del" },
    ]);
  });

  it("marks a replaced line as one del and one add", () => {
    expect(diffLines("a\nold", "a\nnew")).toEqual([
      { text: "a", kind: "ctx" },
      { text: "old", kind: "del" },
      { text: "new", kind: "add" },
    ]);
  });

  it("treats an empty from as all additions", () => {
    expect(diffLines("", "a")).toEqual([
      { text: "", kind: "del" },
      { text: "a", kind: "add" },
    ]);
  });
});
```

`.../VersionsTab/VersionsTab.test.tsx`:

```tsx
import { describe, it, expect, afterEach, vi } from "vitest";
// No `@testing-library/user-event` in this repo — use fireEvent.
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
// 8 levels, not 7: `messages/` sits beside `src/`, one above it, while the
// sibling `lib/` imports in this file legitimately take 7.
import messages from "../../../../../../../../messages/en/skills.json";
import { ToastProvider } from "../../../../../../../lib/toast";

const restore = vi.fn();
vi.mock("../../../../../../../lib/hooks/skills", () => ({
  useSkillVersions: () => ({
    data: [
      { skill_id: "s1", version: 2, body: "# Two", created_at: "2026-08-04T10:00:00.000Z" },
      { skill_id: "s1", version: 1, body: "# One", created_at: "2026-08-03T10:00:00.000Z" },
    ],
    isLoading: false,
  }),
  useRestoreSkillVersion: () => ({ mutate: restore, isPending: false }),
}));

import { VersionsTab } from "./VersionsTab";

afterEach(() => {
  cleanup();
  restore.mockReset();
  vi.unstubAllGlobals();
});

const SKILL: Skill = {
  id: "s1",
  name: "assertion-quality",
  description: "",
  type: "rubric",
  source: "manual",
  body: "# Two",
  enabled: true,
  version: 2,
  evidence_files: null,
};

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ToastProvider>
        <VersionsTab skill={SKILL} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("VersionsTab", () => {
  it("lists versions newest-first and marks the current one", () => {
    renderTab();
    expect(screen.getByText("2 versions")).toBeInTheDocument();
    expect(screen.getByText("Current")).toBeInTheDocument();
  });

  it("restores after confirmation", () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    renderTab();
    fireEvent.click(screen.getByText("Restore"));
    expect(restore).toHaveBeenCalledWith({ id: "s1", version: 1 }, expect.anything());
  });

  it("does not restore when the confirm is dismissed", () => {
    vi.stubGlobal("confirm", vi.fn(() => false));
    renderTab();
    fireEvent.click(screen.getByText("Restore"));
    expect(restore).not.toHaveBeenCalled();
  });

  it("shows the diff of a past version against the current body", () => {
    renderTab();
    fireEvent.click(screen.getByText("Diff"));
    expect(screen.getByText("# One")).toBeInTheDocument();
    expect(screen.getByText("# Two")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd client && pnpm exec vitest run "src/app/skills/[id]/_components/SkillEditor/_components/VersionsTab"`
Expected: FAIL — `./helpers` does not exist and the stub renders nothing.

- [ ] **Step 3: Implement the diff**

`.../VersionsTab/helpers.ts`:

```ts
/** Same vocabulary as the diff viewer's line kinds. */
export type SkillDiffLine = { text: string; kind: "ctx" | "add" | "del" };

/**
 * Line-level diff of an older body against the current one, via the classic LCS
 * table. Both bodies already come down in the /versions response, so this stays
 * on the client and needs no library.
 */
export function diffLines(from: string, to: string): SkillDiffLine[] {
  const a = from.split("\n");
  const b = to.split("\n");

  // lcs[i][j] = length of the longest common subsequence of a[i..] and b[j..]
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i]![j] =
        a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }

  const out: SkillDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ text: a[i]!, kind: "ctx" });
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push({ text: a[i]!, kind: "del" });
      i++;
    } else {
      out.push({ text: b[j]!, kind: "add" });
      j++;
    }
  }
  while (i < a.length) out.push({ text: a[i++]!, kind: "del" });
  while (j < b.length) out.push({ text: b[j++]!, kind: "add" });
  return out;
}
```

- [ ] **Step 4: Write the tab**

`.../VersionsTab/styles.ts`:

```ts
import type React from "react";

export const s = {
  wrap: { maxWidth: 780 } as React.CSSProperties,
  header: { display: "flex", alignItems: "baseline", gap: 10, marginBottom: 12 } as React.CSSProperties,
  h2: { fontSize: 15, fontWeight: 700 } as React.CSSProperties,
  subtitle: { fontSize: 12, color: "var(--text-muted)" } as React.CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "8px 10px",
    borderBottom: "1px solid var(--border)",
    fontSize: 12,
  } as React.CSSProperties,
  version: { fontWeight: 650, width: 44 } as React.CSSProperties,
  when: { color: "var(--text-muted)", flex: 1 } as React.CSSProperties,
  diffLine: (kind: "ctx" | "add" | "del"): React.CSSProperties => ({
    background:
      kind === "add" ? "var(--code-add)" : kind === "del" ? "var(--code-del)" : "transparent",
    color:
      kind === "add"
        ? "var(--code-add-text)"
        : kind === "del"
          ? "var(--code-del-text)"
          : "var(--text-secondary)",
    padding: "0 8px",
    whiteSpace: "pre-wrap",
    fontSize: 12,
  }),
};
```

`.../VersionsTab/VersionsTab.tsx`:

```tsx
/* VersionsTab — immutable body history. Diff is computed client-side from the
   bodies the /versions response already carries; Restore appends a new version
   with the old body rather than rewriting history. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Skeleton } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import {
  useRestoreSkillVersion,
  useSkillVersions,
} from "../../../../../../../lib/hooks/skills";
import { useToast } from "../../../../../../../lib/toast";
import { diffLines } from "./helpers";
import { s } from "./styles";

export function VersionsTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const { data: versions, isLoading } = useSkillVersions(skill.id);
  const restore = useRestoreSkillVersion();
  const [openDiff, setOpenDiff] = React.useState<number | null>(null);

  if (isLoading) return <Skeleton height={160} />;
  if (!versions || versions.length === 0) {
    return <div style={s.subtitle}>{t("detail.editor.versions.noneYet")}</div>;
  }

  const onRestore = (version: number) => {
    if (!window.confirm(t("detail.editor.versions.restoreConfirm", { version }))) return;
    restore.mutate(
      { id: skill.id, version },
      {
        onSuccess: (data) =>
          toast.success(
            t("detail.editor.versions.restoredToast", { version, newVersion: data.version }),
          ),
      },
    );
  };

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("detail.editor.versions.title")}</h2>
        <span style={s.subtitle}>
          {t("detail.editor.versions.subtitle", { count: versions.length })}
        </span>
      </div>
      {versions.map((v) => (
        <div key={v.version}>
          <div style={s.row}>
            <span className="mono" style={s.version}>
              {t("preview.version", { version: v.version })}
            </span>
            <span style={s.when}>{new Date(v.created_at).toLocaleString()}</span>
            {v.version === skill.version ? (
              <Badge color="var(--accent)">{t("detail.editor.versions.current")}</Badge>
            ) : (
              <>
                <Button
                  kind="secondary"
                  size="sm"
                  onClick={() => setOpenDiff(openDiff === v.version ? null : v.version)}
                >
                  {openDiff === v.version
                    ? t("detail.editor.versions.hideDiff")
                    : t("detail.editor.versions.diff")}
                </Button>
                <Button
                  kind="secondary"
                  size="sm"
                  onClick={() => onRestore(v.version)}
                  disabled={restore.isPending}
                >
                  {t("detail.editor.versions.restore")}
                </Button>
              </>
            )}
          </div>
          {openDiff === v.version && (
            <div className="mono">
              {diffLines(v.body, skill.body).map((line, i) => (
                <div key={i} style={s.diffLine(line.kind)}>
                  {line.text}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd client && pnpm exec vitest run src/app/skills && pnpm typecheck`
Expected: PASS (5 diff cases + 4 tab cases + earlier tasks').

- [ ] **Step 6: Commit**

```bash
git add "client/src/app/skills/[id]/_components/SkillEditor/_components/VersionsTab"
git commit -m "feat(skills): version history with a client-side line diff and restore"
```

---

### Task 13: Agent editor — Skills tab

**Files:**
- Create: `client/src/app/agents/[id]/_components/AgentEditor/_components/SkillsTab/{SkillsTab.tsx,helpers.ts,styles.ts,index.ts,SkillsTab.test.tsx}`
- Modify: `client/src/app/agents/[id]/_components/AgentEditor/{AgentEditor.tsx,constants.ts}`
- Modify: `client/src/app/agents/[id]/page.tsx`
- Modify: `client/src/app/agents/_components/AgentsListView/AgentsListView.tsx`
- Test: `client/src/app/agents/[id]/_components/AgentEditor/AgentEditor.test.tsx`

**Interfaces:**
- Consumes: `useSkills` (Task 8), `useAgentSkills`, `useSetAgentSkills` (Task 8).
- Produces: `<SkillsTab agent/>`, `moveSkill(ids: string[], id: string, delta: -1 | 1): string[]`.

- [ ] **Step 1: Write the failing tests**

`.../SkillsTab/SkillsTab.test.tsx`:

```tsx
import { describe, it, expect, afterEach, vi } from "vitest";
// No `@testing-library/user-event` in this repo — use fireEvent.
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent } from "@devdigest/shared";
// 8 ups: `messages/` sits beside `src/`. The `lib/` imports below take 7.
import messages from "../../../../../../../../messages/en/agents.json";
import { moveSkill } from "./helpers";

const setSkills = vi.fn();

vi.mock("../../../../../../../lib/hooks/skills", () => ({
  useSkills: () => ({
    data: [
      { id: "s1", name: "assertion-quality", description: "", type: "rubric", source: "manual", body: "#", enabled: true, version: 1, evidence_files: null },
      { id: "s2", name: "mocking-boundaries", description: "", type: "convention", source: "manual", body: "#", enabled: true, version: 1, evidence_files: null },
    ],
    isLoading: false,
  }),
}));

vi.mock("../../../../../../../lib/hooks/agents", () => ({
  useAgentSkills: () => ({ data: [{ agent_id: "ag1", skill_id: "s1", order: 0 }], isLoading: false }),
  useSetAgentSkills: () => ({ mutate: setSkills, isPending: false }),
}));

import { SkillsTab } from "./SkillsTab";

afterEach(() => {
  cleanup();
  setSkills.mockReset();
});

const AGENT = { id: "ag1", name: "Test Quality Reviewer" } as Agent;

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ agents: messages }}>
      <SkillsTab agent={AGENT} />
    </NextIntlClientProvider>,
  );
}

describe("moveSkill", () => {
  it("moves an id up and down without losing entries", () => {
    expect(moveSkill(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveSkill(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
  });

  it("is a no-op at the edges", () => {
    expect(moveSkill(["a", "b"], "a", -1)).toEqual(["a", "b"]);
    expect(moveSkill(["a", "b"], "b", 1)).toEqual(["a", "b"]);
  });
});

describe("SkillsTab", () => {
  it("shows attached vs total", () => {
    renderTab();
    expect(screen.getByText("1 of 2 enabled")).toBeInTheDocument();
  });

  // `Toggle` renders its own <button role="switch"> and takes no label prop, so
  // the switches are addressed by the order the component guarantees: attached
  // skills first (in prompt order), then the rest of the library.
  it("attaching a skill posts the full ordered set", () => {
    renderTab();
    fireEvent.click(screen.getAllByRole("switch")[1]!); // mocking-boundaries
    expect(setSkills).toHaveBeenCalledWith(["s1", "s2"]);
  });

  it("detaching a skill posts the remaining set", () => {
    renderTab();
    fireEvent.click(screen.getAllByRole("switch")[0]!); // assertion-quality
    expect(setSkills).toHaveBeenCalledWith([]);
  });

  it("offers reorder controls only for attached skills", () => {
    renderTab();
    expect(screen.getByLabelText("move assertion-quality up")).toBeDisabled(); // only one attached
    expect(screen.queryByLabelText("move mocking-boundaries up")).not.toBeInTheDocument();
  });
});
```

Extend `AgentEditor.test.tsx` with a tab-switch case (the mock at the top of that file needs `useAgentSkills`/`useSetAgentSkills` added, plus a `../../../../../lib/hooks/skills` mock):

```tsx
  it("renders the Skills tab when tab=skills", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="skills" onTab={() => {}} />);
    // The tab button always renders "Skills" too, so query the heading by role.
    expect(screen.getByRole("heading", { name: "Skills" })).toBeInTheDocument();
    expect(screen.queryByText("Configuration")).not.toBeInTheDocument();
  });
```

- [ ] **Step 2: Run them to verify they fail**

Run: `cd client && pnpm exec vitest run "src/app/agents"`
Expected: FAIL — `SkillsTab` does not exist and the editor always renders `ConfigTab`.

- [ ] **Step 3: Write the helper and the tab**

`.../SkillsTab/helpers.ts`:

```ts
/** Move `id` by `delta` within the ordered list. Out-of-range moves are no-ops. */
export function moveSkill(ids: string[], id: string, delta: -1 | 1): string[] {
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  const next = [...ids];
  next.splice(to, 0, next.splice(from, 1)[0]!);
  return next;
}
```

`.../SkillsTab/styles.ts`:

```ts
import type React from "react";

export const s = {
  wrap: { maxWidth: 780 } as React.CSSProperties,
  header: { display: "flex", alignItems: "baseline", gap: 10, marginBottom: 6 } as React.CSSProperties,
  h2: { fontSize: 15, fontWeight: 700 } as React.CSSProperties,
  count: { fontSize: 12, color: "var(--text-muted)" } as React.CSSProperties,
  hint: { fontSize: 11, color: "var(--text-muted)", marginBottom: 12 } as React.CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "8px 10px",
    borderBottom: "1px solid var(--border)",
    fontSize: 12,
  } as React.CSSProperties,
  name: { flex: 1 } as React.CSSProperties,
};
```

`.../SkillsTab/SkillsTab.tsx`:

```tsx
/* SkillsTab — attach, detach and order the skills this agent sends. Order is
   prompt order, so the up/down controls are functional, not cosmetic. Saving
   posts the whole ordered set and bumps the agent's version server-side. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Skeleton, Toggle } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { useSkills } from "../../../../../../../lib/hooks/skills";
import { useAgentSkills, useSetAgentSkills } from "../../../../../../../lib/hooks/agents";
import { moveSkill } from "./helpers";
import { s } from "./styles";

export function SkillsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const { data: skills, isLoading } = useSkills();
  const { data: links, isLoading: linksLoading } = useAgentSkills(agent.id);
  const setSkills = useSetAgentSkills(agent.id);

  if (isLoading || linksLoading) return <Skeleton height={200} />;

  const all = skills ?? [];
  const attached = (links ?? []).slice().sort((a, b) => a.order - b.order).map((l) => l.skill_id);
  const attachedSet = new Set(attached);

  const toggle = (id: string) =>
    setSkills.mutate(attachedSet.has(id) ? attached.filter((x) => x !== id) : [...attached, id]);

  // Attached skills first, in prompt order; then the rest of the library.
  const ordered = [
    ...attached.map((id) => all.find((sk) => sk.id === id)).filter((sk) => sk !== undefined),
    ...all.filter((sk) => !attachedSet.has(sk.id)),
  ];

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("skills.title")}</h2>
        <span style={s.count}>
          {t("skills.enabledCount", { linked: attached.length, total: all.length })}
        </span>
      </div>
      <div style={s.hint}>{t("skills.orderHint")}</div>
      {ordered.map((skill) => {
        const isAttached = attachedSet.has(skill.id);
        return (
          <div key={skill.id} style={s.row}>
            {/* Toggle is itself a <button role="switch">; it takes no label prop. */}
            <Toggle on={isAttached} onChange={() => toggle(skill.id)} size={14} />
            <span style={s.name}>{skill.name}</span>
            {isAttached && (
              <>
                <Button
                  kind="secondary"
                  size="sm"
                  icon="ArrowUp"
                  aria-label={`move ${skill.name} up`}
                  disabled={attached[0] === skill.id || setSkills.isPending}
                  onClick={() => setSkills.mutate(moveSkill(attached, skill.id, -1))}
                />
                <Button
                  kind="secondary"
                  size="sm"
                  icon="ArrowDown"
                  aria-label={`move ${skill.name} down`}
                  disabled={attached.at(-1) === skill.id || setSkills.isPending}
                  onClick={() => setSkills.mutate(moveSkill(attached, skill.id, 1))}
                />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
```

`ArrowUp` and `ArrowDown` are in the icon registry; `ChevronUp` is **not** (only `ChevronDown` exists), which is why the reorder controls use the arrows. `Button` spreads its rest props onto the `<button>`, so `aria-label` reaches the DOM and the reorder tests can query it.

- [ ] **Step 4: Wire the tab into the editor**

`.../AgentEditor/constants.ts` — add the entry:

```ts
export const TABS: readonly EditorTab[] = [
  { key: "config", labelKey: "editor.tabs.config", icon: "Settings" },
  { key: "skills", labelKey: "editor.tabs.skills", icon: "Sparkles" },
];
```

`.../AgentEditor/AgentEditor.tsx` — switch on the tab instead of always rendering `ConfigTab`:

```tsx
      <div style={s.body}>
        {tab === "skills" ? <SkillsTab agent={agent} /> : <ConfigTab agent={agent} />}
      </div>
```

`client/src/app/agents/[id]/page.tsx` — accept the tab and show the count in the left list:

```tsx
const VALID_TABS = ["config", "skills"];
```

```tsx
              <AgentCard
                key={a.id}
                ag={a}
                active={a.id === id}
                skillCount={a.skill_count}
                onClick={() => router.push(`/agents/${a.id}?tab=${tab}`)}
                onToggle={(enabled) => update.mutate({ id: a.id, patch: { enabled } })}
              />
```

`client/src/app/agents/_components/AgentsListView/AgentsListView.tsx` — pass `skillCount={a.skill_count}` to every `AgentCard` it renders.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd client && pnpm exec vitest run && pnpm typecheck`
Expected: PASS — the whole client suite, including the pre-existing agent tests.

- [ ] **Step 6: Commit**

```bash
git add "client/src/app/agents"
git commit -m "feat(agents): Skills tab for attaching and ordering an agent's skills"
```

---

### Task 14: End-to-end flow and documentation

**Files:**
- Create: `e2e/specs/08-skills.flow.json`
- Modify: `server/README.md` (route table)
- Modify: `client/README.md` (route map)
- Modify: `specs/agent-skills.md` (status line)

**Interfaces:**
- Consumes: the seeded data from Task 7 and every screen from Tasks 9–13.
- Produces: one deterministic browser flow, no LLM.

- [ ] **Step 1: Write the flow**

Create `e2e/specs/08-skills.flow.json`, matching the shape of `03-agents.flow.json` exactly:

```json
{
  "name": "Skills library and the agent that uses them",
  "description": "Loads /skills and confirms a seeded skill renders, opens its editor and reaches the Versions tab, then checks the Test Quality Reviewer's Skills tab reports four attached skills. Exercises the skills routes, the skill editor and the agent editor's Skills tab against seeded data. No LLM.",
  "steps": [
    { "cmd": ["open", "{BASE}/skills"], "label": "load the skills library" },
    { "cmd": ["wait", "--url", "/skills"], "label": "skills route reached" },
    { "cmd": ["wait", "--load", "networkidle"], "label": "skills fetch settles" },
    { "cmd": ["wait", "--text", "assertion-quality"], "label": "seeded skill card is visible" },
    { "cmd": ["find", "text", "assertion-quality", "click"], "label": "open the skill editor" },
    { "cmd": ["wait", "--text", "Configuration"], "label": "editor Config tab rendered" },
    { "cmd": ["find", "role", "button", "click", "--name", "Versions"], "label": "switch to Versions" },
    { "cmd": ["wait", "--text", "Current"], "label": "v1 is marked current" },
    { "cmd": ["open", "{BASE}/agents"], "label": "load the agents page" },
    { "cmd": ["wait", "--text", "Test Quality Reviewer"], "label": "seeded agent card is visible" },
    { "cmd": ["find", "text", "Test Quality Reviewer", "click"], "label": "open the agent editor" },
    { "cmd": ["find", "role", "button", "click", "--name", "Skills"], "label": "switch to the agent's Skills tab" },
    { "cmd": ["wait", "--text", "4 of 4 enabled"], "label": "four skills attached" }
  ]
}
```

Two things about the locators, both learned the hard way:

- **`click --text` is not a form any existing flow uses.** The house patterns are
  `["find", "text", "<text>", "click"]` to open a row and
  `["find", "role", "button", "click", "--name", "<label>"]` to switch a tab — see
  `04-pr-findings.flow.json` and `05-pr-diff.flow.json`.
- **A bare text match on "Skills" is ambiguous on the agent editor.** The sidebar nav
  item and the editor's own tab both render exactly that word, so the role-scoped form
  is what distinguishes the tab (a button) from the nav entry (a link). This is the
  third time this collision has bitten in this plan.

Check `e2e/run.ts` for how specs are discovered — if the runner has an explicit list of flow files rather than a glob, add this one to it.

- [ ] **Step 2: Run the flow**

```bash
./scripts/dev.sh            # in one terminal: DB + API + client, seeded
cd e2e && npm install && npm test
```
Expected: all flows pass, including `08-skills`. If `4 of 4 enabled` never appears, the seed did not link — re-run `cd server && pnpm db:migrate && pnpm exec tsx src/db/seed.ts` and check Task 7.

- [ ] **Step 3: Update the docs**

`server/README.md` — add the eight routes to the API table, in the module's own section, matching the existing formatting.

`client/README.md` — add `/skills` and `/skills/:id` to the route map, plus the `?tab=` values (`config`, `preview`, `versions`) and the agent editor's new `?tab=skills`.

`specs/agent-skills.md` — change `**Status:** in flight` to `**Status:** shipped`.

- [ ] **Step 4: Run every suite one last time**

```bash
cd server && pnpm exec vitest run --exclude '**/*.it.test.ts' && pnpm exec vitest run .it.test && pnpm typecheck
cd ../client && pnpm test && pnpm typecheck
cd ../reviewer-core && npm test        # must be untouched and green
```
Expected: all green. `reviewer-core` should show no diff at all in `git status`.

- [ ] **Step 5: Commit**

```bash
git add e2e/specs/08-skills.flow.json server/README.md client/README.md specs/agent-skills.md
git commit -m "test(e2e): cover the skills library, editor and agent Skills tab"
```

- [ ] **Step 6: Record the lesson**

Run the `engineering-insights` skill. At minimum it should capture the vendored-`nav.ts` exception (what the do-not-touch rule actually protects and why the sidebar forced the call) and the first use of `db.transaction` in this codebase, if either turned out non-obvious in practice.

---

## Verification checklist

Map back to the spec's acceptance criteria before calling this done:

1. Create through the UI → `version: 1`, one `skill_versions` row. — Task 3, Task 9
2. Body edit → new version; restore → third version with the first body; no row mutated. — Task 3, Task 12
3. Name/description/type/enabled edit → no new version. — Task 3
4. One skill on two agents → one row; editing it changes both. — Task 6, Task 13
5. A run sends attached, enabled bodies in link order, visible in the trace. — Task 5
6. Link change bumps the agent version; an unchanged re-save does not. — Task 6
7. An agent with no skills produces the pre-feature prompt. — Task 5
8. Nothing executes, fetches or templates a body. — enforced by design; confirm with `git diff` over `server/src/adapters/`, which must be empty
9. `pnpm typecheck` and `pnpm test` green in `server/` and `client/`; `reviewer-core` untouched. — Task 14
