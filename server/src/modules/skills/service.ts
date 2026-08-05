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
   *
   * The "does the body actually differ" comparison is NOT done here against a
   * pre-fetched skill row: `repository.update` already makes that exact
   * comparison against `existing.body`, read under the `FOR UPDATE` lock it
   * takes inside its own transaction. Comparing here instead would read the
   * skill outside any lock, so a concurrent `PUT` landing between that read
   * and this call could change the body without this call noticing — the
   * restore would then either silently no-op when it shouldn't, or bump a
   * version from a body that's already stale. Delegating the comparison to
   * `repository.update` also removes a redundant fetch of the skill row.
   */
  async restore(
    workspaceId: string,
    id: string,
    version: number,
  ): Promise<Skill | undefined> {
    const snapshot = await this.repo.getVersion(id, version);
    if (!snapshot) return undefined;
    const row = await this.repo.update(workspaceId, id, { body: snapshot.body });
    return row ? toSkillDto(row) : undefined;
  }

  /** Parse an uploaded/pasted file into a preview. Persists nothing. */
  importPreview(filename: string, content: string): SkillImportPreview {
    return parseImport(filename, content);
  }
}
