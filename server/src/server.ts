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
import { ntpTime } from './ntp.js';
import { outside } from './outside.js';
import type { History, Live, Span, WsMessage } from './types.js';

const here = dirname(fileURLToPath(import.meta.url));

/** Open pages, at most, on the internet port. */
const MAX_PUBLIC = 500;
/** A page this far behind isn't reading; it misses ticks until it catches up. */
const BACKLOG = 256 * 1024;

export async function createServer(db: DatabaseSync, station: Station, { isPublic = false } = {}): Promise<FastifyInstance> {
  const view = (l: Live): Live => (isPublic ? outside(l, config.publicName) : l);
  const app = Fastify({ logger: false, trustProxy: true });
  const cache = new Map<Span, { at: number; body: History }>();

  app.get('/api/health', async () => ({ ok: true, online: station.live().online }));
  app.get('/api/live', async () => view(station.live()));
  app.get('/api/time', async (_req, reply) => {
    const time = ntpTime();
    return time ? reply.header('cache-control', 'no-store').send(time) : reply.code(503).send({ error: 'no clock' });
  });
  app.get<{ Querystring: { span?: string } }>('/api/history', async (req, reply) => {
    const span = (req.query.span ?? 'day') as Span;
    if (!Object.hasOwn(SPANS, span)) return reply.code(400).send({ error: `span must be one of ${Object.keys(SPANS).join(', ')}` });
    const now = Date.now();
    const hit = cache.get(span);
    if (hit && now - hit.at < (span === 'all' ? 3_600_000 : span === 'year' ? 300_000 : 20_000)) return hit.body;
    const body = history(db, span, now);
    cache.set(span, { at: now, body });
    return body;
  });

  const dist = resolve(here, config.webDist);
  if (existsSync(dist)) {
    await app.register(fastifyStatic, {
      root: dist,
      prefix: '/',
      cacheControl: false,
      // Everything under immutable/ is named by its contents; the rest must be
      // checked each time or a new build isn't picked up.
      setHeaders: (res, path) => void res.setHeader('cache-control', path.includes('/immutable/') ? 'public, max-age=31536000, immutable' : 'no-cache'),
    });
    app.setNotFoundHandler((req, reply) =>
      req.method !== 'GET' || req.url.startsWith('/api/') ? reply.code(404).send({ error: 'not found' }) : reply.header('cache-control', 'no-cache').sendFile('index.html'),
    );
  }

  // The tunnel passes plain http through and says so; the LAN's is Apache's job.
  if (isPublic)
    app.addHook('onRequest', async (req, reply) => {
      if (req.headers['x-forwarded-proto'] === 'http') return reply.redirect(`https://${req.headers.host}${req.url}`, 301);
    });

  app.addHook('onSend', async (_req, reply) => {
    reply.header('x-content-type-options', 'nosniff').header('referrer-policy', 'same-origin');
  });

  // Pages only listen, so anything sizeable from one is a mistake or mischief.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  app.server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/ws' || (isPublic && wss.clients.size >= MAX_PUBLIC)) return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });
  wss.on('connection', (ws: WebSocket) => {
    ws.on('error', () => ws.terminate());
    ws.send(JSON.stringify({ type: 'snapshot', data: view(station.live()), trail: station.trailNow() } satisfies WsMessage));
  });
  // One message made once, however many pages are open.
  station.subscribe((data, sample) => {
    if (!wss.clients.size) return;
    const m = JSON.stringify({ type: 'live', data: view(data), sample } satisfies WsMessage);
    for (const ws of wss.clients) if (ws.readyState === ws.OPEN && ws.bufferedAmount < BACKLOG) ws.send(m);
  });
  return app;
}
