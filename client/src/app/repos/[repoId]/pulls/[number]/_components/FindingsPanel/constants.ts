import type { FindingActionKind } from "@devdigest/shared";

// The severity vocabulary is shared with the PR list's FINDINGS column, so it
// lives in lib/findings.ts; re-exported here to keep this module's surface.
export { SEVERITY_FILTERS, SEVERITY_ORDER } from "../../../../../../../lib/findings";

/** Confidence below this is hidden when "hide low confidence" is on. */
export const LOW_CONFIDENCE_THRESHOLD = 0.65;

/** Keyboard shortcut → finding action. */
export const KEY_TO_ACTION: Record<string, FindingActionKind> = {
  a: "accept",
  d: "dismiss",
};
