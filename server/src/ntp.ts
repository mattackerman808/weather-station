import { createSocket } from 'node:dgram';
import { config } from './config.js';

/** Seconds from 1900, where NTP counts from, to 1970. */
const ERA = 2_208_988_800;
const STALE = 15 * 60_000;

export type Reading = { offset: number; delay: number; within: number; stratum: number; ref: string };

const stamp = (b: Buffer, at: number) => (b.readUInt32BE(at) - ERA) * 1000 + (b.readUInt32BE(at + 4) / 2 ** 32) * 1000;
const wall = () => performance.timeOrigin + performance.now();

/** One reply, or null if it isn't an answer to our question or the server
 *  doesn't vouch for its own time. `t1` and `t4` are ours, sent and received. */
export function readReply(b: Buffer, asked: Buffer, t1: number, t4: number): Reading | null {
  if (b.length < 48 || (b[0]! & 7) !== 4 || b[0]! >> 6 === 3) return null;
  const stratum = b[1]!;
  if (stratum < 1 || stratum > 15 || !b.subarray(24, 32).equals(asked.subarray(40, 48))) return null;
  const t2 = stamp(b, 32), t3 = stamp(b, 40);
  const delay = Math.max(0, t4 - t1 - (t3 - t2));
  // Its distance from the reference clock, plus the most our own trip can hide.
  const root = (b.readUInt32BE(4) / 65536 / 2 + b.readUInt32BE(8) / 65536) * 1000;
  return {
    offset: (t2 - t1 + (t3 - t4)) / 2,
    delay,
    within: root + delay / 2,
    stratum,
    // Only a stratum 1 names its source; below that it's an address.
    ref: stratum === 1 ? b.toString('latin1', 12, 16).replace(/[^A-Z0-9]/gi, '') : '',
  };
}

function ask(host: string): Promise<Reading | null> {
  return new Promise((done) => {
    const s = createSocket('udp4');
    const end = (r: Reading | null) => {
      clearTimeout(timer);
      s.close();
      done(r);
    };
    const timer = setTimeout(() => end(null), 2000);
    const q = Buffer.alloc(48);
    q[0] = 0x23; // version 4, client
    crypto.getRandomValues(q.subarray(40, 48)); // echoed back: proves the reply is to this
    let t1 = 0;
    s.on('error', () => end(null));
    s.on('message', (b) => end(readReply(b, q, t1, wall())));
    s.connect(123, host, () => {
      t1 = wall();
      s.send(q);
    });
  });
}

let best: (Reading & { at: number }) | null = null;

/** Reads the clock at NTP_HOST every minute or so, keeping the quickest of a
 *  few replies: the less time on the wire, the less there is to be wrong. */
export function startNtp(): () => void {
  const host = config.ntpHost;
  if (!host) return () => {};
  let failing = false;
  const poll = async () => {
    const got: Reading[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await ask(host);
      if (r) got.push(r);
    }
    const r = got.sort((a, b) => a.delay - b.delay)[0];
    if (r) best = { ...r, at: performance.now() };
    if (!r !== failing) console.log(r ? `[ntp] ${host} answers again` : `[ntp] no usable answer from ${host}`);
    failing = !r;
  };
  void poll();
  const t = setInterval(poll, 64_000);
  return () => clearInterval(t);
}

/** The time by that clock, or null if it hasn't answered lately. */
export function ntpTime(): { t: number; within: number; stratum: number; ref: string } | null {
  if (!best || performance.now() - best.at > STALE) return null;
  return { t: wall() + best.offset, within: best.within, stratum: best.stratum, ref: best.ref };
}
