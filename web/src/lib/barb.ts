/** Wind barbs, as plotted on surface charts in the northern hemisphere: the
 *  staff points to where the wind comes from, with its feathers clockwise of
 *  it. A short feather is 5 knots, a long one 10, a pennant 50. */
export const knots = (mph: number) => mph * 0.868976;

export function feathers(kt: number): { pennants: number; long: number; short: boolean } {
  const n = Math.round(kt / 5);
  return { pennants: Math.floor(n / 10), long: Math.floor((n % 10) / 2), short: n % 2 === 1 };
}

/** Paths for a wind from the north about (0, 0); turn the result by the
 *  direction. `size` is a long feather's reach, `gap` the space between. */
export function barb(kt: number, { from, len, gap, size }: { from: number; len: number; gap: number; size: number }): { lines: string; flags: string } {
  const f = feathers(kt);
  const n = (v: number) => Math.round(v * 100) / 100;
  let lines = `M0 ${n(-from)}V${n(-len)}`;
  let flags = '';
  let y = -len;
  for (let i = 0; i < f.pennants; i++) {
    flags += `M0 ${n(y)}L${n(size)} ${n(y - size * 0.1)}L0 ${n(y + gap * 1.05)}Z`;
    y += gap * 1.3;
  }
  // The pennant's outer edge slopes less than a feather: leave it room.
  if (f.pennants && (f.long || f.short)) y += gap * 0.35;
  for (let i = 0; i < f.long; i++) {
    lines += `M0 ${n(y)}l${n(size)} ${n(-size * 0.4)}`;
    y += gap;
  }
  if (f.short) {
    if (y === -len) y += gap; // a lone short feather sits in from the end
    lines += `M0 ${n(y)}l${n(size / 2)} ${n(-size * 0.2)}`;
  }
  return { lines, flags };
}
