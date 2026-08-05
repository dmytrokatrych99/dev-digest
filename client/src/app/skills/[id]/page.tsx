/* /skills/:id — Skill editor. Left: the skills list; right: Config / Preview /
   Versions for the selected skill. Tab state lives in ?tab=. */
"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { AppShell } from "../../../components/app-shell";
import { SkillEditor } from "./_components/SkillEditor";
import { VALID_SKILL_TABS } from "./_components/SkillEditor/constants";
import { useSkill } from "../../../lib/hooks/skills";

export default function SkillEditorPage() {
  const t = useTranslations("skills");
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { data: skill, isLoading, isError, refetch } = useSkill(id);

  const requested = search.get("tab") ?? "";
  const tab = VALID_SKILL_TABS.includes(requested) ? requested : "config";
  const setTab = (next: string) => {
    const sp = new URLSearchParams(search.toString());
    sp.set("tab", next);
    router.replace(`/skills/${id}?${sp.toString()}`);
  };

  const crumb = [
    { label: t("page.crumbLab") },
    { label: t("page.crumbSkills"), href: "/skills" },
    { label: skill?.name ?? t("detail.crumbSkill") },
  ];

  if (isError || (!isLoading && !skill)) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState
          fullScreen
          title={t("detail.notFound.title")}
          body={t("detail.notFound.body")}
          onRetry={() => refetch()}
        />
      </AppShell>
    );
  }

  return (
    <AppShell crumb={crumb}>
      {isLoading || !skill ? (
        <div style={{ padding: 28, display: "flex", flexDirection: "column", gap: 16 }}>
          <Skeleton height={24} width={240} />
          <Skeleton height={200} />
        </div>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 28px 0" }}>
            <Icon.Sparkles size={18} style={{ color: "var(--accent)" }} />
            <h1 style={{ fontSize: 18, fontWeight: 700 }}>{skill.name}</h1>
            <Badge color="var(--text-secondary)" mono>
              {t("preview.version", { version: skill.version })}
            </Badge>
            {!skill.enabled && <Badge color="var(--text-muted)">{t("preview.disabled")}</Badge>}
          </div>
          <SkillEditor skill={skill} tab={tab} onTab={setTab} />
        </>
      )}
    </AppShell>
  );
}
