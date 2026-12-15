import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barb, feathers } from '../../web/src/lib/barb.js';

test('barbs: feathers round to the nearest 5 knots', () => {
  assert.deepEqual(feathers(2), { pennants: 0, long: 0, short: false });
  assert.deepEqual(feathers(3), { pennants: 0, long: 0, short: true });
  assert.deepEqual(feathers(14), { pennants: 0, long: 1, short: true });
  assert.deepEqual(feathers(48), { pennants: 1, long: 0, short: false });
  assert.deepEqual(feathers(65), { pennants: 1, long: 1, short: true });
  const geo = { from: 2, len: 20, gap: 4, size: 10 };
  assert.ok(barb(5, geo).lines.includes('M0 -16l5')); // in from the end
  assert.ok(barb(15, geo).lines.includes('M0 -20l10') && barb(15, geo).lines.includes('M0 -16l5'));
});
