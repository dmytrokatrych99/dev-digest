import { describe, it, expect, afterEach, vi } from "vitest";
// No `@testing-library/user-event` in this repo — use fireEvent.
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
// 8 levels, not 7: `messages/` sits beside `src/`, one above it, while the
// sibling `lib/` imports in this file legitimately take 7.
import messages from "../../../../../../../../messages/en/skills.json";
import { ToastProvider } from "../../../../../../../lib/toast";

const restore = vi.fn();
vi.mock("../../../../../../../lib/hooks/skills", () => ({
  useSkillVersions: () => ({
    data: [
      { skill_id: "s1", version: 2, body: "# Two", created_at: "2026-08-04T10:00:00.000Z" },
      { skill_id: "s1", version: 1, body: "# One", created_at: "2026-08-03T10:00:00.000Z" },
    ],
    isLoading: false,
  }),
  useRestoreSkillVersion: () => ({ mutate: restore, isPending: false }),
}));

import { VersionsTab } from "./VersionsTab";

afterEach(() => {
  cleanup();
  restore.mockReset();
  vi.unstubAllGlobals();
});

const SKILL: Skill = {
  id: "s1",
  name: "assertion-quality",
  description: "",
  type: "rubric",
  source: "manual",
  body: "# Two",
  enabled: true,
  version: 2,
  evidence_files: null,
};

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ToastProvider>
        <VersionsTab skill={SKILL} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("VersionsTab", () => {
  it("lists versions newest-first and marks the current one", () => {
    renderTab();
    expect(screen.getByText("2 versions")).toBeInTheDocument();
    expect(screen.getByText("Current")).toBeInTheDocument();
  });

  it("restores after confirmation", () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    renderTab();
    fireEvent.click(screen.getByText("Restore"));
    expect(restore).toHaveBeenCalledWith({ id: "s1", version: 1 }, expect.anything());
  });

  it("does not restore when the confirm is dismissed", () => {
    vi.stubGlobal("confirm", vi.fn(() => false));
    renderTab();
    fireEvent.click(screen.getByText("Restore"));
    expect(restore).not.toHaveBeenCalled();
  });

  it("shows the diff of a past version against the current body", () => {
    renderTab();
    fireEvent.click(screen.getByText("Diff"));
    expect(screen.getByText("# One")).toBeInTheDocument();
    expect(screen.getByText("# Two")).toBeInTheDocument();
  });
});
