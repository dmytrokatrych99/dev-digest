/**
 * formatCost — the whole point is that "unknown" and "free" are different
 * facts. A null cost (unpriced model, unfinished run, pre-feature row) must
 * never render as a dollar amount, and a measured zero must never render as
 * a dash.
 */
import { describe, it, expect } from "vitest";
import { formatCost, formatTokenTotal } from "./cost";

describe("formatCost", () => {
  it("renders unknown as an em dash, never $0.00", () => {
    expect(formatCost(null)).toBe("—");
    expect(formatCost(undefined)).toBe("—");
  });

  it("renders a measured zero as $0, distinct from unknown", () => {
    expect(formatCost(0)).toBe("$0");
  });

  it("uses 4 decimals below a cent, trimming trailing zeros", () => {
    expect(formatCost(0.0013)).toBe("$0.0013");
    expect(formatCost(0.001)).toBe("$0.001");
  });

  it("uses 3 decimals from a cent up, trimming trailing zeros", () => {
    expect(formatCost(0.014)).toBe("$0.014");
    expect(formatCost(0.06)).toBe("$0.06");
  });

  it("always shows cents from a dollar up", () => {
    expect(formatCost(1.2)).toBe("$1.20");
    expect(formatCost(12)).toBe("$12.00");
  });

  it("never rounds a real cost down to the free marker", () => {
    expect(formatCost(0.00001)).toBe("<$0.0001");
  });

  it("shows cents when sub-dollar cost rounds to a dollar", () => {
    expect(formatCost(0.9995)).toBe("$1.00");
    expect(formatCost(0.9999)).toBe("$1.00");
    expect(formatCost(0.99995)).toBe("$1.00");
  });
});

describe("formatTokenTotal", () => {
  it("sums in+out with thousands separators", () => {
    expect(formatTokenTotal(8119, 1000)).toBe("9,119");
    expect(formatTokenTotal(0, 0)).toBe("0");
  });
});
