import type React from "react";

export const s = {
  wrap: { maxWidth: 780 } as React.CSSProperties,
  header: { display: "flex", alignItems: "baseline", gap: 10, marginBottom: 6 } as React.CSSProperties,
  h2: { fontSize: 15, fontWeight: 700 } as React.CSSProperties,
  count: { fontSize: 12, color: "var(--text-muted)" } as React.CSSProperties,
  hint: { fontSize: 11, color: "var(--text-muted)", marginBottom: 12 } as React.CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "8px 10px",
    borderBottom: "1px solid var(--border)",
    fontSize: 12,
  } as React.CSSProperties,
  name: { flex: 1 } as React.CSSProperties,
};
