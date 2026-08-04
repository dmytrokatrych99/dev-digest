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

  it('two concurrent body updates never share a version or drop a snapshot', async () => {
    const skill = await service.create(workspaceId, { name: 'concurrent-test', body: '# One' });

    await Promise.all([
      service.update(workspaceId, skill.id, { body: '# B' }),
      service.update(workspaceId, skill.id, { body: '# C' }),
    ]);

    const [current] = await pg.handle.db
      .select()
      .from(t.skills)
      .where(eq(t.skills.id, skill.id));
    const versions = await service.listVersions(workspaceId, skill.id);

    // The row lock serializes the two updates, so each commits its own bump:
    // v1 (create) + two body changes = v3, no version shared or skipped.
    expect(current!.version).toBe(3);
    expect(await maxVersion(skill.id)).toBe(current!.version);
    expect(versions!.map((v) => v.version)).toEqual([3, 2, 1]);

    const atCurrent = versions!.find((v) => v.version === current!.version);
    expect(atCurrent!.body).toBe(current!.body);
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
