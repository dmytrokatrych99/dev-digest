/* SkillsTab — attach, detach and order the skills this agent sends. Order is
   prompt order, so the up/down controls are functional, not cosmetic. Saving
   posts the whole ordered set and bumps the agent's version server-side. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Skeleton, Toggle } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { useSkills } from "../../../../../../../lib/hooks/skills";
import { useAgentSkills, useSetAgentSkills } from "../../../../../../../lib/hooks/agents";
import { moveSkill } from "./helpers";
import { s } from "./styles";

export function SkillsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const { data: skills, isLoading } = useSkills();
  const { data: links, isLoading: linksLoading } = useAgentSkills(agent.id);
  const setSkills = useSetAgentSkills(agent.id);

  if (isLoading || linksLoading) return <Skeleton height={200} />;

  const all = skills ?? [];
  const attached = (links ?? []).slice().sort((a, b) => a.order - b.order).map((l) => l.skill_id);
  const attachedSet = new Set(attached);

  // `Toggle` has no `disabled` prop (vendor primitive), so the guard lives in
  // the handler: while a save is in flight, both this and the reorder buttons
  // compute their next state from the same `attached` snapshot, and a second
  // mutation firing before the first's response lands in cache would clobber
  // it — the same race `linkSkillVersioned` closes server-side with a row lock.
  const toggle = (id: string) => {
    if (setSkills.isPending) return;
    setSkills.mutate(attachedSet.has(id) ? attached.filter((x) => x !== id) : [...attached, id]);
  };

  // Attached skills, resolved to their full records, in prompt order.
  const attachedSkills = attached
    .map((id) => all.find((sk) => sk.id === id))
    .filter((sk) => sk !== undefined);
  // `enabledCount`'s numbers are about what actually reaches the prompt:
  // `linked` counts attached skills that are ALSO enabled (disabling is the
  // kill switch — a disabled-but-attached skill sends nothing), and `total`
  // is the attached count, not the whole library size.
  const enabledAttachedCount = attachedSkills.filter((sk) => sk.enabled).length;

  // Attached skills first, in prompt order; then the rest of the library.
  const ordered = [...attachedSkills, ...all.filter((sk) => !attachedSet.has(sk.id))];

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("skills.title")}</h2>
        <span style={s.count}>
          {t("skills.enabledCount", { linked: enabledAttachedCount, total: attachedSkills.length })}
        </span>
      </div>
      <div style={s.hint}>{t("skills.orderHint")}</div>
      {ordered.map((skill) => {
        const isAttached = attachedSet.has(skill.id);
        return (
          <div key={skill.id} style={s.row}>
            {/* Toggle is itself a <button role="switch">; it takes no label prop. */}
            <Toggle on={isAttached} onChange={() => toggle(skill.id)} size={14} />
            <span style={s.name}>{skill.name}</span>
            {isAttached && (
              <>
                <Button
                  kind="secondary"
                  size="sm"
                  icon="ArrowUp"
                  aria-label={t("skills.moveUp", { name: skill.name })}
                  disabled={attached[0] === skill.id || setSkills.isPending}
                  onClick={() => setSkills.mutate(moveSkill(attached, skill.id, -1))}
                />
                <Button
                  kind="secondary"
                  size="sm"
                  icon="ArrowDown"
                  aria-label={t("skills.moveDown", { name: skill.name })}
                  disabled={attached.at(-1) === skill.id || setSkills.isPending}
                  onClick={() => setSkills.mutate(moveSkill(attached, skill.id, 1))}
                />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
