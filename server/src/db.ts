import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** One row a minute, kept for good (about 30 MB a year). `u` and `v` are the
 *  mean wind vector, so any span's mean direction is a sum. `rain` is inches
 *  that fell in the minute, so any total is a sum too. */
export function openDb(dir: string, file = 'weather.db'): DatabaseSync {
  if (file !== ':memory:') mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(file === ':memory:' ? file : join(dir, file));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS minute (
      ts INTEGER PRIMARY KEY,
      wind REAL, gust REAL, gust_dir REAL, u REAL, v REAL,
      temp REAL, hum REAL, dew REAL,
      rain REAL NOT NULL DEFAULT 0, rate REAL,
      press REAL, temp_in REAL, hum_in REAL
    );
    CREATE INDEX IF NOT EXISTS minute_rain ON minute (ts) WHERE rain > 0;
    CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
  `);
  return db;
}

export const kvGet = (db: DatabaseSync, k: string): string | null => (db.prepare('SELECT v FROM kv WHERE k = ?').get(k) as { v: string } | undefined)?.v ?? null;
export function kvSet(db: DatabaseSync, k: string, v: string): void {
  db.prepare('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v').run(k, v);
}

export type MinuteRow = {
  ts: number; wind: number | null; gust: number | null; gust_dir: number | null; u: number | null; v: number | null;
  temp: number | null; hum: number | null; dew: number | null; rain: number; rate: number | null;
  press: number | null; temp_in: number | null; hum_in: number | null;
};
const COLS = ['ts', 'wind', 'gust', 'gust_dir', 'u', 'v', 'temp', 'hum', 'dew', 'rain', 'rate', 'press', 'temp_in', 'hum_in'] as const;
/** Rain adds to what a restart within the minute already saved. */
export function minuteWriter(db: DatabaseSync): (r: MinuteRow) => void {
  const sets = COLS.slice(1).map((c) => (c === 'rain' ? 'rain = rain + excluded.rain' : `${c} = COALESCE(excluded.${c}, ${c})`));
  const st = db.prepare(`INSERT INTO minute (${COLS.join(', ')}) VALUES (${COLS.map(() => '?').join(', ')}) ON CONFLICT (ts) DO UPDATE SET ${sets.join(', ')}`);
  return (r) => void st.run(...COLS.map((c) => r[c]));
}

export function tx<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
