/* VersionsTab — immutable body history. Diff is computed client-side from the
   bodies the /versions response already carries; Restore appends a new version
   with the old body rather than rewriting history. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Skeleton } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import {
  useRestoreSkillVersion,
  useSkillVersions,
} from "../../../../../../../lib/hooks/skills";
import { useToast } from "../../../../../../../lib/toast";
import { diffLines } from "./helpers";
import { s } from "./styles";

export function VersionsTab({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const { data: versions, isLoading } = useSkillVersions(skill.id);
  const restore = useRestoreSkillVersion();
  const [openDiff, setOpenDiff] = React.useState<number | null>(null);

  if (isLoading) return <Skeleton height={160} />;
  if (!versions || versions.length === 0) {
    return <div style={s.subtitle}>{t("detail.editor.versions.noneYet")}</div>;
  }

  const onRestore = (version: number) => {
    if (!window.confirm(t("detail.editor.versions.restoreConfirm", { version }))) return;
    restore.mutate(
      { id: skill.id, version },
      {
        onSuccess: (data) =>
          toast.success(
            t("detail.editor.versions.restoredToast", { version, newVersion: data.version }),
          ),
      },
    );
  };

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("detail.editor.versions.title")}</h2>
        <span style={s.subtitle}>
          {t("detail.editor.versions.subtitle", { count: versions.length })}
        </span>
      </div>
      {versions.map((v) => (
        <div key={v.version}>
          <div style={s.row}>
            <span className="mono" style={s.version}>
              {t("preview.version", { version: v.version })}
            </span>
            <span style={s.when}>{new Date(v.created_at).toLocaleString()}</span>
            {v.version === skill.version ? (
              <Badge color="var(--accent)">{t("detail.editor.versions.current")}</Badge>
            ) : (
              <>
                <Button
                  kind="secondary"
                  size="sm"
                  onClick={() => setOpenDiff(openDiff === v.version ? null : v.version)}
                >
                  {openDiff === v.version
                    ? t("detail.editor.versions.hideDiff")
                    : t("detail.editor.versions.diff")}
                </Button>
                <Button
                  kind="secondary"
                  size="sm"
                  onClick={() => onRestore(v.version)}
                  disabled={restore.isPending}
                >
                  {t("detail.editor.versions.restore")}
                </Button>
              </>
            )}
          </div>
          {openDiff === v.version && (
            <div className="mono">
              {diffLines(v.body, skill.body, t("detail.editor.versions.diffTooLarge")).map(
                (line, i) => (
                  <div key={i} style={s.diffLine(line.kind)}>
                    {line.text}
                  </div>
                ),
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
