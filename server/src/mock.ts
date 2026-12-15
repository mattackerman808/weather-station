import type { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';
import { minuteWriter, tx } from './db.js';
import { dewPoint, uv } from './math.js';
import type { Station } from './station.js';

/** Invented weather for a mild coastal valley, as a pure function of time, so
 *  the history and the live readings always agree. */
const hash = (n: number) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
/** Smooth noise, 0-1, with features about `period` ms across. */
const noise = (t: number, period: number, seed: number) => {
  const p = t / period, i = Math.floor(p), f = p - i, s = f * f * (3 - 2 * f);
  return hash(i * 31 + seed) * (1 - s) + hash((i + 1) * 31 + seed) * s;
};
const H = 3_600_000;
/** 0 before the storm, 1 once it is overhead: it builds from 7 to 4 hours ago. */
const started = Date.now();
const storm = (t: number) => {
  if (!config.mockStorm) return 0;
  const x = Math.min(1, Math.max(0, (t - started + 7 * H) / (3 * H)));
  return x * x * (3 - 2 * x);
};

export function weatherAt(t: number) {
  const d = new Date(t);
  const hour = d.getHours() + d.getMinutes() / 60;
  const doy = (t - new Date(d.getFullYear(), 0, 1).getTime()) / (24 * H);
  const season = -Math.cos(((doy - 20) / 365) * 2 * Math.PI); // -1 January, 1 July
  const front = noise(t, 60 * H, 7);
  const st = storm(t);
  const wet = Math.max(st, Math.max(0, front - 0.62 - season * 0.3) * 2.6);
  const sun = Math.cos(((hour - 15) / 24) * 2 * Math.PI);
  const temp = 59 + season * 10 + sun * (9 + season * 2) * (1 - wet * 0.6) + (noise(t, 30 * H, 3) - 0.5) * 10 + (noise(t, 0.6 * H, 4) - 0.5) * 1.2;
  const hum = Math.min(98, Math.max(18, 68 - sun * 20 + wet * 28 + (noise(t, 9 * H, 5) - 0.5) * 18));
  const breeze = Math.max(0, Math.cos(((hour - 16) / 24) * 2 * Math.PI)) ** 1.5 * (5 + season * 3) + wet * 11 + noise(t, 5 * H, 9) * 2.5 - 0.8 + (config.mockWindy ? 13 : 0) + st * 7;
  const gusty = 0.45 + noise(t, 41_000, 11) * 0.7 + noise(t, 9_000, 12) * 0.6;
  const mph = Math.max(0, breeze * gusty);
  const dir = (wet > 0.15 ? 165 : 305) + (noise(t, 4 * H, 13) - 0.5) * 70 + (noise(t, 25_000, 14) - 0.5) * 50 + (noise(t, 7_000, 15) - 0.5) * 30;
  const rate = st > 0.3 ? st * (0.06 + 0.55 * noise(t, 0.4 * H, 17) ** 2) : wet > 0.12 ? Math.max(0, noise(t, 0.5 * H, 17) - 0.42) * wet * 0.14 : 0;
  return { temp, hum, mph, dir: (dir + 360) % 360, peak: breeze * 1.6, rate, press: 30.12 - wet * 0.5 + (noise(t, 70 * H, 19) - 0.5) * 0.3, tempIn: 68 + sun * 1.5 + season * 3, humIn: 44 + wet * 6 };
}

export function backfill(db: DatabaseSync, from: number, to: number): void {
  const write = minuteWriter(db);
  let bucket = 0;
  tx(db, () => {
    for (let t = from - (from % 60_000); t < to; t += 60_000) {
      const a = weatherAt(t), b = weatherAt(t + 30_000);
      const mph = (a.mph + b.mph) / 2;
      const [u, v] = uv(mph, a.dir);
      bucket += a.rate / 60;
      const rain = Math.floor(bucket * 100) / 100;
      bucket -= rain;
      write({ ts: t, wind: mph, gust: Math.round(Math.max(a.mph, b.mph, a.peak * noise(t, 120_000, 21))), gust_dir: a.dir, u, v, temp: a.temp, hum: a.hum, dew: dewPoint(a.temp, a.hum), rain, rate: a.rate, press: a.press, temp_in: a.tempIn, hum_in: a.humIn });
    }
  });
}

/** Feeds the station the messages wxradio would, at the station's pace. */
export function startMock(station: Station): () => void {
  let n = 0, tips = 0;
  const send = (name: string, t: number) => {
    const w = weatherAt(t);
    const msg = (topic: string, value: number) => station.handle(topic, JSON.stringify({ ts: t, value }));
    station.handle('wind', JSON.stringify({ ts: t, mph: Math.round(w.mph), dir: Math.round(w.dir) }));
    if (name === 't') msg('temperature', Math.round(w.temp * 10) / 10);
    if (name === 'h') msg('humidity', Math.round(w.hum * 10) / 10);
    if (name === 'r') {
      tips += (w.rate * 10.25) / 36;
      msg('rain_counter', Math.floor(tips) % 128);
      msg('rain_rate', w.rate);
    }
    if (n % 12 === 0) station.fromCloud({ ts: t, press: w.press, tempIn: w.tempIn, humIn: w.humIn });
  };
  station.handle('status', 'online');
  station.handle('radio', JSON.stringify({ ts: Date.now(), received: 28794, missed: 5, batteryLow: false }));
  const now = Date.now();
  for (let t = now - 600_000; t < now; t += 2562) send('thr '[n++ % 4]!, t);
  const timer = setInterval(() => send('thr '[n++ % 4]!, Date.now()), 2562);
  return () => clearInterval(timer);
}
