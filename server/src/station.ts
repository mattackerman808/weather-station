import type { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';
import { kvGet, kvSet, minuteWriter } from './db.js';
import { dewPoint, feelsLike, localMidnight, meanDir, rainBetween, uv } from './math.js';
import { sunTimes } from './sun.js';
import type { Extreme, Live, WindSample } from './types.js';

const MIN = 60_000;
const TEN = 10 * MIN;
/** A value this old is no longer "now". */
const FRESH = 5 * MIN;

type Timed = { ts: number; value: number };
type Listener = (live: Live, sample: WindSample | null) => void;

/** The state of the weather: takes readings as they arrive, keeps the last ten
 *  minutes of wind, books one row a minute, and answers "what is it now". */
export class Station {
  private trail: WindSample[] = [];
  private last: Partial<Record<'temperature' | 'humidity' | 'rain_rate', Timed>> = {};
  private gustReport: Timed | null = null;
  private status: 'online' | 'offline' | null = null;
  private radio: Live['radio'] = null;
  private cloud: { ts: number; press: number | null; tempIn: number | null; humIn: number | null } | null = null;
  private minute = 0;
  private samples: WindSample[] = [];
  private rainInMinute = 0;
  private day: { start: number; hi: Extreme | null; lo: Extreme | null; gust: Live['today']['gust'] } = { start: 0, hi: null, lo: null, gust: null };
  private totals = { at: 0, hour: 0, today: 0, month: 0, year: 0, lastAt: null as number | null, trend: null as number | null, press3h: null as number | null, from: null as number | null };
  private listeners = new Set<Listener>();
  private write: ReturnType<typeof minuteWriter>;

  constructor(
    private readonly db: DatabaseSync,
    private readonly source: Live['source'],
    private readonly buildId: string,
    private readonly clock: () => number = Date.now,
  ) {
    this.write = minuteWriter(db);
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** One message from wxradio. The broker replays the last of each on
   *  connecting, so everything is judged by its own timestamp. */
  handle(name: string, payload: string): void {
    if (name === 'status') {
      this.status = payload === 'online' ? 'online' : 'offline';
      return this.emit(null);
    }
    const m = JSON.parse(payload) as { ts: number; value: number; mph: number; dir: number; received: number; missed: number; batteryLow: boolean };
    if (!Number.isFinite(m.ts) || m.ts > this.clock() + MIN) return;
    if (name === 'radio') this.radio = { received: m.received, missed: m.missed, batteryLow: m.batteryLow };
    else if (name === 'rain_counter') this.countRain(m.ts, m.value);
    if (this.clock() - m.ts > FRESH) return;
    this.roll(m.ts);
    if (name === 'wind') {
      const s: WindSample = [m.ts, m.mph, m.dir];
      if (this.trail.length && this.trail.at(-1)![0] >= m.ts) return;
      this.trail.push(s);
      while (this.trail[0]![0] < m.ts - TEN) this.trail.shift();
      this.samples.push(s);
      this.gusted(m.mph, m.dir, m.ts);
      this.emit(s);
    } else if (name === 'gust') {
      // The station samples faster than it transmits, so its ten-minute peak
      // can beat every sample we saw. It carries no direction or time of its
      // own: use the sample nearest to it in strength.
      const best = this.strongest();
      if (m.value > (this.gustReport?.value ?? 0) && m.value > (best?.[1] ?? 0)) {
        const at = best ?? this.trail.at(-1);
        this.samples.push([m.ts, m.value, at?.[2] ?? 0]);
        this.gusted(m.value, at?.[2] ?? 0, m.ts);
      }
      this.gustReport = { ts: m.ts, value: m.value };
    } else if (name === 'temperature' || name === 'humidity' || name === 'rain_rate') {
      this.last[name] = { ts: m.ts, value: m.value };
      if (name === 'temperature') {
        if (!this.day.hi || m.value > this.day.hi.v) this.day.hi = { v: m.value, ts: m.ts };
        if (!this.day.lo || m.value < this.day.lo.v) this.day.lo = { v: m.value, ts: m.ts };
      }
    }
  }

  fromCloud(c: { ts: number; press: number | null; tempIn: number | null; humIn: number | null }): void {
    this.cloud = c;
  }

  /** Close the open minute (on exit). */
  flush(): void {
    if (this.minute) this.save();
  }
  /** Called on a timer too, so minutes close when the radio is silent. */
  tick(): void {
    this.roll(this.clock());
  }

  /** Read the day and the totals again, after rows were added underneath. */
  reload(): void {
    this.loadDay(localMidnight(this.clock()));
    this.loadTotals(this.clock());
  }

  private strongest(): WindSample | null {
    return this.trail.reduce<WindSample | null>((a, s) => (!a || s[1] > a[1] ? s : a), null);
  }
  private gusted(v: number, dir: number, ts: number): void {
    if (v > 0 && (!this.day.gust || v > this.day.gust.v)) this.day.gust = { v, dir, ts };
  }

  private countRain(ts: number, counter: number): void {
    const prev = JSON.parse(kvGet(this.db, 'rain.counter') ?? 'null') as Timed | null;
    if (prev && ts <= prev.ts) return;
    if (prev && prev.value === counter && ts - prev.ts < MIN) return;
    if (prev) {
      const fell = rainBetween(prev.value, counter, (ts - prev.ts) / 3_600_000);
      if (fell === null) console.log(`[station] rain counter went ${prev.value} to ${counter}: starting again from there`);
      else if (fell > 0) {
        this.roll(ts);
        this.rainInMinute += fell;
        this.totals.hour += fell;
        this.totals.today += fell;
        this.totals.month += fell;
        this.totals.year += fell;
        this.totals.lastAt = ts;
      }
    }
    kvSet(this.db, 'rain.counter', JSON.stringify({ ts, value: counter }));
  }

  private roll(ts: number): void {
    const m = ts - (ts % MIN);
    if (m === this.minute) return;
    if (m < this.minute) return;
    if (this.minute) this.save();
    this.minute = m;
    this.samples = [];
    this.rainInMinute = 0;
    const midnight = localMidnight(ts);
    if (midnight !== this.day.start) this.loadDay(midnight);
    this.loadTotals(ts);
  }

  private fresh(k: keyof Station['last']): number | null {
    const v = this.last[k];
    return v && this.clock() - v.ts < FRESH ? v.value : null;
  }

  private save(): void {
    const s = this.samples;
    const temp = this.fresh('temperature');
    const hum = this.fresh('humidity');
    const cloud = this.cloud && this.clock() - this.cloud.ts < TEN ? this.cloud : null;
    if (!s.length && !this.rainInMinute && !cloud) return;
    const top = s.reduce<WindSample | null>((a, x) => (!a || x[1] > a[1] ? x : a), null);
    let u = 0, v = 0, sum = 0;
    for (const [, mph, dir] of s) {
      const [du, dv] = uv(mph, dir);
      u += du; v += dv; sum += mph;
    }
    const n = s.length;
    this.write({
      ts: this.minute,
      wind: n ? sum / n : null, gust: top?.[1] ?? null, gust_dir: top?.[2] ?? null, u: n ? u / n : null, v: n ? v / n : null,
      temp, hum, dew: temp !== null && hum !== null ? dewPoint(temp, hum) : null,
      rain: this.rainInMinute, rate: this.fresh('rain_rate'),
      press: cloud?.press ?? null, temp_in: cloud?.tempIn ?? null, hum_in: cloud?.humIn ?? null,
    });
    this.samples = [];
    this.rainInMinute = 0;
  }

  private loadDay(midnight: number): void {
    const one = (sql: string) => this.db.prepare(sql).get(midnight) as { v: number; ts: number; dir: number } | undefined;
    this.day = {
      start: midnight,
      hi: one('SELECT temp v, ts FROM minute WHERE ts >= ? AND temp IS NOT NULL ORDER BY temp DESC, ts LIMIT 1') ?? null,
      lo: one('SELECT temp v, ts FROM minute WHERE ts >= ? AND temp IS NOT NULL ORDER BY temp, ts LIMIT 1') ?? null,
      gust: one('SELECT gust v, ts, gust_dir dir FROM minute WHERE ts >= ? AND gust > 0 ORDER BY gust DESC, ts LIMIT 1') ?? null,
    };
  }

  private loadTotals(ts: number): void {
    const d = new Date(ts);
    const rain = (from: number) => (this.db.prepare('SELECT COALESCE(SUM(rain), 0) s FROM minute WHERE ts >= ? AND rain > 0').get(from) as { s: number }).s;
    const around = (col: 'temp' | 'press', at: number, half: number) =>
      (this.db.prepare(`SELECT AVG(${col}) a FROM minute WHERE ts BETWEEN ? AND ?`).get(at - half, at + half) as { a: number | null }).a;
    const t0 = around('temp', ts - 60 * MIN, 3 * MIN), t1 = around('temp', ts - 2 * MIN, 3 * MIN);
    this.totals = {
      at: ts,
      hour: rain(ts - 60 * MIN),
      today: rain(localMidnight(ts)),
      month: rain(new Date(d.getFullYear(), d.getMonth(), 1).getTime()),
      year: rain(new Date(d.getFullYear(), 0, 1).getTime()),
      lastAt: (this.db.prepare('SELECT MAX(ts) m FROM minute WHERE rain > 0').get() as { m: number | null }).m,
      trend: t0 !== null && t1 !== null ? t1 - t0 : null,
      press3h: around('press', ts - 180 * MIN, 10 * MIN),
      from: (this.db.prepare('SELECT MIN(ts) m FROM minute').get() as { m: number | null }).m,
    };
  }

  private emit(sample: WindSample | null): void {
    const live = this.live();
    for (const fn of this.listeners) fn(live, sample);
  }

  trailNow(): WindSample[] {
    const from = this.clock() - TEN;
    return this.trail.filter((s) => s[0] >= from);
  }

  live(): Live {
    const now = this.clock();
    const w = this.trail.at(-1);
    const trail = this.trailNow();
    let u = 0, v = 0, sum = 0;
    for (const [, mph, dir] of trail) {
      const [du, dv] = uv(mph, dir);
      u += du; v += dv; sum += mph;
    }
    const avg = trail.length ? { mph: sum / trail.length, dir: meanDir(u / trail.length, v / trail.length) } : null;
    const top = this.strongest();
    const reported = this.gustReport && now - this.gustReport.ts < 2 * MIN ? this.gustReport.value : 0;
    const t = this.fresh('temperature');
    const h = this.fresh('humidity');
    const c = this.cloud && now - this.cloud.ts < 20 * MIN ? this.cloud : null;
    const heardAt = w?.[0] ?? null;
    const T = this.totals;
    return {
      buildId: this.buildId,
      source: this.source,
      siteName: config.siteName,
      now,
      sun: sunTimes(config.latitude, config.longitude, now),
      online: this.status !== 'offline' && heardAt !== null && now - heardAt < 30_000,
      heardAt,
      wind: w && now - w[0] < FRESH ? { ts: w[0], mph: w[1], dir: w[2] } : null,
      avg10: avg,
      gust10: top && trail.length ? { mph: Math.max(top[1], reported), dir: top[2], ts: top[0] } : null,
      tempF: t,
      feelsF: t === null ? null : feelsLike(t, h, avg?.mph ?? 0),
      dewF: t !== null && h !== null ? dewPoint(t, h) : null,
      humidity: h,
      tempTrend: T.trend,
      rainRate: this.fresh('rain_rate'),
      rain: { hour: T.hour, today: T.today, month: T.month, year: T.year, lastAt: T.lastAt },
      today: { hi: this.day.hi, lo: this.day.lo, gust: this.day.gust },
      pressure: c?.press != null ? { inHg: c.press, trend3h: T.press3h !== null ? c.press - T.press3h : null, ts: c.ts } : null,
      indoor: c?.tempIn != null && c.humIn != null ? { tempF: c.tempIn, humidity: c.humIn, ts: c.ts } : null,
      radio: this.radio,
      historyFrom: T.from,
    };
  }
}
