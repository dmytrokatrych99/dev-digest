import type { IconName } from "@devdigest/ui";

/** Editor tab descriptor. `labelKey` resolves under the `skills` namespace. */
export interface SkillEditorTab {
  key: string;
  labelKey: string;
  icon: IconName;
}

export const EDITOR_TABS: readonly SkillEditorTab[] = [
  { key: "config", labelKey: "detail.editor.tabs.config", icon: "Settings" },
  { key: "preview", labelKey: "detail.editor.tabs.preview", icon: "Eye" },
  { key: "versions", labelKey: "detail.editor.tabs.versions", icon: "Clock" },
];

export const VALID_SKILL_TABS = EDITOR_TABS.map((t) => t.key);

/** The four SkillType values, for the Type select. */
export const SKILL_TYPE_VALUES = ["rubric", "convention", "security", "custom"] as const;
