import { readFileSync } from 'node:fs';
import { join } from 'node:path';

try {
  for (const raw of readFileSync(join(process.cwd(), '.env'), 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(raw);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.replace(/^(["'])(.*)\1$/, '$2');
  }
} catch {
  // .env is optional
}

const env = process.env;
const num = (v: string | undefined, def: number): number => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : def);

export const config = {
  /** LAN port, behind Apache: no login. */
  port: num(env.PORT, 4200),
  host: env.HOST ?? '127.0.0.1',
  /** Internet port, behind a Cloudflare tunnel: also no login, so it leaves out
   *  what is nobody else's business (see outside.ts). 0 = off. */
  publicPort: num(env.WEATHER_PUBLIC_PORT, 0),
  /** What the place is called out there, where the street name won't do. */
  publicName: env.WEATHER_PUBLIC_NAME || 'home',
  /** Invented weather, when asked for or when there is no broker to listen to. */
  mock: !!env.WEATHER_MOCK || !env.MQTT_URL,
  /** WEATHER_MOCK=windy: a blustery one, to see the dial at work. */
  mockWindy: env.WEATHER_MOCK === 'windy',
  /** WEATHER_MOCK=storm: a front came through a few hours ago and it's raining. */
  mockStorm: env.WEATHER_MOCK === 'storm',
  dataDir: env.WEATHER_DATA_DIR ?? join(process.cwd(), 'data'),
  siteName: env.WEATHER_SITE_NAME ?? 'Home',
  /** For sunrise and sunset. Never sent out: the wire carries the two times. */
  latitude: num(env.WEATHER_LATITUDE, NaN),
  longitude: num(env.WEATHER_LONGITUDE, NaN),
  mqtt: {
    url: env.MQTT_URL ?? '',
    username: env.MQTT_USER || undefined,
    password: env.MQTT_PASS || undefined,
    /** Where wxradio publishes, and where this app publishes what it works out. */
    topic: env.WEATHER_TOPIC ?? 'weather/roof',
    summaryTopic: env.WEATHER_SUMMARY_TOPIC ?? 'weather/summary',
  },
  /** An NTP server to show the time from; a GPS clock, ideally. Empty = no clock. */
  ntpHost: env.WEATHER_NTP_HOST ?? '',
  /** Davis's cloud, for the console's barometer and indoor sensors only. */
  davis: {
    key: env.DAVIS_API_KEY ?? '',
    secret: env.DAVIS_API_SECRET ?? '',
    station: env.DAVIS_STATION_ID ?? '',
  },
  webDist: env.WEATHER_WEB_DIST ?? '../../web/build',
};
