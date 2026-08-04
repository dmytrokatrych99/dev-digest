import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord, Severity } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";

vi.mock("../../../../../../../lib/hooks/reviews", () => ({
  useFindingAction: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { FindingsPanel } from "./FindingsPanel";

afterEach(cleanup);

function finding(id: string, severity: Severity, over: Partial<FindingRecord> = {}): FindingRecord {
  return {
    id,
    severity,
    category: "security",
    title: id,
    file: "src/config.ts",
    start_line: 11,
    end_line: 11,
    rationale: "A secret is committed.",
    suggestion: null,
    confidence: 0.95,
    kind: "finding",
    trifecta_components: null,
    evidence: null,
    review_id: "r1",
    accepted_at: null,
    dismissed_at: null,
    ...over,
  };
}

/** 3 CRITICAL · 5 WARNING · 2 SUGGESTION — the example from the brief. One
 *  warning is low-confidence; one critical is dismissed (it stays in the list,
 *  so it stays counted). */
const FINDINGS: FindingRecord[] = [
  finding("crit-1", "CRITICAL"),
  finding("crit-2", "CRITICAL"),
  finding("crit-3", "CRITICAL", { dismissed_at: "2026-08-03T10:00:00.000Z" }),
  finding("warn-1", "WARNING"),
  finding("warn-2", "WARNING"),
  finding("warn-3", "WARNING"),
  finding("warn-4", "WARNING"),
  finding("warn-5", "WARNING", { confidence: 0.4 }),
  finding("sugg-1", "SUGGESTION"),
  finding("sugg-2", "SUGGESTION"),
];

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

/** A severity chip, matched on its accessible name ("CRITICAL 3"). */
function chip(level: string): HTMLElement {
  return screen.getByRole("button", { name: new RegExp(`^${level}\\b`) });
}

/** The finding titles currently rendered as cards, in order. */
function cardTitles(): string[] {
  return screen.getAllByText(/^(crit|warn|sugg)-\d$/).map((el) => el.textContent ?? "");
}

describe("FindingsPanel (smoke)", () => {
  it("renders the toolbar + a finding card", () => {
    renderWithIntl(<FindingsPanel findings={[finding("crit-1", "CRITICAL")]} prId="pr1" />);
    expect(screen.getByText("Hide low confidence")).toBeInTheDocument();
    expect(screen.getByText("crit-1")).toBeInTheDocument();
  });

  it("shows the empty state when nothing matches", () => {
    renderWithIntl(<FindingsPanel findings={[]} prId="pr1" />);
    expect(screen.getByText("No findings match")).toBeInTheDocument();
  });
});

describe("FindingsPanel — severity counters", () => {
  it("counts each severity and totals them on the All chip", () => {
    renderWithIntl(<FindingsPanel findings={FINDINGS} prId="pr1" />);

    expect(chip("All")).toHaveAccessibleName("All 10");
    expect(chip("CRITICAL")).toHaveAccessibleName("CRITICAL 3");
    expect(chip("WARNING")).toHaveAccessibleName("WARNING 5");
    expect(chip("SUGGESTION")).toHaveAccessibleName("SUGGESTION 2");
    expect(cardTitles()).toHaveLength(10);
  });

  it("renders no chip for a severity the run has no findings at", () => {
    renderWithIntl(<FindingsPanel findings={[finding("crit-1", "CRITICAL")]} prId="pr1" />);

    expect(chip("CRITICAL")).toHaveAccessibleName("CRITICAL 1");
    expect(screen.queryByRole("button", { name: /^WARNING/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^SUGGESTION/ })).not.toBeInTheDocument();
  });

  it("counts dismissed findings, because they stay in the list", () => {
    renderWithIntl(<FindingsPanel findings={FINDINGS} prId="pr1" />);

    fireEvent.click(chip("CRITICAL"));
    expect(cardTitles()).toContain("crit-3");
  });
});

describe("FindingsPanel — severity filter", () => {
  it("narrows the list to the clicked level", () => {
    renderWithIntl(<FindingsPanel findings={FINDINGS} prId="pr1" />);

    fireEvent.click(chip("CRITICAL"));
    expect(cardTitles()).toEqual(["crit-1", "crit-2", "crit-3"]);

    fireEvent.click(chip("SUGGESTION"));
    expect(cardTitles()).toEqual(["sugg-1", "sugg-2"]);
  });

  it("restores the full list when the active chip is clicked again", () => {
    renderWithIntl(<FindingsPanel findings={FINDINGS} prId="pr1" />);

    fireEvent.click(chip("WARNING"));
    expect(cardTitles()).toHaveLength(5);

    fireEvent.click(chip("WARNING"));
    expect(cardTitles()).toHaveLength(10);
  });

  it("restores the full list from the All chip", () => {
    renderWithIntl(<FindingsPanel findings={FINDINGS} prId="pr1" />);

    fireEvent.click(chip("CRITICAL"));
    expect(cardTitles()).toHaveLength(3);

    fireEvent.click(chip("All"));
    expect(cardTitles()).toHaveLength(10);
  });

  it("keeps every counter equal to the list a click on it produces", () => {
    renderWithIntl(<FindingsPanel findings={FINDINGS} prId="pr1" />);
    fireEvent.click(screen.getByRole("switch")); // hide low confidence

    expect(chip("All")).toHaveAccessibleName("All 9");
    expect(chip("WARNING")).toHaveAccessibleName("WARNING 4");

    fireEvent.click(chip("WARNING"));
    expect(cardTitles()).toEqual(["warn-1", "warn-2", "warn-3", "warn-4"]);
  });

  it("falls back to All when hide-low-confidence empties the selected level", () => {
    const findings = [
      finding("crit-1", "CRITICAL"),
      finding("warn-1", "WARNING", { confidence: 0.2 }),
    ];
    renderWithIntl(<FindingsPanel findings={findings} prId="pr1" />);

    fireEvent.click(chip("WARNING"));
    expect(cardTitles()).toEqual(["warn-1"]);

    fireEvent.click(screen.getByRole("switch"));
    expect(screen.queryByRole("button", { name: /^WARNING/ })).not.toBeInTheDocument();
    expect(cardTitles()).toEqual(["crit-1"]);
  });
});

/** `?severity=` on the PR URL — the deep-link the PR list's FINDINGS column
 *  builds when a severity pill is clicked. */
describe("FindingsPanel — initialSeverity", () => {
  it("opens already narrowed to the requested level", () => {
    renderWithIntl(<FindingsPanel findings={FINDINGS} prId="pr1" initialSeverity="SUGGESTION" />);
    expect(cardTitles()).toEqual(["sugg-1", "sugg-2"]);
  });

  it("still restores the full list when the active chip is clicked", () => {
    renderWithIntl(<FindingsPanel findings={FINDINGS} prId="pr1" initialSeverity="SUGGESTION" />);

    fireEvent.click(chip("SUGGESTION"));
    expect(cardTitles()).toHaveLength(FINDINGS.length);
  });

  it("shows everything when this run has none of the requested level", () => {
    // A PR-wide deep-link lands on every run's panel, including runs that found
    // nothing at that level — those must not render an empty list.
    const findings = [finding("warn-1", "WARNING")];
    renderWithIntl(<FindingsPanel findings={findings} prId="pr1" initialSeverity="CRITICAL" />);
    expect(cardTitles()).toEqual(["warn-1"]);
  });
});
