/**
 * Shared formatting for a run's dollar cost — the single place a number
 * becomes a string, so the PR list, the timeline, the review accordion and
 * the trace drawer cannot drift apart.
 *
 * Sibling of `model-label.ts`, which formats the $/1M catalogue prices; this
 * one formats what a run actually spent.
 */

/** Below this, a cost rounds to nothing at 4dp but is still not free. */
const SMALLEST_SHOWN = 0.0001;

/**
 * USD for one run.
 *
 * `null`/`undefined` means UNKNOWN — an unpriced model, a run that never
 * completed, or a row from before cost was stored. It renders as an em dash,
 * never as `$0.00`. A literal `0` means MEASURED AND FREE (the price book
 * carries free models) and renders as `$0`. The two must stay distinguishable.
 *
 * Precision narrows as the number grows, so sub-cent runs keep their
 * significant digits without padding dollar amounts with noise:
 * `$0.0013` · `$0.014` · `$0.06` · `$1.20`.
 */
export function formatCost(usd: number | null | undefined): string {
  if (usd == null) return "—";
  if (usd === 0) return "$0";
  if (usd < SMALLEST_SHOWN) return `<$${SMALLEST_SHOWN}`;
  const decimals = usd < 0.01 ? 4 : usd < 1 ? 3 : 2;
  const fixed = usd.toFixed(decimals);
  const roundedValue = parseFloat(fixed);

  // If rounding moved us to $1 or above, format with 2 decimals instead of trimming
  if (roundedValue >= 1) {
    return `$${roundedValue.toFixed(2)}`;
  }

  // Trailing zeros are noise below a dollar ($0.060 → $0.06) but meaningful
  // above one, where a missing cents place reads as a truncation bug.
  const trimmed = fixed.replace(/0+$/, "").replace(/\.$/, "");
  return `$${trimmed}`;
}

/** Total tokens for a run, thousands-separated: (8119, 1000) → "9,119". */
export function formatTokenTotal(tokensIn: number, tokensOut: number): string {
  return (tokensIn + tokensOut).toLocaleString("en-US");
}
