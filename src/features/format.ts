const compactUsd = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2,
});
export const dollars = (cents: number) => compactUsd.format(cents / 100);
export const percent = (fraction: number) => `${(fraction * 100).toFixed(1)}%`;
export const period = (quarter: number) => quarter === 0 ? 'Opening' : `Q${quarter}`;
