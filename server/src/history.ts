import type { DatabaseSync } from 'node:sqlite';
import { localMidnight, meanDir } from './math.js';
import type { History, HistoryPoint, Span } from './types.js';

const MIN = 60_000;
const DAY = 1440 * MIN;
/** How far back each span reaches and how finely it is drawn. */
export const SPANS: Record<Span, { ms: number; step: number }> = {
  hour: { ms: 60 * MIN, step: MIN },
  day: { ms: DAY, step: 5 * MIN },
  week: { ms: 7 * DAY, step: 30 * MIN },
  month: { ms: 30 * DAY, step: 120 * MIN },
  year: { ms: 365 * DAY, step: DAY },
};

export function history(db: DatabaseSync, span: Span, now: number): History {
  const { ms, step } = SPANS[span];
  // Whole buckets, ending with the one under way. Days are the house's days.
  const year = span === 'year';
  const to = year ? now : now - (now % step) + step;
  const from = year ? localMidnight(now - ms) : to - ms;
  const bucket = year ? `date(ts / 1000, 'unixepoch', 'localtime')` : `ts / ${step}`;
  const rows = db
    .prepare(
      `SELECT ${bucket} b, MIN(ts) t0, AVG(wind) wind, MAX(gust) gust, AVG(u) u, AVG(v) v, AVG(temp) temp, MIN(temp) lo, MAX(temp) hi,
              AVG(dew) dew, AVG(hum) hum, SUM(rain) rain, AVG(press) press
       FROM minute WHERE ts >= ? AND ts < ? GROUP BY b ORDER BY t0`,
    )
    .all(from, to) as Array<Record<'b' | 't0' | 'rain', number> & Record<'wind' | 'gust' | 'u' | 'v' | 'temp' | 'lo' | 'hi' | 'dew' | 'hum' | 'press', number | null>>;
  const r = (v: number | null, d: number) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);
  const points: HistoryPoint[] = rows.map((x) => ({
    t: year ? localMidnight(x.t0) : x.b * step,
    wind: r(x.wind, 2),
    gust: r(x.gust, 1),
    dir: x.u === null || x.v === null ? null : r(meanDir(x.u, x.v), 0),
    temp: r(x.temp, 1),
    lo: r(x.lo, 1),
    hi: r(x.hi, 1),
    dew: r(x.dew, 1),
    hum: r(x.hum, 1),
    rain: r(x.rain, 2)!,
    press: r(x.press, 3),
  }));
  return { span, from, to, step, points };
}
