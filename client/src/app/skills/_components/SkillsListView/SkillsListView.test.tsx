import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import shellMessages from "../../../../../messages/en/shell.json";
import { filterSkills } from "./helpers";

const SKILLS: Skill[] = [
  { id: "s1", name: "assertion-quality", description: "Assert on outcomes", type: "rubric", source: "manual", body: "#", enabled: true, version: 1, evidence_files: null },
  { id: "s2", name: "mocking-boundaries", description: "Mock at the boundary", type: "convention", source: "manual", body: "#", enabled: true, version: 1, evidence_files: null },
];

// Only useSkills and useDeleteSkill are reachable: SkillsListView calls useSkills
// directly, and SkillCard calls useDeleteSkill. useCreateSkill/useImportSkillPreview
// are not reachable through the ImportDrawer stub (it ignores its props and
// renders null), so mocking them here would be dead weight — omitted.
vi.mock("../../../../lib/hooks/skills", () => ({
  useSkills: () => ({ data: SKILLS, isLoading: false, isError: false, refetch: vi.fn() }),
  useDeleteSkill: () => ({ mutate: vi.fn(), isPending: false }),
}));

// The real AppShell is mounted (not stubbed) so this test also covers the new
// NAV wiring. That means useShellContext's useRouter() AND usePathname() calls
// both need a working next/navigation — same house fix as PRRow.test.tsx: without
// this, useRouter() throws "invariant expected app router to be mounted" in jsdom.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/skills",
}));

import { SkillsListView } from "./SkillsListView";

afterEach(cleanup);

function renderView() {
  const qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ skills: messages, shell: shellMessages }}>
        <SkillsListView />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("filterSkills", () => {
  it("matches name and description, case-insensitively", () => {
    expect(filterSkills(SKILLS, "MOCK").map((s) => s.id)).toEqual(["s2"]);
    expect(filterSkills(SKILLS, "outcomes").map((s) => s.id)).toEqual(["s1"]);
    expect(filterSkills(SKILLS, "  ")).toHaveLength(2);
  });
});

describe("SkillsListView", () => {
  it("renders the heading and every skill", () => {
    renderView();
    // Role-based query: the sidebar's new "Skills" nav item (this task's own NAV
    // wiring) renders as a link, not a heading, so this targets the page's <h1>
    // uniquely even with the real shell mounted.
    expect(screen.getByRole("heading", { name: "Skills" })).toBeInTheDocument();
    expect(screen.getByText("assertion-quality")).toBeInTheDocument();
    expect(screen.getByText("mocking-boundaries")).toBeInTheDocument();
  });
});
