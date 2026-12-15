const rad = Math.PI / 180;

/** Mean of a vector wind: null when it cancels out or there was none. */
export function meanDir(u: number, v: number): number | null {
  if (Math.hypot(u, v) < 0.05) return null;
  return (Math.atan2(u, v) / rad + 360) % 360;
}
/** Components of the direction the wind comes from (u east, v north). */
export const uv = (mph: number, dir: number): [number, number] => [mph * Math.sin(dir * rad), mph * Math.cos(dir * rad)];

/** Dew point, °F (Magnus). */
export function dewPoint(f: number, rh: number): number {
  const c = (f - 32) / 1.8;
  const g = Math.log(Math.max(rh, 1) / 100) + (17.625 * c) / (243.04 + c);
  return ((243.04 * g) / (17.625 - g)) * 1.8 + 32;
}

/** What it feels like: the NWS wind chill in the cold, its heat index in the
 *  heat, the plain temperature between. */
export function feelsLike(f: number, rh: number | null, mph: number): number {
  if (f <= 50 && mph >= 3) {
    const w = mph ** 0.16;
    return Math.min(f, 35.74 + 0.6215 * f - 35.75 * w + 0.4275 * f * w);
  }
  if (f >= 80 && rh !== null) {
    const hi =
      -42.379 + 2.04901523 * f + 10.14333127 * rh - 0.22475541 * f * rh - 0.00683783 * f * f - 0.05481717 * rh * rh +
      0.00122874 * f * f * rh + 0.00085282 * f * rh * rh - 0.00000199 * f * f * rh * rh;
    return Math.max(f, hi);
  }
  return f;
}

/** Inches of rain between two readings of the station's 0-127 tip counter.
 *  Null when the jump can't be rain (a station that lost power restarts at 0):
 *  the caller starts again from the new reading. */
export function rainBetween(prev: number, next: number, hours: number): number | null {
  const tips = (next - prev + 128) % 128;
  return tips / 100 > 0.1 + hours * 6 ? null : tips / 100;
}

/** Midnight at the start of the Sunday on or before `t`. */
export function localWeek(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay()).getTime();
}
export function localMidnight(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
