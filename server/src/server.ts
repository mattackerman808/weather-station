import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { WebSocketServer, type WebSocket } from 'ws';
import { config } from './config.js';
import { SPANS, history } from './history.js';
import type { Station } from './station.js';
import type { History, Span, WsMessage } from './types.js';

const here = dirname(fileURLToPath(import.meta.url));

export async function createServer(db: DatabaseSync, station: Station): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, trustProxy: true });
  const cache = new Map<Span, { at: number; body: History }>();

  app.get('/api/health', async () => ({ ok: true, online: station.live().online }));
  app.get('/api/live', async () => station.live());
  app.get<{ Querystring: { span?: string } }>('/api/history', async (req, reply) => {
    const span = (req.query.span ?? 'day') as Span;
    if (!Object.hasOwn(SPANS, span)) return reply.code(400).send({ error: `span must be one of ${Object.keys(SPANS).join(', ')}` });
    const now = Date.now();
    const hit = cache.get(span);
    if (hit && now - hit.at < (span === 'year' ? 300_000 : 20_000)) return hit.body;
    const body = history(db, span, now);
    cache.set(span, { at: now, body });
    return body;
  });

  const dist = resolve(here, config.webDist);
  if (existsSync(dist)) {
    await app.register(fastifyStatic, { root: dist, prefix: '/' });
    app.setNotFoundHandler((req, reply) =>
      req.method !== 'GET' || req.url.startsWith('/api/') ? reply.code(404).send({ error: 'not found' }) : reply.header('cache-control', 'no-cache').sendFile('index.html'),
    );
  }

  const wss = new WebSocketServer({ noServer: true });
  app.server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/ws') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });
  wss.on('connection', (ws: WebSocket) => {
    const send = (m: WsMessage) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m));
    send({ type: 'snapshot', data: station.live(), trail: station.trailNow() });
    const off = station.subscribe((data, sample) => send({ type: 'live', data, sample }));
    ws.on('close', off);
    ws.on('error', off);
  });
  return app;
}
