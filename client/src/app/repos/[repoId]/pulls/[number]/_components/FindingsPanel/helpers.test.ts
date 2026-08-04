import { describe, it, expect } from "vitest";
import type { FindingRecord, Severity } from "@devdigest/shared";
import { confidentFindings, countBySeverity, visibleFindings } from "./helpers";

function finding(id: string, severity: Severity, confidence = 0.95): FindingRecord {
  return {
    id,
    severity,
    category: "bug",
    title: id,
    file: "src/a.ts",
    start_line: 1,
    end_line: 1,
    rationale: "",
    suggestion: null,
    confidence,
    kind: "finding",
    trifecta_components: null,
    evidence: null,
    review_id: "r1",
    accepted_at: null,
    dismissed_at: null,
  };
}

const FINDINGS = [
  finding("s1", "SUGGESTION"),
  finding("c1", "CRITICAL"),
  finding("w1", "WARNING"),
  finding("w2", "WARNING", 0.4),
];

describe("countBySeverity", () => {
  it("counts every contract severity", () => {
    expect(countBySeverity(FINDINGS)).toEqual({ CRITICAL: 1, WARNING: 2, SUGGESTION: 1 });
  });

  it("returns all zeros for an empty run", () => {
    expect(countBySeverity([])).toEqual({ CRITICAL: 0, WARNING: 0, SUGGESTION: 0 });
  });
});

describe("confidentFindings", () => {
  it("is a no-op while the toggle is off", () => {
    expect(confidentFindings(FINDINGS, false)).toHaveLength(4);
  });

  it("drops findings below the threshold", () => {
    expect(confidentFindings(FINDINGS, true).map((f) => f.id)).toEqual(["s1", "c1", "w1"]);
  });
});

describe("visibleFindings", () => {
  it("sorts by severity, critical first", () => {
    expect(visibleFindings(FINDINGS, false).map((f) => f.id)).toEqual(["c1", "w1", "w2", "s1"]);
  });

  it("narrows to a single severity", () => {
    expect(visibleFindings(FINDINGS, false, "WARNING").map((f) => f.id)).toEqual(["w1", "w2"]);
  });

  it("applies the confidence filter alongside the severity one", () => {
    expect(visibleFindings(FINDINGS, true, "WARNING").map((f) => f.id)).toEqual(["w1"]);
  });

  it("counts and list agree — a level's count is the length of its filtered list", () => {
    const counts = countBySeverity(confidentFindings(FINDINGS, true));
    for (const level of ["CRITICAL", "WARNING", "SUGGESTION"] as Severity[]) {
      expect(visibleFindings(FINDINGS, true, level)).toHaveLength(counts[level]);
    }
  });
});
