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
