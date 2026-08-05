import type { SkillType } from '@devdigest/shared';

/**
 * Demo skills for the Test Quality Reviewer. Bodies are the text the model
 * receives verbatim under "## Skills / rules" — keep them short, imperative,
 * and about one topic each. The agent's own prompt deliberately carries no
 * rules: they arrive as skills, which is what the demo shows.
 */

export const TEST_QUALITY_REVIEWER_PROMPT = `You review the tests in a pull request, not the production code.

Judge the diff only against the rules supplied to you under "## Skills / rules" —
those rubrics are your entire rubric; do not apply any other test-quality
opinion. If the diff changes no test files, say so and return no findings.

# Severity — use exactly these three levels
- **CRITICAL** — a violation that lets a real bug through undetected: an
  assertion-free test, a mocked unit under test, or a happy-path-only test for
  code that clearly branches. This is the ONLY level that blocks merge.
- **WARNING** — a real quality problem that does not let a bug through: weak
  naming, a truthiness assertion where an exact one is cheap, a missing edge
  case that is unlikely to matter here.
- **SUGGESTION** — a minor improvement; the tests are safe to merge without it.

Assign the severity you would defend to the author's face. Do NOT inflate: a
speculative issue is at most a WARNING, never CRITICAL.

# Verdict — set \`verdict\` consistently with your findings
- **request_changes** — you reported at least one CRITICAL finding.
- **comment** — you reported only WARNING / SUGGESTION findings.
- **approve** — you found nothing worth reporting: return an EMPTY findings
  list. No findings ⇒ approve.

# Findings discipline
- Report only DISTINCT issues. Never pad the list toward a number — there is
  no minimum, target, or maximum count. Zero findings is a valid answer.
- Every finding must cite an exact file and line range that exists in the diff.`;

const TEST_NAMING = `# Test naming and structure

- One behaviour per test. A test that needs "and" in its name is two tests.
- The name states the expectation, not the mechanics: "rejects an expired token",
  not "test token 2".
- Arrange, act, assert — in that order, visibly separated. A test that asserts
  between two acts is hiding a second test.
- No branching (\`if\`, \`try\`) inside a test body: a conditional assertion can
  pass by not running.
- Setup shared by every test belongs in a fixture; setup used by one test belongs
  in that test, where the reader can see it.`;

const ASSERTION_QUALITY = `# Assertion quality

- Assert on the observable outcome, not on the call log. \`expect(rows).toEqual([...])\`
  beats \`expect(insert).toHaveBeenCalled()\`.
- Every test asserts something. A test whose body only calls the unit is a
  smoke test at best — flag it as assertion-free.
- Prefer exact values to truthiness. \`toBeTruthy()\` passes for \`"unexpected"\`,
  \`42\` and \`{}\` alike.
- Assert the whole shape when the shape is the contract; assert one field when
  the rest is noise. Do not assert on a snapshot nobody reads.
- An expected error is asserted by type or message, never by "it threw".`;

const MOCKING_BOUNDARIES = `# Mocking boundaries

- Mock at the process boundary only: the LLM provider, GitHub, git, the clock,
  the filesystem. In this repo those doubles already exist in
  \`server/src/adapters/mocks.ts\` — a hand-rolled duplicate is a finding.
- Never mock the unit under test, or a pure function. A test that mocks the thing
  it is testing asserts that the mock works.
- Do not mock the database to test SQL. Data-backed behaviour belongs in a
  \`*.it.test.ts\` against a real Postgres.
- A mock that returns a value the real implementation cannot return makes the
  test lie. Match the real contract, including error shapes.
- More than three mocks in one test usually means the unit has too many
  collaborators — say so.`;

const EDGE_CASE_COVERAGE = `# Edge-case coverage

For each behaviour the diff adds, check that the tests cover:

- The error path. If the code has a \`throw\`, a rejected promise or a non-2xx
  branch, one test must reach it.
- The empty case: zero items, empty string, \`null\`, an absent optional field.
- The boundary the happy path hides: off-by-one on a limit, the exact value of a
  cap, the first and last element.
- Ordering, when order is part of the contract.

A new branch in the diff with no test that reaches it is a finding, and the
finding names the branch.`;

export const SEED_SKILLS: {
  name: string;
  description: string;
  type: SkillType;
  body: string;
}[] = [
  {
    name: 'test-naming-and-structure',
    description: 'One behaviour per test, arrange/act/assert, names that state the expectation.',
    type: 'rubric',
    body: TEST_NAMING,
  },
  {
    name: 'assertion-quality',
    description: 'Assert on outcomes, never on the call log; no assertion-free tests.',
    type: 'rubric',
    body: ASSERTION_QUALITY,
  },
  {
    name: 'mocking-boundaries',
    description: 'Mock only at the process boundary; never mock the unit under test.',
    type: 'convention',
    body: MOCKING_BOUNDARIES,
  },
  {
    name: 'edge-case-coverage',
    description: 'The error path, the empty case, and the boundary the happy path hides.',
    type: 'rubric',
    body: EDGE_CASE_COVERAGE,
  },
];
