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

  it("Create tab shows and saves its own content, never a leftover file-tab preview", async () => {
    renderDrawer();
    // Parse a preview on the File tab first…
    fireEvent.click(screen.getByText("From file"));
    fireEvent.change(
      screen.getByPlaceholderText("# Rule\nDescribe the rule…", { collapseWhitespace: false }),
      { target: { value: "# Imported rule" } },
    );
    fireEvent.click(screen.getByText("Import skill"));
    await screen.findByText("front-matter stripped");

    // …then switch to Create WITHOUT clearing `preview` (a round-trip back to
    // File must still see it — see the test below). Before this fix, the
    // preview kept driving every field's value AND the Save routing on
    // whatever tab was showing, so Create displayed its own (empty) fields
    // while quietly still being wired to save the PARSED ones — a silent
    // swap the disabled front-matter-stripped/truncated body would have hidden
    // completely. The invariant under test: what's on screen is what gets
    // POSTed, on every tab.
    fireEvent.click(screen.getByText("Create"));

    // The screen must show the Create tab's own fields, not the parsed
    // preview's. Name and description were never typed into on this tab, so
    // they read empty; body still holds what was typed BEFORE parsing (name/
    // body/description/type are each ONE shared control, not two tab-scoped
    // copies) — critically, NOT the preview's front-matter-stripped,
    // truncated body, which is the exact content the regression silently
    // swapped in underneath an unchanged-looking screen.
    expect(screen.queryByDisplayValue("Imported rule")).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("Be careful.")).not.toBeInTheDocument();
    const bodyField = screen.getByPlaceholderText("# Rule\nDescribe the rule…", {
      collapseWhitespace: false,
    });
    expect(bodyField).toHaveValue("# Imported rule");
    expect(bodyField).not.toHaveValue("# Imported rule\nBe careful.");

    fireEvent.click(screen.getByText("Save"));

    await waitFor(() => expect(createSkill).toHaveBeenCalled());
    const payload = createSkill.mock.calls.at(-1)![0];
    // Exactly what was on screen: the pre-parse body, empty description,
    // default type, no name — never the preview's parsed/derived values.
    expect(payload).toEqual(
      expect.objectContaining({ description: "", type: "custom", body: "# Imported rule" }),
    );
    expect(payload).not.toHaveProperty("name");
  });

  it("a tab round-trip back to File still shows and saves the edited preview", async () => {
    renderDrawer();
    fireEvent.click(screen.getByText("From file"));
    fireEvent.change(
      screen.getByPlaceholderText("# Rule\nDescribe the rule…", { collapseWhitespace: false }),
      { target: { value: "# Imported rule" } },
    );
    fireEvent.click(screen.getByText("Import skill"));
    await screen.findByText("front-matter stripped");

    // Edit the parsed preview, leave for Create, then come back.
    fireEvent.change(screen.getByDisplayValue("Imported rule"), {
      target: { value: "edited-name" },
    });
    fireEvent.click(screen.getByText("Create"));
    fireEvent.click(screen.getByText("From file"));

    // The round trip must not have discarded or reset the edit.
    expect(screen.getByDisplayValue("edited-name")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Save"));

    await waitFor(() => {
      expect(createSkill).toHaveBeenCalledWith(
        expect.objectContaining({ name: "edited-name", body: "# Imported rule\nBe careful." }),
      );
    });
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
