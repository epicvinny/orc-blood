import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../web/play.js';
import { passTimes, streamInfo, sumTimestamps } from '../web/host.js';

test('the fourth quality leaves the earlier numbers unchanged', () => {
  assert.deepEqual(LEVELS, { low: 0, medium: 1, high: 2, cinema: 3 });
});

test('each group counts every pass once even if its passes are apart', () => {
  const stamps = BigUint64Array.of(1n, 100001n, 200000n, 300000n, 400000n, 600000n);
  const groups = passTimes(stamps, [3, 1, 3]);
  assert.equal(groups[1], 0.1);
  assert.ok(Math.abs(groups[3] - 0.3) < 1e-6);
  assert.equal(sumTimestamps(stamps, 3).ms, 0.4);
});

test('counting a live sample needs no lists of shaders or buffers', () => {
  const stream = new Uint8Array(Uint32Array.of(12, 3, 0, 1, 0, 19, 0).buffer);
  assert.equal(streamInfo(stream, true).passes, 1);
  assert.equal(streamInfo(stream).passes, 1);
  assert.equal(streamInfo(stream, true).usedPipelines, null);
});
