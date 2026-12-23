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
