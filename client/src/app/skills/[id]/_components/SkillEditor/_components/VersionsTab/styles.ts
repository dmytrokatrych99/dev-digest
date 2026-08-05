import type React from "react";

export const s = {
  wrap: { maxWidth: 780 } as React.CSSProperties,
  header: { display: "flex", alignItems: "baseline", gap: 10, marginBottom: 12 } as React.CSSProperties,
  h2: { fontSize: 15, fontWeight: 700 } as React.CSSProperties,
  subtitle: { fontSize: 12, color: "var(--text-muted)" } as React.CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "8px 10px",
    borderBottom: "1px solid var(--border)",
    fontSize: 12,
  } as React.CSSProperties,
  version: { fontWeight: 650, width: 44 } as React.CSSProperties,
  when: { color: "var(--text-muted)", flex: 1 } as React.CSSProperties,
  diffLine: (kind: "ctx" | "add" | "del"): React.CSSProperties => ({
    background:
      kind === "add" ? "var(--code-add)" : kind === "del" ? "var(--code-del)" : "transparent",
    color:
      kind === "add"
        ? "var(--code-add-text)"
        : kind === "del"
          ? "var(--code-del-text)"
          : "var(--text-secondary)",
    padding: "0 8px",
    whiteSpace: "pre-wrap",
    fontSize: 12,
  }),
};
