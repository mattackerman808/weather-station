import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.js';
import { startDavis } from './davis.js';
import { openDb } from './db.js';
import { importDavis } from './import.js';
import { startMqtt } from './ingest.js';
import { backfill, startMock } from './mock.js';
import { startNtp } from './ntp.js';
import { createServer } from './server.js';
import { Station } from './station.js';

const stops: Array<() => void> = [];
if (config.mock) for (const f of ['mock.db', 'mock.db-wal', 'mock.db-shm']) rmSync(join(config.dataDir, f), { force: true });
const db = openDb(config.dataDir, config.mock ? 'mock.db' : 'weather.db');
if (config.mock) backfill(db, Date.now() - 400 * 86_400_000, Date.now() - 660_000);

const station = new Station(db, config.mock ? 'mock' : 'station', String(Date.now()));
station.tick();
if (config.mock) stops.push(startMock(station));
else stops.push(startMqtt(station), startDavis(station), importDavis(db, station));
stops.push(startNtp());
const ticker = setInterval(() => station.tick(), 5_000);

const app = await createServer(db, station);
await app.listen({ port: config.port, host: config.host });
if (config.publicPort) await (await createServer(db, station, { isPublic: true })).listen({ port: config.publicPort, host: '127.0.0.1' });
console.log(`[weather] ${config.mock ? 'MOCK' : 'live'} on http://${config.host}:${config.port}${config.publicPort ? `, for the internet on :${config.publicPort}` : ''}`);

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    clearInterval(ticker);
    for (const s of stops) s();
    station.flush();
    db.close();
    process.exit(0);
  });
}
