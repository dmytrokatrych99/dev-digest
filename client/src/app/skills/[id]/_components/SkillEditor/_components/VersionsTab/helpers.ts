/** Same vocabulary as the diff viewer's line kinds. */
export type SkillDiffLine = { text: string; kind: "ctx" | "add" | "del" };

/**
 * Line-level diff of an older body against the current one, via the classic LCS
 * table. Both bodies already come down in the /versions response, so this stays
 * on the client and needs no library.
 */
export function diffLines(from: string, to: string): SkillDiffLine[] {
  const a = from.split("\n");
  const b = to.split("\n");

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
