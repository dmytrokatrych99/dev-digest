/* SkillCard — one row in the Skills library: name, type, enabled state, delete. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useDeleteSkill } from "../../../../lib/hooks/skills";
import { s } from "./styles";

export function SkillCard({
  skill,
  active,
  onClick,
}: {
  skill: Skill;
  active?: boolean;
  onClick?: () => void;
}) {
  const t = useTranslations("skills");
  const del = useDeleteSkill();
  return (
    <div onClick={onClick} style={s.card(!!active, skill.enabled)}>
      <div style={s.headerRow}>
        <Icon.Sparkles size={14} />
        <span style={s.name}>{skill.name}</span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (window.confirm(t("page.deleteConfirm", { name: skill.name }))) del.mutate(skill.id);
          }}
          disabled={del.isPending}
          aria-label={t("page.deleteSkill")}
          style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)" }}
        >
          <Icon.Trash size={13} />
        </button>
      </div>
      <div style={s.description}>{skill.description}</div>
      <div style={s.metaRow}>
        <Badge color="var(--text-secondary)">{t(`listItem.type.${skill.type}`)}</Badge>
        <span style={s.state}>
          {skill.enabled ? t("preview.enabled") : t("preview.disabled")}
        </span>
      </div>
    </div>
  );
}
