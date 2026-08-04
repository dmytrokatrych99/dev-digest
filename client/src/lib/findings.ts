import type { Severity } from "@devdigest/shared";

/**
 * Severity vocabulary + counting, shared by the two surfaces that break findings
 * down by level: the PR list's FINDINGS column and the PR detail page's
 * FindingsPanel. It lives here rather than colocated with either one so both
 * count the same way — a chip that disagrees with the list it filters is the
 * bug this feature exists to avoid.
 */

/** The severity chips, in render order (also the sort order).
 *  INFO is absent on purpose: the contract's `Severity` enum has three members
 *  (`contracts/findings.ts`), so no finding can ever carry it. */
export const SEVERITY_FILTERS: Severity[] = ["CRITICAL", "WARNING", "SUGGESTION"];

/** Sort weight per severity (lower = shown first). */
export const SEVERITY_ORDER: Record<string, number> = {
  CRITICAL: 0,
  WARNING: 1,
  SUGGESTION: 2,
  INFO: 3,
};

/**
 * How many findings sit at each severity. Dismissed findings count: they stay
 * in the list (struck through), so dropping them here would put a chip and the
 * list it filters out of step.
 */
export function countBySeverity(findings: { severity: Severity }[]): Record<Severity, number> {
  const counts = Object.fromEntries(SEVERITY_FILTERS.map((s) => [s, 0])) as Record<
    Severity,
    number
  >;
  for (const f of findings) {
    if (f.severity in counts) counts[f.severity] += 1;
  }
  return counts;
}

/** Total across every severity — the number behind the `All` chip. */
export function totalCount(counts: Record<Severity, number>): number {
  return SEVERITY_FILTERS.reduce((sum, level) => sum + counts[level], 0);
}
