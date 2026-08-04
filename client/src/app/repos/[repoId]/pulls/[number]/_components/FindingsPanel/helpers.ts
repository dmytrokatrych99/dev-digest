import type { FindingRecord, Severity } from "@devdigest/shared";
import { LOW_CONFIDENCE_THRESHOLD, SEVERITY_ORDER } from "./constants";

// Counting is shared with the PR list's FINDINGS column so the two surfaces can
// never disagree; re-exported because this module is the panel's helper surface.
export { countBySeverity } from "../../../../../../../lib/findings";

/**
 * The set the panel works from once "hide low confidence" is applied — the
 * severity counters and the rendered list are both built on top of it, which is
 * what keeps a chip's number equal to the rows a click on it produces.
 */
export function confidentFindings(findings: FindingRecord[], hideLow: boolean): FindingRecord[] {
  return hideLow ? findings.filter((f) => f.confidence >= LOW_CONFIDENCE_THRESHOLD) : findings;
}

/** Optionally drop low-confidence findings, narrow to one severity, sort by severity. */
export function visibleFindings(
  findings: FindingRecord[],
  hideLow: boolean,
  severity: Severity | null = null,
): FindingRecord[] {
  let shown = confidentFindings(findings, hideLow);
  if (severity) shown = shown.filter((f) => f.severity === severity);
  return [...shown].sort(
    (a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9),
  );
}
