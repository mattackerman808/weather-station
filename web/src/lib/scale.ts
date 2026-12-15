export type Scale = { min: number; max: number; ticks: number[] };

const step = (raw: number) => {
  // Rain comes in hundredths: no 0.025 ticks.
  const mag = 10 ** Math.floor(Math.log10(raw));
  return (raw < 0.1 ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10]).map((m) => m * mag).find((s) => s >= raw * 0.999) ?? 10 * mag;
};
const tidy = (n: number) => Math.round(n * 1e6) / 1e6;

/** A round axis around the data, at least `span` tall. */
export function scale(values: number[], span: number, n = 3, fromZero = false): Scale {
  let lo = fromZero ? 0 : Math.min(...values);
  let hi = Math.max(...values);
  if (!values.length) [lo, hi] = [0, span];
  if (hi - lo < span) {
    const mid = (hi + lo) / 2;
    [lo, hi] = fromZero ? [0, span] : [mid - span / 2, mid + span / 2];
  }
  const s = step((hi - lo) / n);
  const min = Math.floor(lo / s + 1e-9) * s;
  const max = Math.ceil(hi / s - 1e-9) * s;
  const ticks: number[] = [];
  for (let v = min; v <= max + s / 2; v += s) ticks.push(tidy(v));
  return { min: tidy(min), max: tidy(max), ticks };
}
