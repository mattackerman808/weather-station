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
