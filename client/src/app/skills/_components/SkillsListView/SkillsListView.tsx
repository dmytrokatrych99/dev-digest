/* SkillsListView — the Skills library: search, cards, empty state, import drawer. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton, TextInput } from "@devdigest/ui";
import { AppShell } from "../../../../components/app-shell";
import { useSkills } from "../../../../lib/hooks/skills";
import { SkillCard } from "../SkillCard";
import { ImportDrawer } from "../ImportDrawer";
import { filterSkills } from "./helpers";
import { s } from "./styles";

export function SkillsListView() {
  const t = useTranslations("skills");
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const { data, isLoading, isError, refetch } = useSkills();

  const crumb = [{ label: t("page.crumbLab") }, { label: t("page.crumbSkills") }];

  if (isError) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState fullScreen title={t("page.loadError")} onRetry={() => refetch()} />
      </AppShell>
    );
  }

  const skills = filterSkills(data ?? [], query);

  return (
    <AppShell crumb={crumb}>
      <div style={s.wrap}>
        <div style={s.header}>
          <h1 style={s.h1}>{t("page.heading")}</h1>
          <Button kind="primary" size="sm" icon="Plus" onClick={() => setDrawerOpen(true)}>
            {t("page.addSkill")}
          </Button>
        </div>
        <div style={s.search}>
          <TextInput value={query} onChange={setQuery} placeholder={t("page.searchPlaceholder")} />
        </div>
        {isLoading ? (
          <Skeleton height={140} />
        ) : skills.length === 0 ? (
          <EmptyState
            title={t("page.empty.title")}
            body={t("page.empty.body")}
            cta={t("page.addSkill")}
            onCta={() => setDrawerOpen(true)}
          />
        ) : (
          skills.map((skill) => (
            <SkillCard
              key={skill.id}
              skill={skill}
              onClick={() => router.push(`/skills/${skill.id}`)}
            />
          ))
        )}
      </div>
      <ImportDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </AppShell>
  );
}
