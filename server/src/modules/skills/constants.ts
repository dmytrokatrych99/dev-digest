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
