const compactUsd = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2,
});
export const dollars = (cents: number) => compactUsd.format(cents / 100);
export const percent = (fraction: number) => `${(fraction * 100).toFixed(1)}%`;
export const period = (quarter: number) => quarter === 0 ? 'Opening' : `Q${quarter}`;

export function historyGapNote(rows: readonly { quarter: number }[]) {
  const first = rows[1]?.quarter ?? 0;
  if (first <= 1) return null;
  const last = rows.at(-1)!.quarter;
  const range = (start: number, end: number) => start === end ? period(start) : `${period(start)}–${period(end)}`;
  return `M1 did not save results for ${range(1, first - 1)}. Showing Opening and ${range(first, last)}.`;
}
