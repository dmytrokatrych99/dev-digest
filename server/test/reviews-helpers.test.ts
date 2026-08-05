import { describe, it, expect } from 'vitest';
import { taskLine, clampSkillBodies } from '../src/modules/reviews/helpers.js';

/**
 * Unit coverage for the review task-line. The key invariant: our trusted
 * instruction always tells the model to review the whole diff and never
 * withhold a security/correctness finding — no matter what the PR text claims.
 */

describe('taskLine', () => {
  const pull = { number: 3, title: 'test: vulnerable fixture', author: 'burnjohn' } as never;

  it('names the PR being reviewed', () => {
    const line = taskLine(pull);
    expect(line).toContain('#3');
    expect(line).toContain('test: vulnerable fixture');
  });

  it('keeps the non-negotiable "never withhold security" rule', () => {
    const line = taskLine(pull);
    expect(line).toMatch(/never .*withhold .*(or downgrade )?.*security/i);
    expect(line).toMatch(/review the entire diff/i);
  });
});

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
