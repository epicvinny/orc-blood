import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measure, pacing, speed } from '../lib/speed.mjs';
import { walk } from '../web/walk.js';

test('a walk keeps the actual worst moment, strict cutoffs and both tails', () => {
  const gaps = [...Array(990).fill(6), 8.3 - 1e-13, 8.4, 9, 10, 11, 12, 14, 20, 21, 25];
  const frames = gaps.map((between, step) => ({ step, between, at: 6 * step, cardBetween: 5 }));
  assert.deepEqual(pacing(frames), {
    pictures: 1000, under8_3: 990, shareUnder8_3: 0.99, under12: 995, over20: 2, p99: 8.3, p999: 25,
    worst: { ms: 25, step: 999, at: 16.65, elapsed: 5.994 }, missed120: 0,
  });
  // Browser callbacks are timely, but two card results arrive together and one refresh has no new picture.
  assert.equal(pacing([1, 2, 16, 1].map((cardBetween) => ({ cardBetween, between: 6, at: 0 }))).missed120, 1);
});

test('a walk refuses other measurements or a card without timestamps', async () => {
  for (const args of [[], ['a', 'b'], ['a', '--prices'], ['a', '--least', '30'], ['a', '--at', '1s', '--at', '2s']]) {
    await assert.rejects(speed(['--walk', ...args]), /--walk needs one play/);
  }
  const stage = { stands: true, do: async () => ({ name: 'Card', timestamps: false }) };
  await assert.rejects(measure(stage, { walk: true, asked: [] }), /timestamp-query/);
});

test('a measured play starts once, measures no more than one minute and stops at the end', async () => {
  const calls = [], play = { seed: 1n, level: 3, orders: [{ kind: 'wait', steps: 4000 }] };
  const stage = {
    stands: true, problems: async () => [],
    async do(k, arg) {
      calls.push([k, arg]);
      if (k === 'card') return { name: 'Card', timestamps: true };
      if (k === 'go') return { gone: arg };
      if (k === 'walk') return { steps: 300, frames: [{ at: 12, step: 61, between: 12, cardBetween: 6 }] };
      return true;
    },
  };
  const args = { walk: true, asked: [60], play, quiet: async () => 0, pause: async () => {} };
  const result = await measure(stage, args);
  assert.equal(result.verdict, 'pass');
  assert.equal(result.steps, 300);
  assert.equal(result.worst.step, 61);
  assert.deepEqual(calls.map(([k]) => k), ['card', 'start', 'go', 'draw', 'walk']);
  assert.deepEqual(calls.at(-1), ['walk', 3600]);
  await assert.rejects(measure(stage, { ...args, asked: [4000] }), /no play left/);
});

test('a bad timer is reported and all its slots are released', async () => {
  const freed = [], frame = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (done) => done();
  try {
    const host = { runTimed: async () => ({ valid: false, reason: 'inverted' }), freeTimer: (s) => freed.push(s) };
    const game = { steps: 0, problem() {}, draw: () => new Uint8Array(4), words() {} };
    await assert.rejects(walk({ game, host, words: { show() {} }, settle() {} }, 1), /inverted/);
    assert.equal(new Set(freed).size, 3);
  } finally {
    if (frame) globalThis.requestAnimationFrame = frame;
    else delete globalThis.requestAnimationFrame;
  }
});
