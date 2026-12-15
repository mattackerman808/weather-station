import mqtt from 'mqtt';
import { config } from './config.js';
import type { Station } from './station.js';

/** Listens to wxradio, and publishes back what only this app can work out
 *  (today's rain, highs, gusts) for panel and anything else to display. */
export function startMqtt(station: Station): () => void {
  const { url, username, password, topic, summaryTopic } = config.mqtt;
  // By default the library gives up for good if the broker once refuses the login.
  const client = mqtt.connect(url, { username, password, clientId: `weather-${process.pid}`, reconnectPeriod: 3000, reconnectOnConnackError: true });
  client.on('connect', () => {
    console.log(`[mqtt] connected to ${url}`);
    client.subscribe(`${topic}/+`, (err) => err && console.error('[mqtt] subscribe failed:', err.message));
  });
  let lastErr = '';
  client.on('error', (e) => {
    if (e.message !== lastErr) console.error('[mqtt]', e.message);
    lastErr = e.message;
  });
  client.on('message', (t, payload) => {
    try {
      station.handle(t.slice(topic.length + 1), payload.toString());
    } catch (err) {
      console.error(`[mqtt] bad message on ${t}:`, err instanceof Error ? err.message : err);
    }
  });
  const timer = setInterval(() => {
    if (!client.connected) return;
    const { buildId: _b, source: _s, ...summary } = station.live();
    client.publish(summaryTopic, JSON.stringify(summary), { retain: true });
  }, 10_000);
  return () => {
    clearInterval(timer);
    client.end(true);
  };
}
