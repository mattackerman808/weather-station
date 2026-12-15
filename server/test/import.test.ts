import assert from 'node:assert/strict';
import { test } from 'node:test';
import { minuteWriter, openDb } from '../src/db.js';
import { history } from '../src/history.js';
import { archiveRows } from '../src/import.js';

const T = new Date(2026, 11, 14, 12, 0, 0).getTime();
const MIN = 60_000;
const rec = (end: number, over = {}) => ({
  ts: end / 1000, arch_int: 900, wind_speed_avg: 10, wind_dir_of_avg: 180, wind_speed_hi: 22, wind_speed_hi_dir: 170, wind_speed_hi_at: (end - 4 * MIN) / 1000,
  temp_avg: 50, temp_hi: 51.5, temp_hi_at: (end - 3 * MIN) / 1000, temp_lo: 49, temp_lo_at: (end - 14 * MIN) / 1000, hum_last: 80, dew_point_last: 44, rainfall_in: 0.07, rain_rate_hi_in: 0.4, ...over,
});

test('Davis history: averages, extremes at their own minute, rain counted once', () => {
  const sensors = [
    { sensor_type: 37, data: [rec(T), rec(T + 15 * MIN)] },
    { sensor_type: 242, data: [{ ts: T / 1000, arch_int: 900, bar_sea_level: 30.1 }] },
  ];
  for (const fine of [Infinity, 0]) {
    const db = openDb('', ':memory:');
    const write = minuteWriter(db);
    for (const r of archiveRows(sensors, T + 15 * MIN, fine)) write(r);
    const s = db.prepare('SELECT SUM(rain) rain, MAX(temp) hi, MIN(temp) lo, MAX(gust) gust, MAX(press) press, COUNT(wind) n FROM minute').get() as Record<string, number>;
    assert.ok(Math.abs(s.rain! - 0.14) < 1e-9);
    assert.deepEqual([s.hi, s.lo, s.gust, s.press], [51.5, 49, 22, 30.1]);
    assert.equal(s.n, fine ? 2 : 30);
    assert.equal((db.prepare('SELECT ts FROM minute WHERE temp = 51.5').get() as { ts: number }).ts, T - 3 * MIN);
    assert.equal(history(db, 'week', T + 15 * MIN).points.at(-1)!.dir, 180);
  }
});

test('Davis history stops where our own record begins', () => {
  const rows = archiveRows([{ sensor_type: 37, data: [rec(T)] }], T - 5 * MIN, 0);
  assert.ok(rows.length && rows.every((r) => r.ts < T - 5 * MIN));
});

test('the whole record: weeks from Sunday, each the mean of its days however many rows they have', () => {
  const db = openDb('', ':memory:');
  const write = minuteWriter(db);
  const none = { gust: 5, gust_dir: 0, u: 0, v: 0, hum: 50, dew: 40, rate: 0, press: 30, temp_in: 70, hum_in: 40, wind: 1 };
  const day = (d: number, temp: number, rows: number) => {
    for (let i = 0; i < rows; i++) write({ ...none, ts: new Date(2026, 11, d, 12, i).getTime(), temp, rain: i ? 0 : 0.5 });
  };
  day(5, 40, 1); // Saturday
  day(6, 50, 1); // Sunday: a new week
  day(12, 70, 50);
  const h = history(db, 'all', T);
  assert.deepEqual(h.points.map((p) => [new Date(p.t).getDate(), p.temp, p.lo, p.hi, p.rain]), [[29, 40, 40, 40, 0.5], [6, 60, 50, 70, 1]]);
  assert.equal(h.from, h.points[0]!.t);
  assert.ok(h.to > T && new Date(h.to).getDay() === 0 && new Date(h.to).getHours() === 0);
});
