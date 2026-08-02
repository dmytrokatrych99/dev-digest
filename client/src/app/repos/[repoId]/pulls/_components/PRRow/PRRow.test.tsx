/**
 * PRRow — the COST cell. A PR with no completed run must read "—", not
 * "$0.00": nothing was measured, and a zero would claim the review was free.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrMeta } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/prReview.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

import { PRRow } from "./PRRow";

afterEach(cleanup);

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
    // score stays non-null on purpose: the score cell renders its own "—" when
    // null, and a getAllByText would then pass even with no cost cell at all.
    // With a score present, exactly one dash can be on the row — the cost.
    renderRow(pr({ cost_usd: null, score: 61 }));
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("renders $0 for a measured free run", () => {
    renderRow(pr({ cost_usd: 0 }));
    expect(screen.getByText("$0")).toBeInTheDocument();
  });
});
