import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readReply } from '../src/ntp.js';

const ERA = 2_208_988_800;
function reply(over: { li?: number; stratum?: number; nonce?: Buffer } = {}) {
  const asked = Buffer.alloc(48, 7);
  const b = Buffer.alloc(48);
  b[0] = ((over.li ?? 0) << 6) | 0x24;
  b[1] = over.stratum ?? 1;
  b.writeUInt32BE(Math.round(0.001 * 65536), 8); // 1 ms dispersion
  b.write('GPS\0', 12, 'latin1');
  (over.nonce ?? asked.subarray(40, 48)).copy(b, 24);
  for (const at of [32, 40]) {
    b.writeUInt32BE(1000 + ERA, at);
    b.writeUInt32BE(2 ** 31, at + 4); // 1000.5 s
  }
  return { b, asked };
}

test('ntp: offset, delay and bound from one reply', () => {
  const { b, asked } = reply();
  const r = readReply(b, asked, 1_000_390, 1_000_410)!; // our clock 100 ms slow, 20 ms round trip
  assert.ok(Math.abs(r.offset - 100) < 0.01);
  assert.equal(r.delay, 20);
  assert.ok(Math.abs(r.within - 11) < 0.1);
  assert.equal(r.ref, 'GPS');
});

test('ntp: an unsynchronized server, a refusal and a stray packet are ignored', () => {
  for (const over of [{ li: 3 }, { stratum: 0 }, { nonce: Buffer.alloc(8) }]) {
    const { b, asked } = reply(over);
    assert.equal(readReply(b, asked, 0, 1), null);
  }
});
