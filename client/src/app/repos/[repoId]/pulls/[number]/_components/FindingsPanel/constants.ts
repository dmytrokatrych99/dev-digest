import type { FindingActionKind, Severity } from "@devdigest/shared";

/** Sort weight per severity (lower = shown first). */
export const SEVERITY_ORDER: Record<string, number> = {
  CRITICAL: 0,
  WARNING: 1,
  SUGGESTION: 2,
  INFO: 3,
};

/** The severity chips, in render order — the same order as SEVERITY_ORDER.
 *  INFO is absent on purpose: the contract's `Severity` enum has three members
 *  (`contracts/findings.ts`), so no finding can ever carry it. */
export const SEVERITY_FILTERS: Severity[] = ["CRITICAL", "WARNING", "SUGGESTION"];

/** Confidence below this is hidden when "hide low confidence" is on. */
export const LOW_CONFIDENCE_THRESHOLD = 0.65;

/** Keyboard shortcut → finding action. */
export const KEY_TO_ACTION: Record<string, FindingActionKind> = {
  a: "accept",
  d: "dismiss",
};
