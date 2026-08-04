/* FindingsPanel — severity counters + hide-low-confidence + j/k navigation +
   FindingCard list, wiring the accept/dismiss action hook (A2). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Toggle, EmptyState, Chip, SEV } from "@devdigest/ui";
import type { FindingRecord, Severity } from "@devdigest/shared";
import { FindingCard } from "../FindingCard";
import { useFindingAction } from "../../../../../../../lib/hooks/reviews";
import { KEY_TO_ACTION, SEVERITY_FILTERS } from "./constants";
import { confidentFindings, countBySeverity, visibleFindings } from "./helpers";
import { s } from "./styles";

export function FindingsPanel({
  findings,
  prId,
  repoFullName,
  headSha,
  initialSeverity = null,
}: {
  findings: FindingRecord[];
  prId: string;
  repoFullName?: string | null;
  headSha?: string | null;
  /** Severity preselected from `?severity=` (deep-link from the PR list). A run
   *  with none of that level falls back to "all" via the effect below. */
  initialSeverity?: Severity | null;
}) {
  const t = useTranslations("prReview");
  const action = useFindingAction();
  const [hideLow, setHideLow] = React.useState(false);
  const [severity, setSeverity] = React.useState<Severity | null>(initialSeverity);
  const [focusIdx, setFocusIdx] = React.useState(0);

  // Counted after the confidence filter but before the severity one: the first
  // keeps each chip's number equal to the rows a click on it produces, the
  // second stops a selection from zeroing the other chips.
  const counts = React.useMemo(
    () => countBySeverity(confidentFindings(findings, hideLow)),
    [findings, hideLow],
  );
  const total = React.useMemo(
    () => SEVERITY_FILTERS.reduce((sum, level) => sum + counts[level], 0),
    [counts],
  );
  const shown = React.useMemo(
    () => visibleFindings(findings, hideLow, severity),
    [findings, hideLow, severity],
  );

  // "Hide low confidence" can empty the selected level out from under the
  // filter — its chip stops being rendered, so fall back to showing everything.
  React.useEffect(() => {
    if (severity && counts[severity] === 0) setSeverity(null);
  }, [severity, counts]);

  // j/k indexes into `shown`, so a narrowed list must start from the top again.
  const selectSeverity = React.useCallback((level: Severity | null) => {
    setSeverity((prev) => (prev === level ? null : level));
    setFocusIdx(0);
  }, []);

  // j/k navigation + a/d shortcuts on the focused finding (keyboard).
  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "j") setFocusIdx((i) => Math.min(i + 1, shown.length - 1));
      else if (e.key === "k") setFocusIdx((i) => Math.max(i - 1, 0));
      else if (KEY_TO_ACTION[e.key] && shown[focusIdx]) {
        action.mutate({ findingId: shown[focusIdx]!.id, action: KEY_TO_ACTION[e.key]!, prId });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [shown, focusIdx, action, prId]);

  return (
    <div>
      <div style={s.toolbar}>
        <div style={s.chips} role="group" aria-label={t("panel.severityFilter")}>
          <Chip active={severity === null} count={total} onClick={() => selectSeverity(null)}>
            {t("panel.severityAll")}
          </Chip>
          {SEVERITY_FILTERS.filter((level) => counts[level] > 0).map((level) => (
            <Chip
              key={level}
              active={severity === level}
              count={counts[level]}
              icon={SEV[level].icon}
              color={SEV[level].c}
              onClick={() => selectSeverity(level)}
            >
              {t(`panel.severity.${level}`)}
            </Chip>
          ))}
        </div>

        <div style={s.toggleGroup}>
          {t("panel.hideLowConfidence")}
          <Toggle on={hideLow} onChange={setHideLow} size={16} />
        </div>
      </div>

      <div style={s.list}>
        {shown.length === 0 ? (
          <EmptyState icon="Filter" title={t("panel.noMatchTitle")} body={t("panel.noMatchBody")} />
        ) : (
          shown.map((f, i) => (
            <FindingCard
              key={f.id}
              f={f}
              focused={i === focusIdx}
              defaultExpanded={i === 0}
              pending={action.isPending}
              repoFullName={repoFullName}
              headSha={headSha}
              onAction={(act) => action.mutate({ findingId: f.id, action: act, prId })}
            />
          ))
        )}
      </div>
    </div>
  );
}
