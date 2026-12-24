/** Round, evenly spaced axis ticks that cover the data and always include 0 */
export function getNiceTicks(min: number, max: number, targetCount: number): number[] {
  const low = Math.min(min, 0);
  const high = Math.max(max, 0);
  const rawStep = (high - low || 1) / targetCount;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rawStep)!;
  const first = Math.floor(low / step);
  const last = Math.max(Math.ceil(high / step), first + 1);
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}

/** Signed dollars for an axis. One style per axis: whole dollars, or $200K once it is large */
export function formatAxisDollars(value: number, largestOnAxis: number): string {
  if (value === 0) return '$0';
  const amount = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: largestOnAxis >= 100_000 ? 1 : 0,
    notation: largestOnAxis >= 100_000 ? 'compact' : 'standard',
  }).format(Math.abs(value));
  return `${value > 0 ? '+' : '-'}${amount}`;
}
