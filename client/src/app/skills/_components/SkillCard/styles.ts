import type React from "react";

export const s = {
  card: (active: boolean, enabled: boolean): React.CSSProperties => ({
    padding: "12px 14px",
    marginBottom: 8,
    borderRadius: 10,
    border: `1px solid ${active ? "var(--accent)" : "var(--border)"}`,
    background: "var(--bg-primary)",
    opacity: enabled ? 1 : 0.6,
    cursor: "pointer",
  }),
  headerRow: { display: "flex", alignItems: "center", gap: 8, marginBottom: 6 } as React.CSSProperties,
  name: { fontSize: 13, fontWeight: 650, flex: 1 } as React.CSSProperties,
  description: { fontSize: 12, color: "var(--text-secondary)", marginBottom: 8 } as React.CSSProperties,
  metaRow: { display: "flex", alignItems: "center", gap: 8 } as React.CSSProperties,
  state: { fontSize: 11, color: "var(--text-muted)" } as React.CSSProperties,
};
