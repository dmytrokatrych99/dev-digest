import type React from "react";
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

vi.mock("../../../../lib/hooks/skills", () => ({
  useSkills: () => ({ data: SKILLS, isLoading: false, isError: false, refetch: vi.fn() }),
  useDeleteSkill: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateSkill: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useImportSkillPreview: () => ({ mutateAsync: vi.fn(), isPending: false, data: undefined }),
}));

// SkillsListView calls useRouter() itself (deep-link on card click). Same house
// fix as PRRow.test.tsx: without this, useRouter() throws "invariant expected
// app router to be mounted" in jsdom.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/skills",
}));

// AppShell renders the full sidebar (now including the real "Skills" nav item),
// which both pulls in unrelated app-shell hooks and makes "Skills" ambiguous
// (nav label vs. page heading). Stub it to the plain passthrough this test needs.
vi.mock("../../../../components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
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
    expect(screen.getByText("Skills")).toBeInTheDocument();
    expect(screen.getByText("assertion-quality")).toBeInTheDocument();
    expect(screen.getByText("mocking-boundaries")).toBeInTheDocument();
  });
});
