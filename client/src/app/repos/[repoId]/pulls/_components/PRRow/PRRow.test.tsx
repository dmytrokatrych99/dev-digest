/**
 * PRRow — the COST cell (a PR with no completed run must read "—", not "$0.00":
 * nothing was measured, and a zero would claim the review was free) and the
 * FINDINGS cell (one pill per non-empty severity; a click opens the PR filtered
 * to that level instead of following the row).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Finding, PrMeta, Severity } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/prReview.json";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: (...a: unknown[]) => push(...a) }) }));

import { PRRow } from "./PRRow";

afterEach(() => {
  cleanup();
  push.mockReset();
});

let findingSeq = 0;
function finding(severity: Severity): Finding {
  findingSeq += 1;
  return {
    id: `f-${findingSeq}`,
    severity,
    category: "bug",
    title: `finding ${findingSeq}`,
    file: "src/a.ts",
    start_line: 1,
    end_line: 2,
    rationale: "because",
    confidence: 0.9,
  };
}

function pr(o: Partial<PrMeta>): PrMeta {
  return {
    id: "pr-1",
    number: 482,
    title: "Add rate limiting to public API endpoints",
    author: "marisa.koch",
    branch: "feat/rate-limit-public",
    base: "main",
    head_sha: "e694ac8",
    additions: 247,
    deletions: 38,
    files_count: 9,
    status: "needs_review",
    opened_at: "2026-06-13T09:00:00.000Z",
    updated_at: "2026-06-13T12:00:00.000Z",
    score: 61,
    cost_usd: null,
    findings: null,
    ...o,
  };
}

function renderRow(p: PrMeta) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <PRRow pr={p} repoId="repo-1" />
    </NextIntlClientProvider>,
  );
}

describe("PRRow — cost cell", () => {
  it("renders the latest run's cost", () => {
    renderRow(pr({ cost_usd: 0.014 }));
    expect(screen.getByText("$0.014")).toBeInTheDocument();
  });

  it("renders an em dash when no run has completed", () => {
    // score and findings stay non-empty on purpose: those two cells render their
    // own "—" when empty, and a getAllByText would then pass even with no cost
    // cell at all. With both present, exactly one dash can be on the row — the cost.
    renderRow(pr({ cost_usd: null, score: 61, findings: [finding("CRITICAL")] }));
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("renders $0 for a measured free run", () => {
    renderRow(pr({ cost_usd: 0 }));
    expect(screen.getByText("$0")).toBeInTheDocument();
  });
});

describe("PRRow — findings cell", () => {
  it("shows one pill per severity, carrying that severity's count", () => {
    renderRow(
      pr({
        findings: [
          finding("CRITICAL"),
          finding("CRITICAL"),
          finding("WARNING"),
          finding("SUGGESTION"),
        ],
      }),
    );
    expect(screen.getByRole("button", { name: "Show 2 CRITICAL findings" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show 1 WARNING findings" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show 1 SUGGESTION findings" })).toBeInTheDocument();
  });

  it("omits a severity with no findings rather than showing a zero", () => {
    // A pill reading 0 is a control that filters into an empty list.
    renderRow(pr({ findings: [finding("WARNING")] }));
    expect(screen.queryByRole("button", { name: /CRITICAL/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show 1 WARNING findings" })).toBeInTheDocument();
  });

  it("renders an em dash for a PR with no findings", () => {
    renderRow(pr({ findings: null, score: 61, cost_usd: 0.01 }));
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("opens the PR filtered to the clicked severity, without following the row", () => {
    renderRow(pr({ number: 482, findings: [finding("CRITICAL")] }));

    fireEvent.click(screen.getByRole("button", { name: "Show 1 CRITICAL findings" }));

    // Exactly one navigation: the pill's. If stopPropagation regressed, the
    // row's own push would land here too and drop the filter.
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/repos/repo-1/pulls/482?tab=findings&severity=CRITICAL");
  });
});
