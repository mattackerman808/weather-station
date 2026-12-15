import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDb } from '../src/db.js';
import { history } from '../src/history.js';
import { dewPoint, feelsLike, meanDir, rainBetween, uv } from '../src/math.js';
import { Station } from '../src/station.js';

const T0 = new Date(2026, 11, 14, 12, 0, 0).getTime();
function rig() {
  let now = T0;
  const db = openDb('', ':memory:');
  const make = () => new Station(db, 'station', 'test', () => now);
  const st = make();
  const send = (s: Station, name: string, body: object) => s.handle(name, JSON.stringify({ ts: now, ...body }));
  return { db, st, make, send, at: (ms: number) => void (now = T0 + ms) };
}

test('math against published values', () => {
  assert.ok(Math.abs(dewPoint(49.4, 75.2) - 42) < 0.6); // console said 42.1 at 49.6
  assert.ok(Math.abs(feelsLike(30, 50, 10) - 21) < 0.5); // NWS chart
  assert.ok(Math.abs(feelsLike(90, 70, 0) - 106) < 1); // NWS chart
  assert.equal(feelsLike(48, 80, 0), 48);
  const [a, b] = [uv(10, 350), uv(10, 10)];
  const d = meanDir(a[0] + b[0], a[1] + b[1])!;
  assert.ok(d < 0.001 || d > 359.999); // across north, not 180
});

test('rain counter: tips, rollover, restart of the station', () => {
  assert.equal(rainBetween(83, 85, 0.01), 0.02);
  assert.equal(rainBetween(127, 1, 0.01), 0.02);
  assert.equal(rainBetween(83, 0, 0.01), null);
});

test('rain is booked once, and rain during an outage is kept', () => {
  const r = rig();
  r.send(r.st, 'rain_counter', { value: 126 });
  assert.equal(r.st.live().rain.today, 0); // the first reading is only a baseline
  r.at(10_000);
  r.send(r.st, 'rain_counter', { value: 127 });
  r.at(20_000);
  r.send(r.st, 'rain_counter', { value: 1 });
  assert.equal(r.st.live().rain.today.toFixed(2), '0.03');
  r.st.flush();
  // An hour down, then the broker replays the latest reading.
  r.at(3_600_000);
  const again = r.make();
  r.send(again, 'rain_counter', { value: 21 });
  r.send(again, 'rain_counter', { value: 21 });
  again.flush();
  r.at(3_700_000);
  again.tick();
  assert.equal(again.live().rain.today.toFixed(2), '0.23');
});

test('wind: ten-minute average, gust, offline, and stale replays', () => {
  const r = rig();
  r.st.handle('status', 'online');
  r.st.handle('wind', JSON.stringify({ ts: T0 - 3_600_000, mph: 40, dir: 10 }));
  assert.equal(r.st.live().wind, null);
  for (let i = 0; i < 100; i++) {
    r.at(i * 2562);
    r.send(r.st, 'wind', { mph: i === 50 ? 14 : 5, dir: 270 });
  }
  const l = r.st.live();
  assert.equal(l.online, true);
  assert.equal(l.gust10!.mph, 14);
  assert.equal(l.today.gust!.v, 14);
  assert.ok(Math.abs(l.avg10!.dir! - 270) < 0.01);
  r.at(100 * 2562 + 60_000);
  assert.equal(r.st.live().online, false);
});

test('history buckets minutes and leaves gaps as gaps', () => {
  const r = rig();
  for (let i = 0; i < 1800; i++) {
    r.at(i * 1000);
    r.send(r.st, 'wind', { mph: 6, dir: 350 });
    r.send(r.st, 'temperature', { value: 50 + i / 1800 });
  }
  r.st.flush();
  const h = history(r.db, 'hour', T0 + 1_800_000);
  assert.equal(h.points.length, 30);
  assert.equal(h.points[0]!.wind, 6);
  assert.equal(h.points[0]!.dir, 350);
  assert.equal(h.points[0]!.press, null);
  assert.equal(history(r.db, 'year', T0 + 1_800_000).points.length, 1);
});
