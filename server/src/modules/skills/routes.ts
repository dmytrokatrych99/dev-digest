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
  // other way round "import" is validated as a uuid and every import 422s.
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
