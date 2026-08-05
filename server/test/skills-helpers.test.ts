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
