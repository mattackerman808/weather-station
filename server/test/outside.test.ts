import assert from 'node:assert/strict';
import { test } from 'node:test';
import { config } from '../src/config.js';
import { openDb } from '../src/db.js';
import { createServer } from '../src/server.js';
import { Station } from '../src/station.js';

test('the internet port leaves out indoor readings, the site name and exact sun times', async () => {
  Object.assign(config, { siteName: 'Elm Street', publicName: 'home', latitude: 40.71, longitude: -74.01 });
  const db = openDb('', ':memory:');
  const st = new Station(db, 'station', 'test');
  st.fromCloud({ ts: Date.now(), press: 30.01, tempIn: 68.4, humIn: 44 });
  const body = async (isPublic: boolean) => (await (await createServer(db, st, { isPublic })).inject('/api/live')).json();
  const [lan, net] = [await body(false), await body(true)];
  assert.equal(lan.indoor.tempF, 68.4);
  assert.equal(lan.siteName, 'Elm Street');
  assert.equal(net.indoor, null);
  assert.equal(net.pressure.inHg, 30.01);
  assert.equal(net.sun.rise % 60_000, 0);
  assert.ok(!JSON.stringify(net).includes('Elm') && !JSON.stringify(net).includes('68.4'));
});
