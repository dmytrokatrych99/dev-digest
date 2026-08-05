import { describe, it, expect } from "vitest";
import { diffLines } from "./helpers";

describe("diffLines", () => {
  it("marks every line ctx when the bodies match", () => {
    expect(diffLines("a\nb", "a\nb")).toEqual([
      { text: "a", kind: "ctx" },
      { text: "b", kind: "ctx" },
    ]);
  });

  it("marks an added line", () => {
    expect(diffLines("a", "a\nb")).toEqual([
      { text: "a", kind: "ctx" },
      { text: "b", kind: "add" },
    ]);
  });

  it("marks a removed line", () => {
    expect(diffLines("a\nb", "a")).toEqual([
      { text: "a", kind: "ctx" },
      { text: "b", kind: "del" },
    ]);
  });

  it("marks a replaced line as one del and one add", () => {
    expect(diffLines("a\nold", "a\nnew")).toEqual([
      { text: "a", kind: "ctx" },
      { text: "old", kind: "del" },
      { text: "new", kind: "add" },
    ]);
  });

  it("treats an empty from as all additions", () => {
    expect(diffLines("", "a")).toEqual([
      { text: "", kind: "del" },
      { text: "a", kind: "add" },
    ]);
  });

  it("skips the LCS table and returns the caller's message when it would be huge", () => {
    // Mostly-newline bodies: short in chars, huge in line count. 1100 x 1100
    // lines is already over the 1,000,000-cell guard.
    const huge = "\n".repeat(1100);
    expect(diffLines(huge, huge, "too large")).toEqual([{ text: "too large", kind: "ctx" }]);
  });
});
