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
