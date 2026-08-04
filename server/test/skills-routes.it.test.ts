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
