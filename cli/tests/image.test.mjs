import test from 'node:test';
import assert from 'node:assert/strict';
import { historyStep } from '../lib/see.mjs';
import { LEVELS } from '../web/play.js';
import { Host, passTimes, streamInfo, sumTimestamps } from '../web/host.js';
import { Stats, formatStatsText } from '../web/stats.js';
import { game } from './kit.mjs';

test('the fourth quality leaves the earlier numbers unchanged', () => {
  assert.deepEqual(LEVELS, { low: 0, medium: 1, high: 2, cinema: 3 });
});

test('cinema can read three pictures in flight, including time between passes', async (t) => {
  const releases = [], readings = [];
  const stream = new Uint8Array(Uint32Array.of(12, 3, 0, 1, 0, 19, 0, 12, 3, 0, 1, 0, 19, 0).buffer);
  const host = {
    device: { features: new Set(['timestamp-query']) },
    run: () => ({ passes: 2 }),
    ensureTimer: (_, slot) => slot.timer ??= { readBuffer: {
      mapAsync: () => new Promise((done) => releases.push(done)),
      getMappedRange: () => BigUint64Array.of(100n, 1000100n, 5000100n, 8000100n).buffer,
      unmap() {},
    } },
  };
  const old = globalThis.GPUMapMode;
  globalThis.GPUMapMode = { READ: 1 };
  t.after(() => { if (old) globalThis.GPUMapMode = old; else delete globalThis.GPUMapMode; });
  for (let i = 0; i < 4; i++) Host.prototype.sample.call(host, stream, (v) => readings.push(v), assert.fail, true);
  assert.equal(releases.length, 3);
  releases.forEach((release) => release());
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(readings, [8, 8, 8]);
  assert.ok(host.samples.every((slot) => !slot.reading));
});

test('the panel shows the current share without changing the quality row', () => {
  const stats = new Stats({ level: 3 });
  assert.equal(stats.snapshot().scale, undefined);
  stats.updateMemory({ scale: 71 });
  assert.equal(stats.snapshot().scale, 71);
  assert.match(formatStatsText(stats.snapshot(), 3), /cinema 71%/i);
});

test('each group counts every pass once even if its passes are apart', () => {
  const stamps = BigUint64Array.of(1n, 100001n, 200000n, 300000n, 400000n, 600000n);
  const peak = {}, groups = passTimes(stamps, [3, 1, 3], peak);
  assert.deepEqual(peak, { pass: 3, timer: 3, ms: 0.2 });
  assert.equal(groups[1], 0.1);
  assert.ok(Math.abs(groups[3] - 0.3) < 1e-6);
  assert.equal(sumTimestamps(stamps, 3).ms, 0.4);
});

test('counting a live sample needs no lists of shaders or buffers', () => {
  const stream = new Uint8Array(Uint32Array.of(12, 3, 0, 1, 0, 19, 0).buffer);
  assert.equal(streamInfo(stream, true).passes, 1);
  assert.equal(streamInfo(stream).passes, 1);
  assert.equal(streamInfo(stream, true).usedPipelines, null);
  const traffic = {};
  streamInfo(new Uint8Array(Uint32Array.of(
    3, 4, 1, 0, 2, 0, 4, 7, 2, 2, 2, 1, 2, 1, 4,
    6, 8, 2, 1, 0, 1, 1, 4, 4, 0, 21, 8, 2, 0, 0, 2, 2, 8, 9, 0,
  ).buffer), true, traffic);
  assert.deepEqual(traffic, { bufferBytes: 4, textures: 1, textureWrites: 2, mipWrites: 1 });
  streamInfo(stream, true, traffic);
  assert.deepEqual(traffic, { bufferBytes: 0, textures: 0, textureWrites: 0, mipWrites: 0 });
});

test('a shot uses the previous sixteen steps, without drawing a nearby shot twice', () => {
  const before = (a, b, last = -1) => Array.from({ length: b - a + 1 }, (_, i) => a + i).filter((step) => historyStep(step, b, last));
  assert.deepEqual(before(0, 0), []);
  assert.deepEqual(before(0, 2), [0, 1]);
  assert.deepEqual(before(0, 180), Array.from({ length: 16 }, (_, i) => 164 + i));
  assert.deepEqual(before(180, 183, 180), [181, 182]);
});

test('temporal pictures draw the preceding steps through the right camera, even when a play ends early', async (t) => {
  // Count the draws in the picture itself, without changing any game number.
  const g = game(({ swap }) => {
    swap('game/game.blood', '"mouse": "none"', '"mouse": "none", "temporal": true');
    swap('game/game.blood', 'made: bool = false', 'made: bool = false\n    samples: u32 = 0');
    swap('game/game.blood', 'g.put(17, [6, 1, 0, 0])', 'g.samples += 1\n    g.put(17, [6, g.samples, 0, 0])');
  });
  t.after(g.end);
  const see = async (...args) => {
    const { code, json } = await g.orc('see', 'win', '--size', '160x90', '--json', ...args);
    assert.equal(code, 0, JSON.stringify(json.problems));
    return json;
  };
  const pair = await see('--at', '20', '--at', '23');
  assert.deepEqual(pair.looks.map((l) => [l.step, l.drawn.instances]), [[20, 17], [23, 20]]);
  const strip = await see('--at', '20', '--for', '6', '--strip', '3');
  assert.deepEqual([strip.pictures, strip.step, strip.drawn.instances], [3, 26, 23]);
  const end = await see('--from', 'eyes', '--from', '1,2,8', '--to', '0,0,0');
  assert.deepEqual(end.looks.map((l) => [l.step, l.drawn.instances, l.camera.eye[0]]), [[50, 17, 0], [50, 17, 1]]);
  assert.equal(end.expected.length, 5);
  assert.ok(end.expected.every((e) => e.ok));
});
