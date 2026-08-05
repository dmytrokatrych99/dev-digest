import { describe, it, expect, afterEach, vi } from "vitest";
// `@testing-library/user-event` is deliberately NOT used anywhere in this repo —
// it is not a dependency. Interaction goes through `fireEvent`, which ships with
// @testing-library/react. Note the semantic difference: fireEvent.change REPLACES
// the value, so pass the full intended text rather than the delta.
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/skills.json";

const importPreview = vi.fn(async () => ({
  name: "Imported rule",
  description: "Be careful.",
  type: "custom" as const,
  body: "# Imported rule\nBe careful.",
  warnings: ["front-matter stripped"],
}));
const createSkill = vi.fn(async (_input: Record<string, unknown>) => ({ id: "s9" }));

vi.mock("../../../../lib/hooks/skills", () => ({
  useImportSkillPreview: () => ({ mutateAsync: importPreview, isPending: false }),
  useCreateSkill: () => ({ mutateAsync: createSkill, isPending: false }),
}));

import { ImportDrawer } from "./ImportDrawer";

afterEach(cleanup);

function renderDrawer(onClose: () => void = () => {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ImportDrawer open onClose={onClose} />
    </NextIntlClientProvider>,
  );
}

describe("ImportDrawer", () => {
  it("parses pasted content and shows the warnings", async () => {
    renderDrawer();
    fireEvent.click(screen.getByText("From file"));
    fireEvent.change(
      screen.getByPlaceholderText("# Rule\nDescribe the rule…", { collapseWhitespace: false }),
      { target: { value: "# Imported rule" } },
    );
    fireEvent.click(screen.getByText("Import skill"));

    expect(await screen.findByText("front-matter stripped")).toBeInTheDocument();
    expect(importPreview).toHaveBeenCalledWith(
      expect.objectContaining({ content: "# Imported rule" }),
    );
  });

  it("saves the preview through POST /skills, not the import endpoint", async () => {
    renderDrawer();
    fireEvent.click(screen.getByText("From file"));
    fireEvent.change(
      screen.getByPlaceholderText("# Rule\nDescribe the rule…", { collapseWhitespace: false }),
      { target: { value: "# Imported rule" } },
    );
    fireEvent.click(screen.getByText("Import skill"));
    fireEvent.click(await screen.findByText("Save"));

    // Save's handler awaits create.mutateAsync and then calls reset()/onClose(),
    // both of which land after this click's own act() scope has already closed.
    // waitFor keeps polling inside act() until those trailing state updates have
    // settled, so the assertion below never races them into a warning.
    await waitFor(() => {
      expect(createSkill).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Imported rule", body: "# Imported rule\nBe careful." }),
      );
    });
  });

  it("sends an edited name, not the parsed one, when Save is clicked", async () => {
    renderDrawer();
    fireEvent.click(screen.getByText("From file"));
    fireEvent.change(
      screen.getByPlaceholderText("# Rule\nDescribe the rule…", { collapseWhitespace: false }),
      { target: { value: "# Imported rule" } },
    );
    fireEvent.click(screen.getByText("Import skill"));
    await screen.findByText("front-matter stripped");

    // Queried by placeholder rather than role/label so this can never drift onto
    // the body textarea, which shares the same "Skill body (Markdown)" label text
    // pattern in the surrounding FormField.
    fireEvent.change(screen.getByPlaceholderText("pr-quality-rubric"), {
      target: { value: "renamed-rule" },
    });
    fireEvent.click(await screen.findByText("Save"));

    await waitFor(() => {
      expect(createSkill).toHaveBeenCalledWith(expect.objectContaining({ name: "renamed-rule" }));
    });
  });

  it("sends an edited description and type, not the parsed ones, when Save is clicked", async () => {
    renderDrawer();
    fireEvent.click(screen.getByText("From file"));
    fireEvent.change(
      screen.getByPlaceholderText("# Rule\nDescribe the rule…", { collapseWhitespace: false }),
      { target: { value: "# Imported rule" } },
    );
    fireEvent.click(screen.getByText("Import skill"));
    await screen.findByText("front-matter stripped");

    // The description field is pre-filled with the parsed preview's value —
    // find it by that value rather than by label (FormField's <label> isn't
    // wired to the input via htmlFor/id).
    fireEvent.change(screen.getByDisplayValue("Be careful."), {
      target: { value: "Edited description" },
    });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "security" } });
    fireEvent.click(await screen.findByText("Save"));

    await waitFor(() => {
      expect(createSkill).toHaveBeenCalledWith(
        expect.objectContaining({ description: "Edited description", type: "security" }),
      );
    });
  });

  it("Create tab's Save goes through saveCreated, not a leftover file-tab preview", async () => {
    renderDrawer();
    // Parse a preview on the File tab first…
    fireEvent.click(screen.getByText("From file"));
    fireEvent.change(
      screen.getByPlaceholderText("# Rule\nDescribe the rule…", { collapseWhitespace: false }),
      { target: { value: "# Imported rule" } },
    );
    fireEvent.click(screen.getByText("Import skill"));
    await screen.findByText("front-matter stripped");

    // …then switch back to Create without clearing `preview`. Before the fix,
    // the Save button's condition was `tab === "create" || preview`, so this
    // click went through `savePreview`, sending the PARSED description
    // ("Be careful.") instead of the Create tab's own (untouched, empty) one.
    fireEvent.click(screen.getByText("Create"));
    fireEvent.click(screen.getByText("Save"));

    await waitFor(() => expect(createSkill).toHaveBeenCalled());
    const payload = createSkill.mock.calls.at(-1)![0];
    expect(payload.description).toBe("");
  });

  it("clears the form when the drawer is closed, so reopening starts fresh", () => {
    const onClose = vi.fn();
    renderDrawer(onClose);
    fireEvent.click(screen.getByText("From file"));
    fireEvent.change(
      screen.getByPlaceholderText("# Rule\nDescribe the rule…", { collapseWhitespace: false }),
      { target: { value: "leftover body" } },
    );
    fireEvent.click(screen.getByText("Cancel"));

    expect(onClose).toHaveBeenCalled();
    // The drawer stays mounted (rendered with `open` unconditionally) so its
    // own reset is directly observable: back on Create, the body is empty.
    expect(
      screen.getByPlaceholderText("# Rule\nDescribe the rule…", { collapseWhitespace: false }),
    ).toHaveValue("");
  });
});
