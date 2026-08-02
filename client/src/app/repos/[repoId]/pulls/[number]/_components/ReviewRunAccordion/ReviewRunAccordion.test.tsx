/**
 * ReviewRunAccordion header — cost sits between the score badge and the
 * timestamp. A review whose run row was deleted has no cost to show, and the
 * header omits it entirely rather than printing a dash into a dense row.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import type { ReviewRecord } from "@devdigest/shared";

vi.mock("../../../../../../../lib/hooks/reviews", () => ({
  useDeleteReview: () => ({ mutate: () => {}, isPending: false }),
  useFindingAction: () => ({ mutate: () => {}, isPending: false }),
}));

import { ReviewRunAccordion } from "./ReviewRunAccordion";

afterEach(cleanup);

const review = {
  id: "rev-1",
  run_id: "run-1",
  agent_name: "Security Reviewer",
  verdict: "request_changes",
  summary: "Two critical exposures.",
  score: 38,
  created_at: "2026-06-13T20:52:51.000Z",
  findings: [],
} as unknown as ReviewRecord;

describe("ReviewRunAccordion — cost", () => {
  it("shows the run cost in the header", () => {
    render(<ReviewRunAccordion review={review} prId="pr-1" costUsd={0.001} />);
    expect(screen.getByText("$0.001")).toBeInTheDocument();
  });

  it("omits the cost when the run row is gone", () => {
    render(<ReviewRunAccordion review={review} prId="pr-1" costUsd={null} />);
    expect(screen.queryByText(/^\$/)).not.toBeInTheDocument();
    expect(screen.queryByText("—")).not.toBeInTheDocument();
  });
});
