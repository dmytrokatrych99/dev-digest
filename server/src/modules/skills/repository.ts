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
   *
   * The deciding read (does the body actually differ, what is the next version)
   * happens INSIDE the transaction, under a `FOR UPDATE` row lock on `skills`.
   * Without the lock, two concurrent updates can both read the same starting
   * version, both compute the same `nextVersion`, and race: the second UPDATE
   * wins on `skills` (Postgres has no compare-and-swap here) while its
   * `skill_versions` insert collides on the `(skill_id, version)` primary key —
   * silently, if that insert also swallows conflicts. The lock serializes the
   * two transactions instead: the second one blocks until the first commits,
   * then reads the *committed* version and computes its own bump from there.
   */
  async update(
    workspaceId: string,
    id: string,
    patch: UpdateSkill,
  ): Promise<SkillRow | undefined> {
    return this.db.transaction(async (tx) => {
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
        // No .onConflictDoNothing(): under the row lock a PK collision here
        // can only mean a real bug, and it should abort the transaction, not
        // vanish silently.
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
