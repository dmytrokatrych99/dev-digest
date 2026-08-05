import type React from "react";

export const s = {
  body: { padding: "16px 20px", display: "flex", flexDirection: "column", gap: 12 } as React.CSSProperties,
  warnings: { fontSize: 12, color: "var(--sev-warning, var(--text-secondary))" } as React.CSSProperties,
  actions: { display: "flex", gap: 8, marginTop: 8 } as React.CSSProperties,
};
