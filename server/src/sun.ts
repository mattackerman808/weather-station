import type { Sun } from './types.js';

const rad = Math.PI / 180;

/** Sunrise and sunset on the local day containing `t`, for a site at
 *  `lat`/`lon` (degrees, east positive). NOAA's general solar position
 *  approximation: good to a minute or two, which is plenty for choosing a
 *  theme. Null in polar day/night or when the location isn't configured. */
export function sunTimes(lat: number, lon: number, t = Date.now()): Sun {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const d = new Date(t);
  const noonLocal = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime();
  const start = new Date(d.getFullYear(), 0, 1).getTime();
  const doy = Math.round((noonLocal - start) / 86_400_000) + 1;
  const g = ((2 * Math.PI) / 365) * (doy - 1);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosH = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosH < -1 || cosH > 1) return null;
  const ha = Math.acos(cosH) / rad;
  // Minutes after UTC midnight of the date.
  const utcMidnight = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const rise = utcMidnight + (720 - 4 * (lon + ha) - eqTime) * 60_000;
  const set = utcMidnight + (720 - 4 * (lon - ha) - eqTime) * 60_000;
  return { rise: Math.round(rise), set: Math.round(set) };
}
