import type { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';
import { davisGet, type Sensor } from './davis.js';
import { kvGet, kvSet, minuteWriter, tx, type MinuteRow } from './db.js';
import { uv } from './math.js';
import type { Station } from './station.js';

const MIN = 60_000;
const DAY = 1440 * MIN;
type Rec = Record<string, number | null>;

const EMPTY = { wind: null, gust: null, gust_dir: null, u: null, v: null, temp: null, hum: null, dew: null, rain: 0, rate: null, press: null, temp_in: null, hum_in: null };

/** Davis's archive records (usually 15 minutes each, stamped at their end) as
 *  rows of ours, up to but not including `until`. One row carries a record's
 *  averages, at its start; its high, low and gust get rows at the minutes they
 *  happened. From `fine` on, every minute gets a row, since the day view draws
 *  in steps shorter than a record. */
export function archiveRows(sensors: Sensor[], until: number, fine: number): MinuteRow[] {
  const merged = new Map<number, Rec>();
  for (const s of sensors) for (const d of s.data ?? []) if (d.ts && d.arch_int) merged.set(d.ts, { ...merged.get(d.ts), ...d });
  const out: MinuteRow[] = [];
  const put = (ts: number, r: Partial<MinuteRow>) => ts < until && out.push({ ...EMPTY, ...r, ts: ts - (ts % MIN) });
  for (const d of [...merged.values()].sort((a, b) => a.ts! - b.ts!)) {
    const end = d.ts! * 1000, start = end - d.arch_int! * 1000;
    const n = v(d.wind_speed_avg), dir = v(d.wind_dir_of_avg) ?? v(d.wind_dir_of_prevail);
    const [eu, ev] = n === null ? [null, null] : uv(n, dir ?? 0);
    const mean: Partial<MinuteRow> = {
      wind: n, u: eu, v: ev,
      temp: v(d.temp_avg) ?? v(d.temp_last), hum: v(d.hum_last), dew: v(d.dew_point_last), rate: v(d.rain_rate_hi_in),
      press: v(d.bar_sea_level), temp_in: v(d.temp_in_last), hum_in: v(d.hum_in_last),
    };
    const minutes = end > fine ? Math.max(1, Math.round((end - start) / MIN)) : 1;
    const tips = Math.round((v(d.rainfall_in) ?? 0) * 100);
    for (let i = 0; i < minutes; i++) {
      const fell = Math.floor(((i + 1) * tips) / minutes) - Math.floor((i * tips) / minutes);
      // Its one gust stands for all of it, or the day's shading comes out in slivers.
      const gust = minutes > 1 ? { gust: v(d.wind_speed_hi), gust_dir: v(d.wind_speed_hi_dir) } : {};
      put(start + i * MIN, { ...mean, ...gust, rain: fell / 100 });
    }
    const at = (t: number | null | undefined) => (t && t * 1000 >= start && t * 1000 < end ? t * 1000 : start);
    if (v(d.temp_lo) !== null) put(at(d.temp_lo_at), { temp: d.temp_lo! });
    if (v(d.temp_hi) !== null) put(at(d.temp_hi_at), { temp: d.temp_hi! });
    if (v(d.wind_speed_hi) !== null) put(at(d.wind_speed_hi_at), { gust: d.wind_speed_hi!, gust_dir: v(d.wind_speed_hi_dir) });
  }
  return out;
}
const v = (x: number | null | undefined): number | null => x ?? null;

/** Once, on the first start with a Davis key: everything Davis has from before
 *  our own record began. It's all fetched before any of it is saved, so a
 *  restart halfway just starts over. One request a day of history; Davis allows
 *  a thousand an hour. */
export function importDavis(db: DatabaseSync, station: Station): () => void {
  const { key, secret, station: id } = config.davis;
  if (!key || !secret || !id || kvGet(db, 'davis.imported')) return () => {};
  let stopped = false;
  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms).unref());
  const get = async <T>(path: string): Promise<T> => {
    for (let tries = 1; ; tries++) {
      try {
        return await davisGet<T>(path);
      } catch (err) {
        if (stopped || tries >= 40) throw err;
        console.log(`[import] ${err instanceof Error ? err.message : 'failed'}; trying again in 2 minutes`);
        await sleep(120_000);
      }
    }
  };
  const run = async () => {
    const until = (db.prepare('SELECT MIN(ts) m FROM minute').get() as { m: number | null }).m ?? Date.now();
    const { stations } = await get<{ stations: Array<{ registered_date: number }> }>(`stations/${encodeURIComponent(id)}`);
    const since = stations[0]!.registered_date * 1000;
    console.log(`[import] fetching Davis's history, ${new Date(since).toISOString().slice(0, 10)} to ${new Date(until).toISOString()}`);
    const sensors: Sensor[] = [];
    for (let to = until + 15 * MIN; to > since && !stopped; to -= DAY) {
      const r = await get<{ sensors: Sensor[] }>(`historic/${encodeURIComponent(id)}?start-timestamp=${Math.floor((to - DAY) / 1000)}&end-timestamp=${Math.floor(to / 1000)}`);
      sensors.push(...r.sensors.filter((s) => s.data?.some((d) => d.arch_int)));
      await sleep(250);
    }
    if (stopped) return;
    const rows = archiveRows(sensors, until, until - 2 * DAY);
    tx(db, () => {
      const write = minuteWriter(db);
      for (const r of rows) write(r);
      kvSet(db, 'davis.imported', JSON.stringify({ at: Date.now(), from: rows[0]?.ts ?? null, until, rows: rows.length }));
    });
    station.reload();
    console.log(`[import] done: ${rows.length} rows, ${rows.reduce((a, r) => a + r.rain, 0).toFixed(2)} in of rain`);
  };
  run().catch((err) => console.error('[import] gave up until the next start:', err instanceof Error ? err.message : 'unknown error'));
  return () => void (stopped = true);
}
