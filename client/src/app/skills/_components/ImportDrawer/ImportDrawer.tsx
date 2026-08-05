/* ImportDrawer — add a skill by writing it or by importing a text file.
   The file tab parses server-side (POST /skills/import) into a preview; nothing
   is persisted until Save, which is a normal POST /skills. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Drawer, FormField, Tabs, TextInput, Textarea } from "@devdigest/ui";
import type { SkillImportPreview } from "@devdigest/shared";
import { useCreateSkill, useImportSkillPreview } from "../../../../lib/hooks/skills";
import { s } from "./styles";

export function ImportDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations("skills");
  const [tab, setTab] = React.useState("create");
  const [name, setName] = React.useState("");
  const [body, setBody] = React.useState("");
  const [filename, setFilename] = React.useState("pasted.md");
  const [preview, setPreview] = React.useState<SkillImportPreview | null>(null);

  const importPreview = useImportSkillPreview();
  const create = useCreateSkill();

  const reset = () => {
    setTab("create");
    setName("");
    setBody("");
    setPreview(null);
    setFilename("pasted.md");
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const parse = async () => setPreview(await importPreview.mutateAsync({ filename, content: body }));

  const saveCreated = async () => {
    await create.mutateAsync({ ...(name ? { name } : {}), body });
    reset();
    onClose();
  };

  const savePreview = async () => {
    if (!preview) return;
    await create.mutateAsync({
      name: preview.name,
      description: preview.description,
      type: preview.type,
      body: preview.body,
    });
    reset();
    onClose();
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFilename(file.name);
    setBody(await file.text());
  };

  // `Drawer` has no `open` prop — it renders a fixed overlay unconditionally, so
  // the caller's open state is gated here.
  if (!open) return null;

  return (
    <Drawer onClose={handleClose} title={t("drawer.title")} subtitle={t("drawer.subtitle")}>
      <Tabs
        tabs={[
          // NOT t("file.import"): that is the submit button's label ("Import
          // skill"), and Tabs renders every tab button regardless of selection, so
          // reusing it puts the same text on a tab and on the primary button at
          // once — ambiguous to a test and confusing to a reader.
          { key: "create", label: t("drawer.tabs.create") },
          { key: "file", label: t("drawer.tabs.file") },
        ]}
        value={tab}
        onChange={setTab}
        pad="0 20px"
      />
      <div style={s.body}>
        <FormField label={t("file.nameLabel")} hint={t("file.nameHint")}>
          <TextInput
            value={preview ? preview.name : name}
            onChange={preview ? (v) => setPreview({ ...preview, name: v }) : setName}
            placeholder={t("file.namePlaceholder")}
          />
        </FormField>

        {tab === "file" && <input type="file" accept=".md,.markdown,.txt" onChange={onFile} />}

        <FormField label={t("file.bodyLabel")} hint={t("file.bodyHint")}>
          <Textarea
            value={preview?.body ?? body}
            onChange={preview ? (v) => setPreview({ ...preview, body: v }) : setBody}
            rows={12}
            placeholder={t("file.bodyPlaceholder")}
          />
        </FormField>

        {preview?.warnings.map((w) => (
          <div key={w} style={s.warnings}>
            {w}
          </div>
        ))}

        <div style={s.actions}>
          {tab === "file" && !preview && (
            <Button kind="primary" onClick={parse} disabled={!body || importPreview.isPending}>
              {importPreview.isPending ? t("file.importing") : t("file.import")}
            </Button>
          )}
          {(tab === "create" || (tab === "file" && preview)) && (
            <Button
              kind="primary"
              onClick={tab === "file" && preview ? savePreview : saveCreated}
              disabled={!(preview?.body ?? body) || create.isPending}
            >
              {create.isPending ? t("file.importing") : t("preview.save")}
            </Button>
          )}
          <Button kind="secondary" onClick={handleClose}>
            {t("detail.editor.config.cancel")}
          </Button>
        </div>
      </div>
    </Drawer>
  );
}
