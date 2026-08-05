import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import { SkillCard } from "./SkillCard";

afterEach(cleanup);

const SKILL: Skill = {
  id: "s1",
  name: "assertion-quality",
  description: "Assert on outcomes",
  type: "rubric",
  source: "manual",
  body: "# Rule",
  enabled: true,
  version: 2,
  evidence_files: null,
};

function renderCard(skill: Skill) {
  const qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
        <SkillCard skill={skill} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("SkillCard", () => {
  it("renders the name, type and enabled state", () => {
    renderCard(SKILL);
    expect(screen.getByText("assertion-quality")).toBeInTheDocument();
    expect(screen.getByText("rubric")).toBeInTheDocument();
    expect(screen.getByText("Enabled")).toBeInTheDocument();
  });

  it("shows Disabled for a disabled skill", () => {
    renderCard({ ...SKILL, enabled: false });
    expect(screen.getByText("Disabled")).toBeInTheDocument();
  });
});
