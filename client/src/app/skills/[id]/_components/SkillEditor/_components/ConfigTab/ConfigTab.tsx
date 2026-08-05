/* ConfigTab — edit a skill's name, description, type, enabled flag and body.
   A changed body creates a new immutable version server-side. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, FormField, SelectInput, Textarea, TextInput, Toggle } from "@devdigest/ui";
import type { Skill, SkillType } from "@devdigest/shared";
import { useUpdateSkill } from "../../../../../../../lib/hooks/skills";
import { useToast } from "../../../../../../../lib/toast";
import { SKILL_TYPE_VALUES } from "../../constants";
import { s } from "./styles";

export function ConfigTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const update = useUpdateSkill();

  const [name, setName] = React.useState(skill.name);
  const [description, setDescription] = React.useState(skill.description);
  const [type, setType] = React.useState<SkillType>(skill.type);
  const [body, setBody] = React.useState(skill.body);
  const [enabled, setEnabled] = React.useState(skill.enabled);

  // Reset the local form when switching skills.
  React.useEffect(() => {
    setName(skill.name);
    setDescription(skill.description);
    setType(skill.type);
    setBody(skill.body);
    setEnabled(skill.enabled);
  }, [skill.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty =
    name !== skill.name ||
    description !== skill.description ||
    type !== skill.type ||
    body !== skill.body ||
    enabled !== skill.enabled;

  const typeOptions = SKILL_TYPE_VALUES.map((v) => ({ value: v, label: t(`listItem.type.${v}`) }));

  const save = () =>
    update.mutate(
      { id: skill.id, patch: { name, description, type, body, enabled } },
      {
        onSuccess: (data) =>
          toast.success(t("detail.editor.config.savedToast", { version: data.version })),
      },
    );

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("detail.editor.config.title")}</h2>
        {dirty && <span style={s.unsaved}>{t("detail.editor.config.unsaved")}</span>}
        <label style={s.enabledLabel}>
          {t("detail.editor.config.enabled")}
          <Toggle on={enabled} onChange={setEnabled} size={16} />
        </label>
      </div>
      <FormField label={t("detail.editor.config.name")} required>
        <TextInput value={name} onChange={setName} />
      </FormField>
      <FormField
        label={t("detail.editor.config.description")}
        hint={t("detail.editor.config.descriptionHint")}
      >
        <TextInput value={description} onChange={setDescription} />
      </FormField>
      <FormField label={t("detail.editor.config.type")}>
        <SelectInput value={type} onChange={(v) => setType(v as SkillType)} options={typeOptions} />
      </FormField>
      <FormField label={t("detail.editor.config.body")} hint={t("detail.editor.config.bodyHint")}>
        <Textarea value={body} onChange={setBody} rows={18} />
      </FormField>
      <div>
        <Button kind="primary" onClick={save} disabled={!dirty || update.isPending}>
          {update.isPending ? t("detail.editor.config.saving") : t("detail.editor.config.save")}
        </Button>
      </div>
    </div>
  );
}
