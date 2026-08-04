/* PRRow — one clickable row in the PR list table. Ported from screen_dashboard.jsx. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Icon, Avatar, Badge, CircularScore, SEV } from "@devdigest/ui";
import type { Severity } from "@devdigest/shared";
import type { PrMeta } from "@/lib/types";
import { formatCost } from "@/lib/cost";
import { SEVERITY_FILTERS, countBySeverity } from "@/lib/findings";
import { SIZE_COLOR, STATUS_META } from "../../constants";
import { relativeTime, sizeOf } from "../../helpers";
import { s } from "../../styles";

/** One severity pill in the FINDINGS cell — icon + count, clickable. */
function SeverityPill({
  level,
  count,
  label,
  onSelect,
}: {
  level: Severity;
  count: number;
  label: string;
  onSelect: () => void;
}) {
  const [h, setH] = React.useState(false);
  const I = Icon[SEV[level].icon];
  return (
    <button
      type="button"
      aria-label={label}
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => setH(false)}
      // The whole row is a click target; without this the row's push() would
      // race the pill's and land on the PR unfiltered.
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      style={s.findingChip(SEV[level].c, h)}
    >
      <I size={12} />
      <span className="tnum">{count}</span>
    </button>
  );
}

export function PRRow({ pr, repoId }: { pr: PrMeta; repoId: string }) {
  const t = useTranslations("prReview");
  const router = useRouter();
  const [h, setH] = React.useState(false);
  const st = STATUS_META[pr.status] ?? STATUS_META.needs_review!;
  const { size, lines } = sizeOf(pr);
  const reviewed = pr.score != null; // null score ⇒ PR has never been reviewed
  // Counts come from the latest review batch the API attached to the row; a PR
  // that has never been reviewed carries none.
  const counts = countBySeverity(pr.findings ?? []);
  const levels = SEVERITY_FILTERS.filter((level) => counts[level] > 0);
  const openFiltered = (level: Severity) =>
    router.push(`/repos/${repoId}/pulls/${pr.number}?tab=findings&severity=${level}`);
  return (
    <div
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => setH(false)}
      onClick={() => router.push(`/repos/${repoId}/pulls/${pr.number}`)}
      style={s.row(h)}
    >
      <div style={s.rowTitleCell}>
        <Icon.GitPullRequest size={15} style={s.rowIcon(st.c)} />
        <div style={s.rowTitleWrap}>
          <div style={s.rowTitle(h)}>{pr.title}</div>
          <span className="mono" style={s.rowNumber}>
            #{pr.number}
          </span>
        </div>
      </div>
      <div style={s.authorCell}>
        <Avatar name={pr.author} size={18} />
        {pr.author}
      </div>
      <div>
        <Badge
          color={SIZE_COLOR[size]}
          bg="transparent"
          style={s.sizeBadgeBorder(SIZE_COLOR[size]!)}
        >
          {size} · {lines}
        </Badge>
      </div>
      <div style={s.scoreCell}>
        {reviewed ? (
          <CircularScore score={pr.score!} size={34} stroke={3} />
        ) : (
          <span style={s.muted}>—</span>
        )}
      </div>
      <div style={s.findingsCell}>
        {levels.length === 0 ? (
          <span style={s.muted}>—</span>
        ) : (
          levels.map((level) => (
            <SeverityPill
              key={level}
              level={level}
              count={counts[level]}
              label={t("list.findingsFilter", {
                count: counts[level],
                severity: t(`panel.severity.${level}`),
              })}
              onSelect={() => openFiltered(level)}
            />
          ))
        )}
      </div>
      <div>
        <Badge dot color={st.c} bg="transparent">
          {t(`list.status.${st.labelKey}`)}
        </Badge>
      </div>
      <div className="mono" style={s.costCell}>
        {formatCost(pr.cost_usd)}
      </div>
      <div style={s.updatedCell}>{relativeTime(pr.updated_at)}</div>
    </div>
  );
}
