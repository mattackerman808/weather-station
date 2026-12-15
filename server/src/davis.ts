import { config } from './config.js';
import type { Station } from './station.js';

export type Sensor = { sensor_type: number; data?: Array<Record<string, number | null>> };
const first = (sensors: Sensor[], field: string) => sensors.map((s) => s.data?.[0]).find((d) => d && d[field] != null);

/** One request to WeatherLink's v2 API. Errors never mention the URL: it
 *  carries the key. */
export async function davisGet<T>(path: string): Promise<T> {
  const { key, secret } = config.davis;
  const res = await fetch(`https://api.weatherlink.com/v2/${path}${path.includes('?') ? '&' : '?'}api-key=${encodeURIComponent(key)}`, {
    headers: { 'X-Api-Secret': secret },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Davis answered HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** The console's own readings, once a minute from WeatherLink's v2 API: the
 *  barometer and the indoor sensor, which the roof unit doesn't transmit. */
export function startDavis(station: Station): () => void {
  const { key, secret, station: id } = config.davis;
  if (!key || !secret || !id) {
    console.log('[davis] no API key: pressure and indoor readings are off');
    return () => {};
  }
  let failing = false;
  const poll = async () => {
    try {
      const { sensors } = await davisGet<{ sensors: Sensor[] }>(`current/${encodeURIComponent(id)}`);
      const bar = first(sensors, 'bar_sea_level');
      const room = first(sensors, 'temp_in');
      const ts = bar?.ts ?? room?.ts;
      if (ts) station.fromCloud({ ts: ts * 1000, press: bar?.bar_sea_level ?? null, tempIn: room?.temp_in ?? null, humIn: room?.hum_in ?? null });
      if (failing) console.log('[davis] working again');
      failing = false;
    } catch (err) {
      if (!failing) console.error('[davis] poll failed:', err instanceof Error ? err.message : 'unknown error');
      failing = true;
    }
  };
  void poll();
  const t = setInterval(poll, 60_000);
  return () => clearInterval(t);
}
