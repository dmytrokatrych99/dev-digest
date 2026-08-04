import { describe, it, expect, afterEach, vi } from "vitest";
// No `@testing-library/user-event` in this repo — use fireEvent, and remember it
// REPLACES an input's value rather than appending to it.
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/skills.json";
import { ToastProvider } from "../../../../../../../lib/toast";

const mutate = vi.fn();
vi.mock("../../../../../../../lib/hooks/skills", () => ({
  useUpdateSkill: () => ({ mutate, isPending: false }),
}));

import { ConfigTab } from "./ConfigTab";

afterEach(() => {
  cleanup();
  mutate.mockReset();
});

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

function renderTab(skill: Skill = SKILL) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ToastProvider>
        <ConfigTab skill={skill} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("Skill ConfigTab", () => {
  it("marks the form unsaved once the body changes", () => {
    renderTab();
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue("# Rule"), { target: { value: "# Rule more" } });
    expect(screen.getByText("unsaved")).toBeInTheDocument();
  });

  it("saves the edited body through the update hook", () => {
    renderTab();
    fireEvent.change(screen.getByDisplayValue("# Rule"), { target: { value: "# Rule more" } });
    fireEvent.click(screen.getByText("Save"));
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ id: "s1", patch: expect.objectContaining({ body: "# Rule more" }) }),
      expect.anything(),
    );
  });
});
