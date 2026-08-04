import type React from "react";

export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 12, maxWidth: 780 } as React.CSSProperties,
  header: { display: "flex", alignItems: "center", gap: 10 } as React.CSSProperties,
  h2: { fontSize: 15, fontWeight: 700, flex: 1 } as React.CSSProperties,
  unsaved: { fontSize: 11, color: "var(--text-muted)" } as React.CSSProperties,
  enabledLabel: { display: "flex", alignItems: "center", gap: 8, fontSize: 12 } as React.CSSProperties,
};
