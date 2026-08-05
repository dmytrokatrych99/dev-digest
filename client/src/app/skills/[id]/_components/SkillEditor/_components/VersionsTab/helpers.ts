/** Same vocabulary as the diff viewer's line kinds. */
export type SkillDiffLine = { text: string; kind: "ctx" | "add" | "del" };

/**
 * Above this many (lines in `a`) × (lines in `b`) cells, the LCS table becomes
 * a real hang risk: a 32 000-char body that is mostly newlines produces
 * ~32 000 lines, and 32000² is over a billion cells.
 */
const MAX_LCS_CELLS = 1_000_000;

/**
 * Line-level diff of an older body against the current one, via the classic LCS
 * table. Both bodies already come down in the /versions response, so this stays
 * on the client and needs no library.
 *
 * `tooLargeText` is shown (as a single `ctx` line) instead of computing the
 * diff when the LCS table would be too large — the caller supplies it
 * (translated) rather than this pure helper hardcoding any user-facing text.
 */
export function diffLines(from: string, to: string, tooLargeText?: string): SkillDiffLine[] {
  const a = from.split("\n");
  const b = to.split("\n");

  if (a.length * b.length > MAX_LCS_CELLS) {
    return [{ text: tooLargeText ?? "", kind: "ctx" }];
  }

  // lcs[i][j] = length of the longest common subsequence of a[i..] and b[j..]
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i]![j] =
        a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }

  const out: SkillDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ text: a[i]!, kind: "ctx" });
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push({ text: a[i]!, kind: "del" });
      i++;
    } else {
      out.push({ text: b[j]!, kind: "add" });
      j++;
    }
  }
  while (i < a.length) out.push({ text: a[i++]!, kind: "del" });
  while (j < b.length) out.push({ text: b[j++]!, kind: "add" });
  return out;
}
