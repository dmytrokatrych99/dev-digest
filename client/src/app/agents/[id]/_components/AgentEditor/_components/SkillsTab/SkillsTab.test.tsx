import { describe, it, expect, afterEach, vi } from "vitest";
// No `@testing-library/user-event` in this repo — use fireEvent.
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/agents.json";
import { moveSkill } from "./helpers";

const setSkills = vi.fn();

vi.mock("../../../../../../../lib/hooks/skills", () => ({
  useSkills: () => ({
    data: [
      { id: "s1", name: "assertion-quality", description: "", type: "rubric", source: "manual", body: "#", enabled: true, version: 1, evidence_files: null },
      { id: "s2", name: "mocking-boundaries", description: "", type: "convention", source: "manual", body: "#", enabled: true, version: 1, evidence_files: null },
    ],
    isLoading: false,
  }),
}));

// Mutable objects (rather than fixed literals in the factories) let the
// pending-mutation test attach both skills and flip `isPending`, just for its
// own render, without disturbing the single-attached fixture the other tests share.
const agentSkillsState = { data: [{ agent_id: "ag1", skill_id: "s1", order: 0 }], isLoading: false };
const setSkillsState = { mutate: setSkills, isPending: false };

vi.mock("../../../../../../../lib/hooks/agents", () => ({
  useAgentSkills: () => agentSkillsState,
  useSetAgentSkills: () => setSkillsState,
}));

import { SkillsTab } from "./SkillsTab";

afterEach(() => {
  cleanup();
  setSkills.mockReset();
  setSkillsState.isPending = false;
  agentSkillsState.data = [{ agent_id: "ag1", skill_id: "s1", order: 0 }];
});

const AGENT = { id: "ag1", name: "Test Quality Reviewer" } as Agent;

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ agents: messages }}>
      <SkillsTab agent={AGENT} />
    </NextIntlClientProvider>,
  );
}

describe("moveSkill", () => {
  it("moves an id up and down without losing entries", () => {
    expect(moveSkill(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveSkill(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
  });

  it("is a no-op at the edges", () => {
    expect(moveSkill(["a", "b"], "a", -1)).toEqual(["a", "b"]);
    expect(moveSkill(["a", "b"], "b", 1)).toEqual(["a", "b"]);
  });
});

describe("SkillsTab", () => {
  it("shows attached vs total", () => {
    renderTab();
    expect(screen.getByText("1 of 2 enabled")).toBeInTheDocument();
  });

  // `Toggle` renders its own <button role="switch"> and takes no label prop, so
  // the switches are addressed by the order the component guarantees: attached
  // skills first (in prompt order), then the rest of the library.
  it("attaching a skill posts the full ordered set", () => {
    renderTab();
    fireEvent.click(screen.getAllByRole("switch")[1]!); // mocking-boundaries
    expect(setSkills).toHaveBeenCalledWith(["s1", "s2"]);
  });

  it("detaching a skill posts the remaining set", () => {
    renderTab();
    fireEvent.click(screen.getAllByRole("switch")[0]!); // assertion-quality
    expect(setSkills).toHaveBeenCalledWith([]);
  });

  it("offers reorder controls only for attached skills", () => {
    renderTab();
    expect(screen.getByLabelText("move assertion-quality up")).toBeDisabled(); // only one attached
    expect(screen.queryByLabelText("move mocking-boundaries up")).not.toBeInTheDocument();
  });

  it("disables reorder buttons while the mutation is pending, even mid-list", () => {
    // Attach both skills so the buttons pinned here aren't already disabled by
    // being at an end of the list — isolating the `isPending` branch.
    agentSkillsState.data = [
      { agent_id: "ag1", skill_id: "s1", order: 0 },
      { agent_id: "ag1", skill_id: "s2", order: 1 },
    ];
    setSkillsState.isPending = true;
    renderTab();
    expect(screen.getByLabelText("move assertion-quality down")).toBeDisabled();
    expect(screen.getByLabelText("move mocking-boundaries up")).toBeDisabled();
  });

  it("ignores a toggle click while a save is already in flight", () => {
    // `Toggle` is a vendor primitive with no `disabled` prop, so the guard is
    // in the handler — a click while `isPending` must not call `mutate` again,
    // the same race the reorder buttons' `disabled` prop prevents.
    setSkillsState.isPending = true;
    renderTab();
    fireEvent.click(screen.getAllByRole("switch")[0]!);
    expect(setSkills).not.toHaveBeenCalled();
  });
});
